import { Course, CourseContent, CourseRecord } from "@/types.js";
import { isActingAsAdmin, logAdminAction } from "@/utils/adminLog.js";
import { getRules, isMapName, parseCourse, validateCourse } from "@/utils/courseValidation.js";
import { getUserFromToken } from "@/utils/devices.js";
import { generateCode, randomNum } from "@/utils/functions.js";
import { getWorkshopItems } from "@/modules/workshop.js";
import { limits } from "@/plugins/rateLimit.js";
import { compressCourse, CourseTooBigError, decompressCourse, MAX_COURSE_SIZE } from "@/utils/lzma.js";
import { checkRun, parseSettings, parseSplits, savePendingRecord, saveRecord } from "@/utils/records.js";
import {
	cacheForMinute,
	courseWorth,
	decodeCourseData,
	escapeRegex,
	getBannedSteamIds,
	getSessionUser,
	getUsersMap,
	isWorkshopId,
	parsePagination,
	recordPoints,
	requireUser,
	resetStandings,
	sendBanned,
	getAuthorTimes,
	toPublicCourses,
	toPublicUser,
} from "@/utils/web.js";
import { mongodb } from "@fastify/mongodb";
import { FastifyInstance, FastifyReply } from "fastify";
import { promisify } from "util";
import { brotliCompress, brotliDecompressSync, crc32 } from "zlib";

const compress = promisify(brotliCompress);

/** Older versions of the game don't send the format and get the array, undefined if the course isn't one */
const encodeCourse = async (fastify: FastifyInstance, course: Course, version: 1 | 2) => {
	const parsed = decodeCourseData(course);

	// Too broken to know its version, the game explains what's wrong
	if (!parsed) return compressCourse(brotliDecompressSync(course.data!.buffer).toString("utf-8"));

	const { content, inner } = parsed;
	if (version === 1) return inner.trimStart().startsWith("[") ? compressCourse(inner) : undefined;

	const authorTime = (await getAuthorTimes(fastify, [course])).get(course.code);

	return compressCourse(
		JSON.stringify({
			version: 2,
			name: course.name,
			map: course.mapName,
			mapversion: content.map === course.mapName ? content.mapversion : undefined,
			authortime: authorTime ?? undefined,
			addons: content.addons,
			course: inner,
		}),
	);
};

// Base64 of an uncompressed course of the biggest allowed size
const COURSE_BODY_LIMIT = Math.ceil((MAX_COURSE_SIZE * 4) / 3) + 1024;

const checkMapHeaders = (mapName: unknown, workshopId: unknown) => {
	if (!isMapName(mapName)) return "Invalid map name";
	if (workshopId && !isWorkshopId(workshopId)) return "Invalid Workshop id";
};

interface CourseFile {
	content: CourseContent;
	data: mongodb.Binary;
	crc: string;
}

type UploadedCourse = CourseFile | { status: number; message: string };

