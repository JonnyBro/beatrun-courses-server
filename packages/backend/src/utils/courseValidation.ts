import { CourseContent, RunSettings } from "@/types.js";

// Same limits as Beatrun_ValidateCourse in the gamemode, a course past them wouldn't load anyway
const MAX_ELEMENTS = 4096;
const MAX_CHECKPOINTS = 512;
const MAX_SPAWNABLES = 256;
const MAX_COORD = 65536;
const MAX_NAME_LENGTH = 128;
const MAX_AUTHOR_TIME = 86400;
const MAX_ADDONS = 50;

const ENTITY_CLASSES = new Set([
	"br_swingpipe",
	"br_swingrope",
	"br_ladder",
	"br_balance",
	"br_mat",
	"br_laser",
	"br_zipline",
	"tt_cp",
	"br_swingbar",
	"br_hookpoint",
	"br_jumppad",
]);

const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isPoint = (v: number[] | undefined) => !!v && v.every(c => Math.abs(c) <= MAX_COORD);

const parseTriple = (value: unknown, open: string, close: string) => {
	if (typeof value !== "string" || !value.startsWith(open) || !value.endsWith(close)) return;

	const parts = value.slice(1, -1).trim().split(/\s+/).map(Number);

	return parts.length === 3 && parts.every(Number.isFinite) ? parts : undefined;
};

/** util.TableToJSON stores vectors as "[x y z]" strings */
export const parseVector = (value: unknown) => parseTriple(value, "[", "]");

/** ...and angles as "{p y r}" */
const parseAngle = (value: unknown) => parseTriple(value, "{", "}");

const isPos = (v: unknown) => isPoint(parseVector(v));
const isAng = (v: unknown) => isPoint(parseAngle(v));
const isAddonId = (v: unknown) => typeof v === "string" && /^\d{1,20}$/.test(v);
const isOptionalBool = (v: unknown) => v === undefined || typeof v === "boolean";

// Models and spawnables depend on what the game server has installed, so only their shape can be checked here
const isModelPath = (v: unknown) =>
	typeof v === "string" && v.length <= 260 && /^models\/[\w\-./ ]+\.mdl$/i.test(v) && !v.includes("..");
const isSpawnableId = (v: unknown) => typeof v === "string" && /^(vehicle|npc):[\w\-. ]{1,64}$/.test(v);

type Item = Record<string, unknown>;

const isItem = (v: unknown): v is Item => typeof v === "object" && v !== null && !Array.isArray(v);

const checkProp = (p: Item) => {
	if (!isPos(p.pos) || !isAng(p.ang)) return "invalid position or angle";
	if (!isOptionalBool(p.hr)) return "invalid hr flag";

	const model = p.model;
	if (isNumber(model)) {
		return Number.isInteger(model) && model >= 1 && model <= MAX_ELEMENTS ? undefined : "invalid model";
	}

	return isModelPath(model) ? undefined : "invalid model";
};

// Fields the game reads for these classes on top of pos and ang
const positions = { StartPos: isPos, EndPos: isPos };
const length = (v: unknown) => isNumber(v) && Math.abs(v) <= MAX_COORD;

const ENTITY_FIELDS = new Map<string, Record<string, (v: unknown) => boolean>>([
	["br_zipline", positions],
	["br_swingrope", positions],
	["br_ladder", { LadderHeight: length }],
	["br_balance", { BalanceLength: length }],
	["br_jumppad", { Power: v => isNumber(v) && v >= 100 && v <= 3000 }],
]);

const checkEntity = (e: Item) => {
	if (typeof e.ent !== "string" || !ENTITY_CLASSES.has(e.ent)) return "unknown class";
	if (!isPos(e.pos) || !isAng(e.ang)) return "invalid position or angle";
	if (!isOptionalBool(e.TwoWay)) return "invalid TwoWay flag";

	for (const [field, check] of Object.entries(ENTITY_FIELDS.get(e.ent) ?? {})) {
		if (!check(e[field])) return `invalid ${field}`;
	}
};

