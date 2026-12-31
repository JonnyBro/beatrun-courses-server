export type PublicUser = {
	steamId: string;
	username: string | null;
	avatar: string | null;
	admin: boolean;
	banned: boolean;
	createdAt: number | null;
};

export type UserBan = {
	reason: string;
	at: number;
	by?: string;
};

export type Device = {
	id: string;
	kind: "game" | "legacy";
	name: string | null;
	/** Reported by the game itself */
	system: { os: "windows" | "linux" | "osx"; branch: string } | null;
	signInIp: string | null;
	/** ISO country code, null when the server has no GeoIP database */
	signInCountry: string | null;
	lastIp: string | null;
	lastCountry: string | null;
	createdAt: number;
	lastUsedAt: number;
	expiresAt: number;
};

export type DeviceLink = { code: string; confirmed: boolean; expiresAt: number };

export type Me = PublicUser & {
	/** Still has a game key from before sign-in, it should be replaced */
	legacyKey: boolean;
	ban: UserBan | null;
};

export type Course = {
	code: string;
	name: string;
	mapName: string;
	workshopId: string | null;
	elementsCount: number;
	downloadCount: number;
	runsCount: number;
	uploadedAt: number;
	updatedAt: number | null;
	/** Grows when the course itself changes, a new name doesn't count */
	revision: number;
	crc: string | null;
	authorTime: number | null;
	author: PublicUser;
	preview: string | null;
	mapTitle: string | null;
};

export type CourseDetails = Course & {
	props: number | null;
	checkpoints: number | null;
	entities: number | null;
	speedLimit: number | null;
	rules: RunSettings | null;
	/** Workshop addons without the map */
	addons: { id: string; title: string | null }[];
	players: number;
	bestTime: number | null;
	averageTime: number | null;
	canDelete: boolean;
};

export type Paginated<T> = {
	items: T[];
	total: number;
	page: number;
	pages: number;
};

export type CourseSort = "newest" | "oldest" | "downloads" | "runs" | "name";

export type CourseSearchParams = {
	q?: string;
	map?: string;
	author?: string;
	sort?: CourseSort;
	page?: number;
	limit?: number;
};

export type MapInfo = {
	name: string;
	count: number;
};

export type RunSettings = {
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
};

export type CourseRecord = {
	id: string;
	position: number;
	player: PublicUser;
	time: number;
	/** null for runs from older versions of the game */
	settings: RunSettings | null;
	runs: number;
	updatedAt: number;
	points: number;
};

export type CourseRecords = Paginated<CourseRecord> & {
	mine: Omit<CourseRecord, "player"> | null;
	worth: number;
};

export type UserRecord = {
	id: string;
	course: Course | null;
	courseCode: string;
	time: number;
	runs: number;
	updatedAt: number;
	position: number;
	points: number;
};

export type Profile = {
	user: PublicUser;
	stats: {
		courses: number;
		downloads: number;
		runsOnCourses: number;
		completed: number;
		worldRecords: number;
		points: number;
		runs: number;
		rank: number | null;
		rankedPlayers: number;
	};
};

export type SiteStats = {
	courses: number;
	users: number;
	records: number;
	maps: number;
	downloads: number;
	runs: number;
};

export type PlayerStanding = {
	position: number;
	player: PublicUser;
	points: number;
	completed: number;
	worldRecords: number;
	runs: number;
};

export type CreatorStanding = {
	position: number;
	player: PublicUser;
	courses: number;
	downloads: number;
	runs: number;
};

export type AdminUser = PublicUser & {
	ban: UserBan | null;
	courses: number;
	records: number;
};

export type AdminRecord = {
	id: string;
	courseCode: string;
	courseName: string | null;
	player: PublicUser;
	time: number;
	runs: number;
	updatedAt: number;
};

export type PendingRecord = {
	id: string;
	courseCode: string;
	courseName: string | null;
	player: PublicUser;
	time: number;
	splits: number[];
	settings: RunSettings | null;
	reason: string;
	createdAt: number;
};

export type AdminAction =
	| "user.update"
	| "user.delete"
	| "course.update"
	| "course.replace"
	| "course.delete"
	| "record.delete"
	| "pending.approve"
	| "pending.reject";

export type AdminLogEntry = {
	id: string;
	at: number;
	admin: PublicUser;
	action: AdminAction;
	/** steamId for user actions, course code for the rest */
	target: string;
	details: Record<string, unknown>;
};
