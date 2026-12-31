import { getWorkshopItems } from "@/modules/workshop.js";
import { Course, CourseRecord, User } from "@/types.js";
import { parseCourse } from "@/utils/courseValidation.js";
import { FastifyInstance, FastifyReply, FastifyRequest, preHandlerHookHandler } from "fastify";
import { brotliDecompressSync } from "zlib";

export interface PublicUser {
	steamId: string;
	username: string | null;
	avatar: string | null;
	admin: boolean;
	banned: boolean;
	createdAt: number | null;
}

export interface PublicCourse {
	code: string;
	name: string;
	mapName: string;
	workshopId: string | null;
	elementsCount: number;
	downloadCount: number;
	runsCount: number;
	uploadedAt: number;
	updatedAt: number | null;
	revision: number;
	crc: string | null;
	authorTime: number | null;
	author: PublicUser;
	preview: string | null;
	mapTitle: string | null;
}

export const getSessionUser = async (fastify: FastifyInstance, req: FastifyRequest) => {
	const steamId = req.session.user?.steamId;
	if (!steamId) return;

	return fastify.getUser(steamId);
};

const sessionGuard =
	(fastify: FastifyInstance, check: (user: User) => boolean = () => true): preHandlerHookHandler =>
	async (req, reply) => {
		const user = await getSessionUser(fastify, req);
		if (!user || !check(user)) return reply.status(401).send({ code: 401, message: "Unauthorized" });

		req.webUser = user;
	};

export const sendBanned = (reply: FastifyReply, user: User) =>
	reply.status(403).send({
		code: 403,
		message: `Access to the courses database is blocked: ${user.ban!.reason}`,
		data: { banned: true, reason: user.ban!.reason, at: user.ban!.at },
	});

export const requireUser = (fastify: FastifyInstance) => sessionGuard(fastify);

export const requireAdmin = (fastify: FastifyInstance) => sessionGuard(fastify, user => Boolean(user.admin));

export const parsePagination = (query: { page?: string | number; limit?: string | number }, defaultLimit = 24) => {
	// Mongo refuses a skip that doesn't fit in 64 bits
	const page = Math.min(1_000_000, Math.max(1, Math.floor(Number(query.page) || 1)));
	const limit = Math.min(100, Math.max(1, Math.floor(Number(query.limit) || defaultLimit)));

	return { page, limit, skip: (page - 1) * limit };
};

export const escapeRegex = (string: string) => string.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const toPublicUser = (
	user: Partial<User> | null | undefined,
	fallback?: { steamId: string; username?: string },
) =>
	({
		steamId: user?.steamId ?? fallback?.steamId ?? "",
		username: user?.username ?? fallback?.username ?? null,
		avatar: user?.avatar ?? null,
		admin: Boolean(user?.admin),
		banned: Boolean(user?.ban),
		createdAt: user?.createdAt ?? null,
	}) satisfies PublicUser;

export const getUsersMap = async (fastify: FastifyInstance, steamIds: string[]) => {
	const unique = [...new Set(steamIds)];
	const users = (await fastify
		.getUsersCollection()
		?.find({ steamId: { $in: unique } })
		.toArray()) as User[] | undefined;

	return new Map((users ?? []).map(u => [u.steamId, u]));
};

export const getAuthorTimes = async (fastify: FastifyInstance, courses: Course[]) => {
	const authors = courses
		.filter(c => c.uploadedBy?.steamId)
		.map(c => ({ courseCode: c.code, steamId: c.uploadedBy.steamId }));
	const records = authors.length
		? ((await fastify.getCollection("records")?.find({ $or: authors }).toArray()) as CourseRecord[] | undefined)
		: [];
	const times = new Map(records?.map(r => [r.courseCode, r.time]));

	return new Map(courses.map(c => [c.code, times.get(c.code) ?? c.authorTime ?? null]));
};