export const parseCheckpoint = (cp: unknown) => {
	if (!isItem(cp)) return { pos: parseVector(cp), tilted: false, tall: true };

	return { pos: parseVector(cp.pos), tilted: cp.ang !== undefined, tall: cp.tall === true };
};

const isCheckpoint = (cp: unknown) =>
	isPoint(parseCheckpoint(cp).pos) &&
	(!isItem(cp) || ((cp.ang === undefined || isAng(cp.ang)) && isOptionalBool(cp.tall) && isOptionalBool(cp.ring)));

const checkSpawnable = (s: Item) => {
	if (!isSpawnableId(s.id)) return "invalid id";
	if (!isPos(s.pos) || !isAng(s.ang)) return "invalid position or angle";
	if (s.weapon !== undefined && !(typeof s.weapon === "string" && /^\w{0,64}$/.test(s.weapon))) {
		return "invalid weapon";
	}
	if (!isOptionalBool(s.noai)) return "invalid noai flag";
};

const isBool = (v: unknown) => typeof v === "boolean";
const isIn = (min: number, max: number) => (v: unknown) => isNumber(v) && v >= min && v <= max;

// Same as BeatrunRules in the gamemode
const RULES: Record<string, (v: unknown) => boolean> = {
	gravity: isIn(100, 2000),
	airAccelerate: isIn(0, 1000),
	purist: isBool,
	puristWallrun: isBool,
	kickGlitch: v => v === 0 || v === 1 || v === 2,
	overdrive: isBool,
	rollSpeedLoss: isBool,
	dropkick: isBool,
	quakeJump: isBool,
	sideStep: isBool,
	totsugeki: isBool,
	totsugekiSpam: isBool,
	totsugekiHeading: isBool,
	totsugekiDir: isBool,
};

const checkRules = (rules: unknown) => {
	if (rules === undefined) return;
	if (!isItem(rules)) return "Invalid course rules";

	const bad = Object.keys(RULES).find(name => rules[name] !== undefined && !RULES[name](rules[name]));
	if (bad) return `Invalid course rule: ${bad}`;
};

export const getRules = (course: CourseContent) => {
	if (!isItem(course.rules)) return null;

	const entries = Object.entries(course.rules).filter(([name]) => Object.hasOwn(RULES, name));

	return entries.length ? (Object.fromEntries(entries) as RunSettings) : null;
};

const checkList = (list: unknown, name: string, max: number, check: (item: Item) => string | undefined) => {
	if (list === undefined) return;
	if (!Array.isArray(list)) return `${name} is not a list`;
	if (list.length > max) return `Too many ${name} (${list.length}, max ${max})`;

	for (let i = 0; i < list.length; i++) {
		const item: unknown = list[i];
		const error = isItem(item) ? check(item) : "not an object";
		if (error) return `${name} #${i + 1}: ${error}`;
	}
};

const NOT_A_COURSE = "Not a course file";

const parseJson = (text: string): unknown => {
	try {
		return JSON.parse(text);
	} catch {
		return;
	}
};

const parseContent = (json: unknown): Omit<CourseContent, "version" | "name"> | undefined => {
	const fields = Array.isArray(json)
		? json.length >= 6 && json.length <= 8
			? {
					props: json[0],
					cps: json[1],
					pos: json[2],
					ang: json[3],
					entities: json[5],
					speed: json[6],
					spawnables: json[7],
				}
			: undefined
		: isItem(json)
			? json
			: undefined;
	if (!fields) return;

	const { props, cps, pos, ang, entities, speed, rules } = fields as Record<string, unknown>;
	const spawnables = (fields as Record<string, unknown>).spawnables ?? undefined;

	if (!Array.isArray(props) || !Array.isArray(cps) || !Array.isArray(entities)) return;
	if (spawnables !== undefined && !Array.isArray(spawnables)) return;

	return { props, cps, pos, ang, entities, speed, spawnables, rules };
};

