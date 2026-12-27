import { CourseData } from "@/types.js";
import { validateCourse } from "@/utils/courseValidation.js";
import { compressCourse, decompressCourse } from "@/utils/lzma.js";
import { checkRun, parseSplits } from "@/utils/records.js";
import { recordPoints } from "@/utils/web.js";
import assert from "node:assert/strict";
import { test } from "node:test";

const prop = { pos: "[0 0 0]", ang: "{0 0 0}", model: "models/props_c17/oildrum001.mdl" };
const course = (props: object[] = [prop], checkpoints = ["[1000 0 0]", "[2000 0 0]"]) =>
	[props, checkpoints, "[0 0 0]", 0, "Test", []] as unknown as CourseData;

void test("validateCourse", () => {
	assert.equal(validateCourse(course()), undefined);
	assert.match(validateCourse(course([prop], []))!, /no checkpoints/);
	assert.match(validateCourse(course([{ ...prop, model: "models/../secret.mdl" }]))!, /invalid model/);
	assert.match(validateCourse(course([{ ...prop, pos: "[0 0 99999]" }]))!, /invalid position/);
	assert.match(validateCourse(course(Array.from({ length: 4097 }, () => prop)))!, /Too many props/);
});

void test("parseSplits", () => {
	assert.deepEqual(parseSplits("[1, 2.5]"), [1, 2.5]);
	for (const bad of ["", "[]", "[-1]", '["1"]', "{}"]) assert.equal(parseSplits(bad), undefined);
});

void test("checkRun", () => {
	assert.deepEqual(checkRun(course(), 2, [1, 1]), { ok: true });
	assert.ok("reject" in checkRun(course(), 3, [1, 1]), "splits don't add up");
	assert.ok("reject" in checkRun(course(), 2, [2]), "wrong number of splits");
	assert.ok("flag" in checkRun(course(), 2, [1.99, 0.01]), "faster than the engine allows");
});

void test("recordPoints", () => {
	assert.equal(recordPoints(60, 60, 5), 500);
	assert.equal(recordPoints(120, 60, 5), 250);
	assert.equal(recordPoints(60, 60, 50), 1000);
	assert.equal(recordPoints(1, 60, 5), 500, "a banned player faster than the record");
});

void test("a course survives LZMA unchanged, or its CRC would differ", async () => {
	const json = JSON.stringify(course()).replace("Test", "Тест");

	assert.equal(await decompressCourse(Buffer.from(await compressCourse(json))), json);
});