export const toPublicCourses = async (fastify: FastifyInstance, courses: Course[]): Promise<PublicCourse[]> => {
	const [users, workshop, authorTimes] = await Promise.all([
		getUsersMap(fastify, courses.map(c => c.uploadedBy?.steamId).filter(Boolean)),
		getWorkshopItems(courses.map(c => c.workshopId)),
		getAuthorTimes(fastify, courses),
	]);

	return courses.map(c => {
		const item = c.workshopId ? workshop.get(c.workshopId) : undefined;

		return {
			code: c.code,
			name: c.name,
			mapName: c.mapName,
			workshopId: isWorkshopId(c.workshopId) ? c.workshopId : null,
			elementsCount: c.elementsCount ?? 0,
			downloadCount: c.downloadCount ?? 0,
			runsCount: c.runsCount ?? 0,
			uploadedAt: c.uploadedAt,
			updatedAt: c.updatedAt ?? null,
			revision: c.revision ?? 1,
			crc: c.crc ?? null,
			authorTime: authorTimes.get(c.code) ?? null,
			author: toPublicUser(users.get(c.uploadedBy?.steamId), c.uploadedBy),
			preview: item?.preview ?? null,
			mapTitle: item?.title ?? null,
		};
	});
};

export const isWorkshopId = (id: unknown): id is string => typeof id === "string" && /^\d{1,20}$/.test(id);

export const decodeCourseData = (course: Course) => {
	if (!course.data) return;

	try {
		const parsed = parseCourse(Buffer.from(brotliDecompressSync(course.data.buffer)).toString("utf-8"));

		return "error" in parsed ? undefined : parsed;
	} catch {
		return;
	}
};

export const MAX_COURSE_POINTS = 1000;
export const POINTS_PER_PLAYER = 100;

export const courseWorth = (players: number) => Math.min(MAX_COURSE_POINTS, POINTS_PER_PLAYER * players);

// The best time doesn't count banned players, so their own time can be faster than it
export const recordPoints = (time: number, bestTime: number, players: number) =>
	Math.round((courseWorth(players) * Math.min(bestTime, time)) / time);

export interface PlayerStanding {
	steamId: string;
	points: number;
	completed: number;
	worldRecords: number;
	runs: number;
}

export const getBannedSteamIds = async (fastify: FastifyInstance) =>
	((await fastify.getUsersCollection()?.distinct("steamId", { ban: { $exists: true } })) ?? []) as string[];

const calculateStandings = async (fastify: FastifyInstance) => {
	const banned = await getBannedSteamIds(fastify);
	const records = (await fastify
		.getCollection("records")
		?.find({ steamId: { $nin: banned } }, { projection: { courseCode: 1, steamId: 1, time: 1, runs: 1 } })
		.toArray()) as CourseRecord[] | undefined;

	const best = new Map<string, number>();
	const players = new Map<string, number>();
	for (const r of records ?? []) {
		const current = best.get(r.courseCode);
		if (current === undefined || r.time < current) best.set(r.courseCode, r.time);

		players.set(r.courseCode, (players.get(r.courseCode) ?? 0) + 1);
	}

	const standings = new Map<string, PlayerStanding>();
	for (const r of records ?? []) {
		const bestTime = best.get(r.courseCode)!;

		let s = standings.get(r.steamId);
		if (!s) {
			s = { steamId: r.steamId, points: 0, completed: 0, worldRecords: 0, runs: 0 };
			standings.set(r.steamId, s);
		}

		s.points += recordPoints(r.time, bestTime, players.get(r.courseCode)!);
		s.completed++;
		s.runs += r.runs ?? 1;
		if (r.time === bestTime) s.worldRecords++;
	}

	return [...standings.values()].sort(
		(a, b) => b.points - a.points || b.worldRecords - a.worldRecords || b.completed - a.completed,
	);
};

const CACHE_TTL = 60 * 1000;

/** For results that read a whole collection, they are kept for a minute */
export const cacheForMinute = <T>(load: (fastify: FastifyInstance) => Promise<T>) => {
	let cache: { result: Promise<T>; expiresAt: number } | undefined;

	const get = (fastify: FastifyInstance) => {
		if (cache && cache.expiresAt > Date.now()) return cache.result;

		const entry = { result: load(fastify), expiresAt: Date.now() + CACHE_TTL };
		cache = entry;

		entry.result.catch(() => {
			if (cache === entry) cache = undefined;
		});

		return entry.result;
	};

	const reset = () => {
		cache = undefined;
	};

	return { get, reset };
};

const standings = cacheForMinute(calculateStandings);

export const getStandings = standings.get;

/** Call after bans and removed records, new times can wait for the cache to expire */
export const resetStandings = standings.reset;