export interface ParsedCourse {
	content: CourseContent;
	/** The part the game takes the CRC of: the whole file in the first version, the course string in the second */
	inner: string;
}

/** Both versions of the format, same as Beatrun_DecodeCourse in the gamemode. Checks only the shape */
export const parseCourse = (text: string): ParsedCourse | { error: string } => {
	const file = parseJson(text);

	if (!isItem(file)) {
		const content = parseContent(file);
		if (!content) return { error: NOT_A_COURSE };

		return { content: { ...content, version: 1, name: (file as unknown[])[4] }, inner: text };
	}

	if (file.version === undefined) return { error: NOT_A_COURSE };
	if (file.version !== 2) return { error: "The course was made in a newer version of Beatrun" };
	if (typeof file.course !== "string") return { error: NOT_A_COURSE };

	const content = parseContent(parseJson(file.course));
	if (!content) return { error: NOT_A_COURSE };

	return {
		content: {
			...content,
			version: 2,
			name: file.name,
			map: file.map,
			mapversion: file.mapversion,
			authortime: file.authortime,
			addons: file.addons,
		},
		inner: file.course,
	};
};

/** undefined when the course is fine, otherwise the reason it isn't */
export const validateCourse = (course: CourseContent): string | undefined => {
	const { props, cps: checkpoints, pos: start, ang: angle, name, entities, speed, spawnables } = course;

	const error =
		checkList(props, "props", MAX_ELEMENTS, checkProp) ??
		checkList(entities, "entities", MAX_ELEMENTS, checkEntity) ??
		checkList(spawnables, "spawnables", MAX_SPAWNABLES, checkSpawnable);
	if (error) return error;

	const total = props.length + entities.length + (spawnables?.length ?? 0);
	if (total > MAX_ELEMENTS) return `Too many elements (${total}, max ${MAX_ELEMENTS})`;

	if (!checkpoints.length) return "The course has no checkpoints";
	if (checkpoints.length > MAX_CHECKPOINTS) {
		return `Too many checkpoints (${checkpoints.length}, max ${MAX_CHECKPOINTS})`;
	}

	const badCheckpoint = checkpoints.findIndex(cp => !isCheckpoint(cp));
	if (badCheckpoint !== -1) return `Checkpoint #${badCheckpoint + 1} is invalid`;

	if (!isPos(start)) return "Invalid start position";
	if (!isNumber(angle)) return "Invalid start angle";

	if (typeof name !== "string") return "Invalid course name";
	if (/[\u0000-\u001f\u007f]/.test(name)) return "Course name can't contain control characters";
	if ([...name].length > MAX_NAME_LENGTH) return `Course name is too long (max ${MAX_NAME_LENGTH} characters)`;

	// 0 means no limit, the game clamps the rest to 325-1000. Some versions saved it as a string, tonumber() takes both
	const isSpeed = isNumber(speed) ? speed >= 0 : typeof speed === "string" && /^\d{1,9}(\.\d+)?$/.test(speed);
	if (speed !== undefined && speed !== null && !isSpeed) return "Invalid speed limit";

	const rulesError = checkRules(course.rules);
	if (rulesError) return rulesError;

	if (course.version === 1) return;

	if (!isMapName(course.map)) return "Invalid map name";
	if (course.mapversion !== undefined && !isNumber(course.mapversion)) return "Invalid map version";

	const { authortime } = course;
	if (authortime !== undefined && !(isNumber(authortime) && authortime > 0 && authortime <= MAX_AUTHOR_TIME)) {
		return "Invalid author time";
	}

	const { addons } = course;
	if (addons === undefined) return;
	if (!Array.isArray(addons) || addons.length > MAX_ADDONS || !addons.every(isAddonId)) return "Invalid addons list";
};

/** game.GetMap() is the .bsp file name, so anything a file name can hold except a way out of the folder */
export const isMapName = (v: unknown): v is string =>
	typeof v === "string" && /^[^/\\:*?"<>|\u0000-\u001f]{1,64}$/.test(v) && !v.includes("..");
