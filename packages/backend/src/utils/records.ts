import { CourseContent, CourseRecord, RunSettings } from "@/types.js";
import { parseCheckpoint, parseVector } from "@/utils/courseValidation.js";
import { getBannedSteamIds } from "@/utils/web.js";
import { FastifyInstance } from "fastify";

// sv_maxvelocity clamps every axis on its own, so horizontally a player can go sqrt(2) times faster than it
const MAX_HORIZONTAL_SPEED = 3500 * Math.SQRT2;
// tt_cp is a 150x150 box going 150 or 10000 units up, the run counts it as soon as the player's box touches it,
// so a checkpoint can be reached from this far away from its center (corner to corner)
const PLAYER_REACH = (75 + 16) * Math.SQRT2;
const VEHICLE_REACH = (75 + 300) * Math.SQRT2;
// A tilted one also reaches sideways, the corner of a low one is about 80 units further
const TILTED_REACH = 100;
const TALL_TILTED_REACH = 10_100;
// CurTime() moves in ticks and the hit is networked, so every split can be off by a bit
const SPLIT_TOLERANCE = 0.1;
const TOTAL_TOLERANCE = 0.05;
const MAX_SPLITS = 512;

export type RunCheck = { ok: true } | { ok: false; reject: string } | { ok: false; flag: string };

export const parseSplits = (raw: unknown) => {
	if (typeof raw !== "string") return;

	try {
		const splits = JSON.parse(raw) as unknown;

		if (!Array.isArray(splits) || !splits.length || splits.length > MAX_SPLITS) return;
		if (!splits.every(s => typeof s === "number" && Number.isFinite(s) && s >= 0)) return;

		return splits as number[];
	} catch {
		return;
	}
};

const BOOLEAN_SETTINGS = [
	"purist",
	"puristWallrun",
	"overdrive",
	"rollSpeedLoss",
	"dropkick",
	"quakeJump",
	"sideStep",
	"totsugeki",
	"totsugekiSpam",
	"totsugekiHeading",
	"totsugekiDir",
	"quickturnGround",
	"changed",
] as const;
const NUMBER_SETTINGS = ["kickGlitch", "speedLimit", "gravity", "airAccelerate"] as const;

/** Unknown settings are dropped, so a newer game can send more of them */
export const parseSettings = (raw: unknown) => {
	if (typeof raw !== "string") return;

	try {
		const input = JSON.parse(raw) as Record<string, unknown> | null;
		if (!input || typeof input !== "object" || Array.isArray(input)) return;

		const settings: RunSettings = {};

		for (const key of BOOLEAN_SETTINGS) {
			const value = input[key];
			if (value === undefined) continue;
			if (typeof value !== "boolean") return;
			settings[key] = value;
		}

		for (const key of NUMBER_SETTINGS) {
			const value = input[key];
			if (value === undefined) continue;
			if (typeof value !== "number" || !Number.isFinite(value)) return;
			settings[key] = value;
		}

		return settings;
	} catch {
		return;
	}
};

/**
 * Times come straight from the game, so they can be anything. Runs that can't be real at all are rejected,
 * runs faster than the engine allows are only flagged: teleports on the map or a raised sv_maxvelocity
 * make those possible, so an admin has to look at them
 */
export const checkRun = (data: CourseContent | undefined, time: number, splits: number[]): RunCheck => {
	const total = splits.reduce((sum, s) => sum + s, 0);
	if (Math.abs(total - time) > TOTAL_TOLERANCE) return { ok: false, reject: "Splits don't add up to the time" };

	if (!data) return { ok: true };

	const checkpoints = data.cps.map(parseCheckpoint);
	if (splits.length !== checkpoints.length) return { ok: false, reject: "Wrong number of checkpoint splits" };

	const start = parseVector(data.pos);
	if (!start || checkpoints.some(cp => !cp.pos)) return { ok: true };

	const points = checkpoints.map(cp => cp.pos!);

	const hasVehicles = (data.spawnables ?? []).some(s => {
		const id = (s as { id?: unknown }).id;

		return typeof id === "string" && id.startsWith("vehicle:");
	});
	const baseReach = hasVehicles ? VEHICLE_REACH : PLAYER_REACH;
	const reach = checkpoints.map(cp => {
		if (!cp.tilted) return baseReach;

		return baseReach + (cp.tall ? TALL_TILTED_REACH : TILTED_REACH);
	});

	for (let i = 0; i < splits.length; i++) {
		const from = i === 0 ? start : points[i - 1];
		const to = points[i];
		const distance = Math.hypot(to[0] - from[0], to[1] - from[1]) - reach[i] - (i === 0 ? 0 : reach[i - 1]);
		const minimum = Math.max(0, distance) / MAX_HORIZONTAL_SPEED - SPLIT_TOLERANCE;

		if (splits[i] < minimum) {
			return {
				ok: false,
				flag: `Checkpoint ${i + 1} in ${splits[i].toFixed(3)}s, at least ${minimum.toFixed(3)}s is possible`,
			};
		}
	}

	return { ok: true };
};

/** Keeps the best time of a player on a course and returns where it puts them */
export const saveRecord = async (
	fastify: FastifyInstance,
	code: string,
	steamId: string,
	time: number,
	settings: RunSettings | null,
) => {
	const records = fastify.getCollection("records")!;
	const now = Date.now();
	const own = { courseCode: code, steamId };
	const run = { time, settings, updatedAt: now };

	const { upsertedCount } = await records.updateOne(
		own,
		{ $inc: { runs: 1 }, $setOnInsert: { createdAt: now, ...run } },
		{ upsert: true },
	);

	// Compared by the database, so of two runs saved at once the slower one can't replace the faster one
	const isPersonalBest =
		upsertedCount > 0 ||
		(await records.updateOne({ ...own, time: { $gt: time } }, { $set: run })).modifiedCount > 0;
	const current = isPersonalBest ? null : ((await records.findOne(own)) as CourseRecord | null);

	await fastify.getCoursesCollection()?.updateOne({ code }, { $inc: { runsCount: 1 } });

	const best = current?.time ?? time;
	const banned = await getBannedSteamIds(fastify);
	const position =
		(await records.countDocuments({ courseCode: code, steamId: { $nin: banned }, time: { $lt: best } })) + 1;

	return { isPersonalBest, best, position };
};

/** One run waiting for review per player and course, the fastest one */
export const savePendingRecord = async (
	fastify: FastifyInstance,
	code: string,
	steamId: string,
	time: number,
	splits: number[],
	settings: RunSettings | null,
	reason: string,
) => {
	const pending = fastify.getCollection("pendingRecords")!;
	const existing = await pending.findOne({ courseCode: code, steamId });
	if (existing && existing.time <= time) return;

	await pending.updateOne(
		{ courseCode: code, steamId },
		{ $set: { time, splits, settings, reason, createdAt: Date.now() } },
		{ upsert: true },
	);
};
