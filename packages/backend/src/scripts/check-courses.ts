// pnpm --filter ./packages/backend check-courses
import config from "@/config.js";
import { parseCourse, validateCourse } from "@/utils/courseValidation.js";
import { mongodb } from "@fastify/mongodb";
import { brotliDecompressSync } from "zlib";

const client = await mongodb.MongoClient.connect(config.mongo, { serverSelectionTimeoutMS: 5000 });
const courses = client.db().collection("courses");

const sizes: { code: string; size: number }[] = [];
const reasons = new Map<string, string[]>();
let total = 0;

for await (const course of courses.find({}, { projection: { code: 1, data: 1 } })) {
	total++;

	let error: string | undefined;

	try {
		const json = brotliDecompressSync((course.data as mongodb.Binary).buffer);
		sizes.push({ code: course.code as string, size: json.length });

		const parsed = parseCourse(json.toString("utf-8"));
		error = "error" in parsed ? parsed.error : validateCourse(parsed.content);
	} catch (e) {
		error = `can't be read: ${(e as Error).message}`;
	}

	if (error) reasons.set(error, [...(reasons.get(error) ?? []), course.code as string]);
}

await client.close();

const failed = [...reasons.values()].reduce((sum, codes) => sum + codes.length, 0);
console.log(`${total} courses, ${failed} would be rejected now`);

for (const [reason, codes] of [...reasons].sort((a, b) => b[1].length - a[1].length)) {
	console.log(`\n${codes.length}  ${reason}\n    ${codes.slice(0, 20).join(" ")}${codes.length > 20 ? " ..." : ""}`);
}

console.log("\nBiggest courses, uncompressed");
for (const { code, size } of sizes.sort((a, b) => b.size - a.size).slice(0, 5)) {
	console.log(`    ${code}  ${(size / 1024).toFixed(0)} KB`);
}
