export const MEDALS = ["author", "gold", "silver", "bronze"] as const;
export type Medal = (typeof MEDALS)[number];

// Same as in sh/Medals.lua of the gamemode: rounded up to 0.1 seconds. The small number is
// for the ones like 2.3, which are a bit less than that and would be shown as 2.29
const FACTORS = { gold: 1.06, silver: 1.2, bronze: 1.5 };

export const medalTime = (medal: Medal, authorTime: number) =>
	medal === "author" ? authorTime : Math.ceil(authorTime * FACTORS[medal] * 10 - 0.00001) / 10 + 0.000001;

export const getMedal = (time: number, authorTime: number | null) =>
	authorTime === null ? undefined : MEDALS.find(medal => time <= medalTime(medal, authorTime) + 0.0005);
