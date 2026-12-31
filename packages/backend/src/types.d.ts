import { mongodb } from "@fastify/mongodb";
import "@fastify/session";

declare module "@fastify/session" {
	interface FastifySessionObject {
		/** Only the id, the user is read from the database on every request so bans and admin changes apply at once */
		user?: { steamId: string };
		renewedAt?: number;
	}
}

declare module "fastify" {
	interface FastifyRequest {
		webUser?: User;
	}
}

/**
Course file structure (from 0 to 6):
	Props,
	Checkpoints,
	Starting position,
	Starting angle,
	Course name,
	Entities,
	Restrict player's speed (0 is default, 325) | undefined,
*/
/** The first version of the format */
export type CourseData = [Array<object>, Array<object>, string, number, string, Array<object>, number?, Array<object>?];

export interface CourseContent {
	version: 1 | 2;
	name: unknown;
	/** Only the second version has them */
	map?: unknown;
	mapversion?: unknown;
	authortime?: unknown;
	addons?: unknown;
	props: object[];
	cps: unknown[];
	pos: unknown;
	ang: unknown;
	entities: object[];
	speed?: unknown;
	spawnables?: object[];
	/** Rules set by the author, the same names as in RunSettings */
	rules?: unknown;
}

export interface User extends mongodb.WithId<mongodb.BSON.Document> {
	steamId: string;
	createdAt: number;
	username?: string;
	avatar?: string;
	admin?: boolean;
	ban?: UserBan;
}

export interface UserBan {
	reason: string;
	at: number;
	by: string;
}

export interface Course extends mongodb.WithId<mongodb.BSON.Document> {
	code: string;
	data?: mongodb.Binary;
	downloadCount: number;
	runsCount?: number;
	mapName: string;
	name: string;
	elementsCount: number;
	uploadedAt: number;
	updatedAt?: number;
	uploadedBy: {
		steamId: string;
		username: string;
	};
	workshopId: string | null;
	/** CRC32 of the course JSON as a decimal string, same as util.CRC() in GMod */
	crc?: string;
	/** How many times the course itself was changed, plus one. Missing until the first change */
	revision?: number;
	/** From the course file, used until the author has a record on the course */
	authorTime?: number | null;
}

/** Game settings a run was made with, reported by the game */
export interface RunSettings {
	/** Purist Mode, turned on by the player or by the server */
	purist?: boolean;
	puristWallrun?: boolean;
	/** 0 is off, 1 is the original one, 2 is Mirror's Edge style */
	kickGlitch?: number;
	speedLimit?: number;
	/** sv_gravity */
	gravity?: number;
	/** sv_airaccelerate */
	airAccelerate?: number;
	overdrive?: boolean;
	rollSpeedLoss?: boolean;
	dropkick?: boolean;
	quakeJump?: boolean;
	sideStep?: boolean;
	totsugeki?: boolean;
	totsugekiSpam?: boolean;
	totsugekiHeading?: boolean;
	totsugekiDir?: boolean;
	quickturnGround?: boolean;
	/** Something was switched during the run, the rest are the values from its start */
	changed?: boolean;
}

/** Best time of a player on a course. One document per (courseCode, steamId) pair. */
export interface CourseRecord extends mongodb.WithId<mongodb.BSON.Document> {
	courseCode: string;
	steamId: string;
	/** Best time in seconds */
	time: number;
	/** Settings of the best run, missing or null when the game didn't send them */
	settings?: RunSettings | null;
	/** How many times the player has finished the course */
	runs: number;
	createdAt: number;
	updatedAt: number;
}

/** A run that failed the speed check, hidden from every list until an admin approves it */
export interface PendingRecord extends mongodb.WithId<mongodb.BSON.Document> {
	courseCode: string;
	steamId: string;
	time: number;
	/** Time between checkpoints, the first one is from the start */
	splits: number[];
	settings?: RunSettings | null;
	reason: string;
	createdAt: number;
}
