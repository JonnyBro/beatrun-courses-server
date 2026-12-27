import { ensureIndex } from "./helpers.js";
import { Migration } from "./types.js";

export default {
	id: "010-courses-uploaded-index",
	description: "Index courses by upload date, the default order of the list",
	up: async db => {
		await ensureIndex(db, "courses", { uploadedAt: -1 });
	},
} satisfies Migration;