/** The game sends LZMA, the website also takes the plain JSON from a course file */
const readUploadedCourse = async (data: string, mapName: string): Promise<UploadedCourse> => {
	const raw = Buffer.from(data, "base64");
	let courseString: string | undefined;

	if (/^[[{]/.test(raw.toString("utf-8", 0, 16).trimStart())) {
		courseString = raw.toString("utf-8");
	} else {
		try {
			courseString = await decompressCourse(raw);
		} catch (e) {
			if (!(e instanceof CourseTooBigError)) throw e;

			return { status: 413, message: "Course is too big" };
		}
	}

	if (!courseString) return { status: 400, message: "Course file is invalid" };

	const parsed = parseCourse(courseString);
	const error = "error" in parsed ? parsed.error : validateCourse(parsed.content);
	if ("error" in parsed || error) return { status: 400, message: error! };

	const { content, inner } = parsed;

	if (content.version > 1 && content.map !== mapName) {
		return { status: 400, message: `This course is made for ${content.map as string}, not for ${mapName}` };
	}

	// Compressed here so nothing slow sits between the duplicate check and the save
	return { content, data: new mongodb.Binary(await compress(courseString)), crc: String(crc32(inner)) };
};

/** Another course with exactly the same content, the same file uploaded again gets the old code instead */
const findSameCourse = async (fastify: FastifyInstance, crc: string, exceptCode?: string) =>
	(await fastify
		.getCoursesCollection()
		?.find(
			{
				crc,
				...(exceptCode && { code: { $ne: exceptCode } }),
			},
			{ projection: { code: 1 } },
		)
		.sort({ uploadedAt: 1 })
		.limit(1)
		.next()) as { code: string } | null | undefined;

const sendDuplicate = (reply: FastifyReply, code: string) =>
	reply.status(409).send({
		code: 409,
		message: `This course is already in the database: ${code}`,
		data: { duplicate: code },
	});

const elementsCount = ({ props, entities, spawnables }: CourseContent) =>
	props.length + entities.length + (spawnables?.length ?? 0);

const replaceCourseData = async (
	fastify: FastifyInstance,
	{ code, crc: oldCrc, revision = 1 }: Course,
	{ content, data, crc }: CourseFile,
	map?: { mapName: string; workshopId: string | null },
) => {
	const authorTime = content.authortime as number | undefined;
	const isSame = crc === oldCrc;

	await fastify.getCoursesCollection()?.updateOne(
		{ code },
		{
			$set: {
				name: content.name as string,
				elementsCount: elementsCount(content),
				data,
				crc,
				updatedAt: Date.now(),
				...(!isSame && { runsCount: 0, revision: revision + 1 }),
				...((!isSame || authorTime) && { authorTime: authorTime ?? null }),
				...map,
			},
		},
	);

	if (isSame) return 0;

	const removed = await fastify.getCollection("records")?.deleteMany({ courseCode: code });
	await fastify.getCollection("pendingRecords")?.deleteMany({ courseCode: code });
	resetStandings();

	return removed?.deletedCount ?? 0;
};

const maps = cacheForMinute(async fastify => {
	const counts = await fastify
		.getCoursesCollection()
		?.aggregate([{ $group: { _id: "$mapName", count: { $sum: 1 } } }, { $sort: { count: -1, _id: 1 } }])
		.toArray();

	return (counts ?? []).filter(m => m._id).map(m => ({ name: m._id as string, count: m.count as number }));
});

const router = (fastify: FastifyInstance, _options: object) => {
	fastify.post(
		"/api/courses/upload",
		{
			config: limits.upload,
			bodyLimit: COURSE_BODY_LIMIT,
			schema: {
				headers: {
					type: "object",
					required: ["authorization", "mapname"],
					properties: {
						authorization: { type: "string" },
						mapname: { type: "string" },
						workshopid: { type: ["string", "null"] },
					},
				},
				body: {
					type: "object",
					required: ["data"],
					properties: {
						data: { type: "string" },
					},
				},
			},
		},
		async (req, reply) => {
			const key = req.headers.authorization!;
			const mapName = req.headers.mapname as string;
			const workshopId = req.headers.workshopid as string | null;

			const user = await getUserFromToken(fastify, key, req.ip);
			if (!user) {
				return reply.status(401).send({ code: reply.statusCode, message: "Unauthorized" });
			}

			if (user.ban) return sendBanned(reply, user);

			const headersError = checkMapHeaders(mapName, workshopId);
			if (headersError) return reply.status(400).send({ code: 400, message: headersError });

			const upload = await readUploadedCourse((req.body as { data: string }).data, mapName);
			if ("message" in upload) {
				return reply.status(upload.status).send({ code: upload.status, message: upload.message });
			}

			const same = await findSameCourse(fastify, upload.crc);
			if (same) return sendDuplicate(reply, same.code);

			const courses = fastify.getCollection("courses");

			let code: string;
			do code = generateCode(randomNum(2, 6), randomNum(2, 4));
			while (await courses?.findOne({ code }));

			const res = await courses?.findOneAndUpdate(
				{ code },
				{
					$set: {
						code,
						name: upload.content.name as string,
						elementsCount: elementsCount(upload.content),
						uploadedBy: {
							steamId: user.steamId,
							username: user.username,
						},
						uploadedAt: Date.now(),
						mapName,
						workshopId: workshopId || null,
						downloadCount: 0,
						data: upload.data,
						crc: upload.crc,
						authorTime: upload.content.authortime ?? null,
					},
				},
				{
					upsert: true,
					returnDocument: "after",
				},
			);

			if (!res) {
				return reply.status(500).send({
					code: reply.statusCode,
					message: "Error saving a course to the database. Report to administrator",
				});
			}

			reply.status(200).send({
				code: reply.statusCode,
				message: `Course uploaded successfully. Code: ${res.code}`,
			});
		},
	);

	fastify.post(
		"/api/courses/update",
		{
			config: limits.upload,
			bodyLimit: COURSE_BODY_LIMIT,
			schema: {
				headers: {
					type: "object",
					required: ["authorization", "code", "mapname"],
					properties: {
						authorization: { type: "string" },
						code: { type: "string" },
						mapname: { type: "string" },
						workshopid: { type: ["string", "null"] },
					},
				},
				body: {
					type: "object",
					required: ["data"],
					properties: {
						data: { type: "string" },
					},
				},
			},
		},
		async (req, reply) => {
			const user = await getUserFromToken(fastify, req.headers.authorization, req.ip);
			if (!user) return reply.status(401).send({ code: reply.statusCode, message: "Unauthorized" });
			if (user.ban) return sendBanned(reply, user);

			const code = req.headers.code as string;
			const course = await fastify.getCourse(code);
			if (!course) return reply.status(404).send({ code: reply.statusCode, message: "Course not found" });

			if (!user.admin && course.uploadedBy.steamId !== user.steamId) {
				return reply.status(403).send({ code: reply.statusCode, message: "Forbidden" });
			}

			const mapName = req.headers.mapname as string;
			const headersError = checkMapHeaders(mapName, req.headers.workshopid);
			if (headersError) return reply.status(400).send({ code: 400, message: headersError });

			if (mapName !== course.mapName) {
				return reply
					.status(400)
					.send({ code: reply.statusCode, message: `Course ${code} is made for ${course.mapName}` });
			}

			const upload = await readUploadedCourse((req.body as { data: string }).data, mapName);
			if ("message" in upload) {
				return reply.status(upload.status).send({ code: upload.status, message: upload.message });
			}

			const same = await findSameCourse(fastify, upload.crc, code);
			if (same) return sendDuplicate(reply, same.code);

			const workshopId = (req.headers.workshopid as string | undefined) || course.workshopId;
			const removed = await replaceCourseData(fastify, course, upload, { mapName, workshopId });

			if (isActingAsAdmin(user, course)) {
				await logAdminAction(fastify, user, "course.replace", code, {
					name: course.name,
					removedRecords: removed,
				});
			}

			reply.status(200).send({
				code: reply.statusCode,
				message: `Course ${code} updated, ${removed} records removed`,
				data: { code, removedRecords: removed },
			});
		},
	);

	fastify.get(
		"/api/courses/download",
		{
			config: limits.download,
			schema: {
				headers: {
					type: "object",
					required: ["code"],
					properties: {
						code: { type: "string" },
						format: { type: "string" },
					},
				},
			},
		},
		async (req, reply) => {
			const code = req.headers.code as string;
			if (!code) {
				return reply.status(400).send({ code: reply.statusCode, message: "Provide a course code" });
			}

			const courses = fastify.getCollection("courses");
			const course = await courses?.findOne({ code });
			if (!course) {
				return reply.status(404).send({ code: reply.statusCode, message: "Course not found" });
			}

			const file = await encodeCourse(fastify, course as Course, req.headers.format === "2" ? 2 : 1);
			if (!file) {
				return reply
					.status(400)
					.send({ code: reply.statusCode, message: "Update Beatrun, this course needs a newer version" });
			}

			await courses?.updateOne({ code }, { $inc: { downloadCount: 1 } });

			reply.status(200).send(file.toString("base64"));
		},
	);

	fastify.get("/api/courses/file/:code", { config: limits.download }, async (req, reply) => {
		const { code } = req.params as { code: string };

		const course = await fastify.getCourse(code);
		if (!course?.data) return reply.status(404).send({ code: reply.statusCode, message: "Course not found" });

		// In the version it was uploaded in: nobody knows which version of the game will open the file
		const version = decodeCourseData(course)?.content.version ?? 1;
		const file = await encodeCourse(fastify, course, version);

		await fastify.getCoursesCollection()?.updateOne({ code }, { $inc: { downloadCount: 1 } });

		// Same name the in-game menu uses when saving a course
		const filename = `${code.toLowerCase().replace(/[^a-z0-9_-]/g, "_")}.txt`;

		reply
			.header("Content-Type", "application/octet-stream")
			.header("Content-Disposition", `attachment; filename="${filename}"`)
			.status(200)
			.send(file);
	});

	fastify.post(
		"/api/courses/records",
		{
			config: limits.records,
			schema: {
				headers: {
					type: "object",
					required: ["authorization"],
					properties: {
						authorization: { type: "string" },
						code: { type: "string" },
						hash: { type: "string" },
					},
				},
				body: {
					type: "object",
					required: ["time"],
					properties: {
						time: { type: "number" },
						splits: { type: "string", maxLength: 16384 },
						settings: { type: "string", maxLength: 4096 },
					},
				},
			},
		},
		async (req, reply) => {
			const user = await getUserFromToken(fastify, req.headers.authorization, req.ip);
			if (!user) return reply.status(401).send({ code: reply.statusCode, message: "Unauthorized" });
			if (user.ban) return sendBanned(reply, user);

			// The game knows a loaded course only by its CRC (Course_ID), the code is optional
			const { code: codeHeader, hash } = req.headers as { code?: string; hash?: string };
			let course: Course | undefined;

			if (codeHeader) {
				course = await fastify.getCourse(codeHeader);

				// The game remembers codes by CRC, a code that doesn't match the loaded course must not get its record
				if (course && hash && course.crc !== hash) course = undefined;
			}

			if (!course && hash) {
				course = ((await fastify
					.getCoursesCollection()
					?.find({ crc: hash })
					.sort({ uploadedAt: 1 })
					.limit(1)
					.next()) ?? undefined) as Course | undefined;
			}

			if (!course) return reply.status(404).send({ code: reply.statusCode, message: "Course not found" });

			const code = course.code;
			const body = req.body as { time: number; splits?: string; settings?: string };
			const time = body.time;
			if (!Number.isFinite(time) || time <= 0 || time > 24 * 60 * 60) {
				return reply.status(400).send({ code: reply.statusCode, message: "Invalid time" });
			}

			if (body.splits === undefined) {
				return reply.status(400).send({
					code: reply.statusCode,
					message: "Update Beatrun, this version doesn't send checkpoint times",
				});
			}

			const splits = parseSplits(body.splits);
			if (!splits) return reply.status(400).send({ code: reply.statusCode, message: "Invalid checkpoint times" });

			// Versions of the game before run settings don't send them
			const settings = body.settings === undefined ? null : parseSettings(body.settings);
			if (settings === undefined) {
				return reply.status(400).send({ code: reply.statusCode, message: "Invalid run settings" });
			}

			const check = checkRun(decodeCourseData(course)?.content, time, splits);

			if (!check.ok && "reject" in check) {
				return reply.status(400).send({ code: reply.statusCode, message: check.reject });
			}

			if (!check.ok) {
				const own = await fastify
					.getCollection("records")
					?.findOne({ courseCode: code, steamId: user.steamId });

				// A run that doesn't beat the player's time changes nothing, no need to bother an admin with it
				if (!own || time < own.time) {
					await savePendingRecord(fastify, code, user.steamId, time, splits, settings, check.flag);

					return reply.status(202).send({
						code: reply.statusCode,
						message: "The run is waiting for review",
						data: { code, name: course.name, pending: true },
					});
				}
			}

			const { isPersonalBest, best, position } = await saveRecord(fastify, code, user.steamId, time, settings);

			reply.status(200).send({
				code: reply.statusCode,
				message: isPersonalBest ? "New personal best!" : "Run saved",
				data: { code, name: course.name, personalBest: isPersonalBest, best, position },
			});
		},
	);

	// ---------------------------------------------------------------------
	// Web API
	// ---------------------------------------------------------------------

	fastify.get(
		"/api/courses/search",
		{ schema: { querystring: { type: "object", properties: { q: { type: "string" } } } } },
		async (req, reply) => {
			const query = req.query as {
				q?: string;
				map?: string;
				author?: string;
				sort?: string;
				page?: string;
				limit?: string;
			};
			const { page, limit, skip } = parsePagination(query);

			const filter: Record<string, unknown> = {};
			if (query.q?.trim()) {
				const regex = { $regex: escapeRegex(query.q.trim()), $options: "i" };
				filter.$or = [{ name: regex }, { code: regex }, { mapName: regex }, { "uploadedBy.username": regex }];
			}
			if (query.map) filter.mapName = query.map;
			if (query.author) filter["uploadedBy.steamId"] = query.author;

			const sorts: Record<string, Record<string, 1 | -1>> = {
				newest: { uploadedAt: -1 },
				oldest: { uploadedAt: 1 },
				downloads: { downloadCount: -1, uploadedAt: -1 },
				runs: { runsCount: -1, uploadedAt: -1 },
				name: { name: 1 },
			};

			const courses = fastify.getCoursesCollection()!;
			const [items, total] = await Promise.all([
				courses
					.find(filter, { projection: { data: 0 } })
					.sort(sorts[query.sort ?? ""] ?? sorts.newest)
					.skip(skip)
					.limit(limit)
					.toArray(),
				courses.countDocuments(filter),
			]);

			reply.status(200).send({
				code: reply.statusCode,
				data: {
					items: await toPublicCourses(fastify, items as Course[]),
					total,
					page,
					pages: Math.max(1, Math.ceil(total / limit)),
				},
			});
		},
	);

	fastify.get("/api/courses/maps", async (_req, reply) => {
		reply.status(200).send({ code: reply.statusCode, data: await maps.get(fastify) });
	});

	fastify.get("/api/courses/info/:code", async (req, reply) => {
		const { code } = req.params as { code: string };

		const course = await fastify.getCourse(code);
		if (!course) return reply.status(404).send({ code: reply.statusCode, message: "Course not found" });

		const [publicCourse] = await toPublicCourses(fastify, [course]);
		const data = decodeCourseData(course)?.content;

		const stats = await fastify
			.getCollection("records")
			?.aggregate([
				{ $match: { courseCode: code, steamId: { $nin: await getBannedSteamIds(fastify) } } },
				{
					$group: {
						_id: null,
						players: { $sum: 1 },
						best: { $min: "$time" },
						average: { $avg: "$time" },
					},
				},
			])
			.toArray();

		const viewer = await getSessionUser(fastify, req);
		const addonIds = (data?.addons as string[] | undefined) ?? [];
		const addons = await getWorkshopItems(addonIds);

		reply.status(200).send({
			code: reply.statusCode,
			data: {
				...publicCourse,
				props: data ? data.props.length : null,
				checkpoints: data ? data.cps.length : null,
				entities: data ? data.entities.length + (data.spawnables?.length ?? 0) : null,
				speedLimit: data ? (data.speed ?? 0) : null,
				rules: data ? getRules(data) : null,
				addons: addonIds.map(id => ({ id, title: addons.get(id)?.title ?? null })),
				players: stats?.[0]?.players ?? 0,
				bestTime: stats?.[0]?.best ?? null,
				averageTime: stats?.[0]?.average ?? null,
				canDelete: Boolean(viewer && (viewer.admin || viewer.steamId === course.uploadedBy.steamId)),
			},
		});
	});

	fastify.get("/api/courses/info/:code/records", async (req, reply) => {
		const { code } = req.params as { code: string };
		const { page, limit, skip } = parsePagination(req.query as object, 50);

		const records = fastify.getCollection("records")!;
		const filter = { courseCode: code, steamId: { $nin: await getBannedSteamIds(fastify) } };
		const [items, total, best] = await Promise.all([
			records.find(filter).sort({ time: 1, updatedAt: 1 }).skip(skip).limit(limit).toArray(),
			records.countDocuments(filter),
			records.find(filter).sort({ time: 1 }).limit(1).next(),
		]);

		const users = await getUsersMap(
			fastify,
			items.map(r => r.steamId),
		);

		const viewer = await getSessionUser(fastify, req);
		let mine = null;

		if (viewer) {
			const own = (await records.findOne({ courseCode: code, steamId: viewer.steamId })) as CourseRecord | null;

			if (own) {
				mine = {
					id: own._id.toString(),
					position: (await records.countDocuments({ ...filter, time: { $lt: own.time } })) + 1,
					time: own.time,
					settings: own.settings ?? null,
					runs: own.runs,
					updatedAt: own.updatedAt,
					points: recordPoints(own.time, best?.time ?? own.time, total),
				};
			}
		}

		reply.status(200).send({
			code: reply.statusCode,
			data: {
				items: (items as CourseRecord[]).map((r, i) => ({
					id: r._id.toString(),
					position: skip + i + 1,
					player: toPublicUser(users.get(r.steamId), { steamId: r.steamId }),
					time: r.time,
					settings: r.settings ?? null,
					runs: r.runs,
					updatedAt: r.updatedAt,
					points: recordPoints(r.time, best?.time ?? r.time, total),
				})),
				total,
				worth: courseWorth(total),
				page,
				pages: Math.max(1, Math.ceil(total / limit)),
				mine,
			},
		});
	});

	fastify.put(
		"/api/courses/info/:code/file",
		{
			config: limits.upload,
			preHandler: requireUser(fastify),
			bodyLimit: COURSE_BODY_LIMIT,
			schema: {
				body: {
					type: "object",
					required: ["data"],
					properties: {
						data: { type: "string" },
					},
				},
			},
		},
		async (req, reply) => {
			const { code } = req.params as { code: string };
			const user = req.webUser!;
			if (user.ban) return sendBanned(reply, user);

			const course = await fastify.getCourse(code);
			if (!course) return reply.status(404).send({ code: reply.statusCode, message: "Course not found" });

			if (!user.admin && course.uploadedBy.steamId !== user.steamId) {
				return reply.status(403).send({ code: reply.statusCode, message: "Forbidden" });
			}

			const upload = await readUploadedCourse((req.body as { data: string }).data, course.mapName);
			if ("message" in upload) {
				return reply.status(upload.status).send({ code: upload.status, message: upload.message });
			}

			const same = await findSameCourse(fastify, upload.crc, code);
			if (same) return sendDuplicate(reply, same.code);

			const removed = await replaceCourseData(fastify, course, upload);

			if (isActingAsAdmin(user, course)) {
				await logAdminAction(fastify, user, "course.replace", code, {
					name: course.name,
					removedRecords: removed,
				});
			}

			reply.status(200).send({ code: reply.statusCode, data: { code, removedRecords: removed } });
		},
	);

	fastify.delete("/api/courses/info/:code", { preHandler: requireUser(fastify) }, async (req, reply) => {
		const { code } = req.params as { code: string };
		const user = req.webUser!;

		const course = await fastify.getCourse(code);
		if (!course) return reply.status(404).send({ code: reply.statusCode, message: "Course not found" });

		if (!user.admin && course.uploadedBy.steamId !== user.steamId) {
			return reply.status(403).send({ code: reply.statusCode, message: "Forbidden" });
		}

		await fastify.getCoursesCollection()?.deleteOne({ code });
		await fastify.getCollection("records")?.deleteMany({ courseCode: code });
		await fastify.getCollection("pendingRecords")?.deleteMany({ courseCode: code });
		resetStandings();

		if (isActingAsAdmin(user, course)) {
			await logAdminAction(fastify, user, "course.delete", code, {
				name: course.name,
				author: course.uploadedBy.steamId,
			});
		}

		reply.status(200).send({ code: reply.statusCode, message: `Course with code '${code}' deleted successfully` });
	});
};

export default router;
