import { formatNumber } from "@/lib/format";

// Defaults of the game's convars
export const DEFAULTS = {
	purist: true,
	puristWallrun: true,
	kickGlitch: 2,
	speedLimit: 325,
	gravity: 600,
	airAccelerate: 10,
	overdrive: true,
	rollSpeedLoss: true,
	dropkick: true,
	quakeJump: true,
	sideStep: true,
	totsugeki: true,
	totsugekiSpam: false,
	totsugekiHeading: false,
	totsugekiDir: false,
	quickturnGround: false,
};
export type SettingKey = keyof typeof DEFAULTS;

const KICK_GLITCH = ["off", "original", "mirrorsEdge"];

export const settingText = (t: (key: string) => string, key: SettingKey, value: boolean | number) => {
	if (typeof value === "boolean") return t(value ? "runSettings.on" : "runSettings.off");
	if (key === "kickGlitch" && KICK_GLITCH[value]) return t(`runSettings.kickGlitchModes.${KICK_GLITCH[value]}`);

	return formatNumber(value);
};
