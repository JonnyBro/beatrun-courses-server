import { SteamUser } from "@/modules/steam.js";
import { User } from "@/types.js";
import { randomInt } from "crypto";
import { FastifyInstance } from "fastify";

const charsList = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

export const createUser = async (fastify: FastifyInstance, data: SteamUser | string, username?: string) => {
	const users = fastify.getUsersCollection();
	const isSUser = isSteamUser(data);

	const res = await users?.findOneAndUpdate(
		{ steamId: isSUser ? data.steamid : data },
		{
			$set: {
				username: isSUser ? sanitize(data.personaname) : sanitize(username),
				createdAt: Date.now(),
				admin: false,
			},
		},
		{
			upsert: true,
			returnDocument: "after",
		},
	);

	return res as User;
};

export const generateRandomString = (length: number, chars = charsList) => {
	let result = "";
	const charactersLength = chars.length;

	for (let i = 0; i < length; i++) {
		result += chars.charAt(randomInt(charactersLength));
	}

	return result;
};

export const sanitize = (string?: string) => {
	if (!string) return;

	string = string.toString().trim();

	const clean = string.replace(/[~`!@#$%^&*()=+[\]{}|\\;:'",<.>/?\u2018\u2019\u201C\u201D\u2013\u2014]/g, "");

	return clean;
};

export const randomNum = (min: number = 0, max: number = 100) => Math.floor(Math.random() * (max - min + 1)) + min;

export const generateCode = (blocksCount: number, blockLength: number) => {
	let code = "";

	for (let i = 0; i < blocksCount; i++) {
		code += generateRandomString(blockLength);
		if (i !== blocksCount - 1) code += "-";
	}

	return code.toUpperCase();
};

export const isSteamUser = (profile: SteamUser | string) => typeof profile !== "string";
