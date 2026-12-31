import { ParsedCourse, parseCourse, validateCourse } from "@/utils/courseValidation.js";
import { compressCourse, decompressCourse } from "@/utils/lzma.js";
import { checkRun, parseSplits } from "@/utils/records.js";
import { recordPoints } from "@/utils/web.js";
import assert from "node:assert/strict";
import { test } from "node:test";

const prop = { pos: "[0 0 0]", ang: "{0 0 0}", model: "models/props_c17/oildrum001.mdl" };
const course = (props: object[] = [prop], checkpoints = ["[1000 0 0]", "[2000 0 0]"]) =>
	JSON.stringify([props, checkpoints, "[0 0 0]", 0, "Test", []]);
const content = (text: string) => (parseCourse(text) as ParsedCourse).content;
const wrap = (inner: string, map: unknown = "gm_construct", version = 2) =>
	JSON.stringify({ version, name: "Renamed", map, course: inner });

void test("validateCourse", () => {
	assert.equal(validateCourse(content(course())), undefined);
	assert.match(validateCourse(content(course([prop], [])))!, /no checkpoints/);
	assert.match(validateCourse(content(course([{ ...prop, model: "models/../secret.mdl" }])))!, /invalid model/);
	assert.match(validateCourse(content(course([{ ...prop, pos: "[0 0 99999]" }])))!, /invalid position/);
	assert.match(validateCourse(content(course(Array.from({ length: 4097 }, () => prop))))!, /Too many props/);
});

void test("an old course inside of a new file keeps its content and CRC", () => {
	const parsed = parseCourse(wrap(course())) as ParsedCourse;

	assert.equal(parsed.inner, course());
	assert.equal(parsed.content.name, "Renamed");
	assert.equal(validateCourse(parsed.content), undefined);
	assert.deepEqual(parsed.content.cps, content(course()).cps);
});

void test("the second version of the format", () => {
	const inner = {
		props: [prop],
		cps: ["[1000 0 0]"],
		pos: "[0 0 0]",
		ang: 0,
		entities: [],
		speed: 0,
		spawnables: [],
	};

	assert.equal(validateCourse(content(wrap(JSON.stringify(inner)))), undefined);
	assert.match(validateCourse(content(wrap(JSON.stringify(inner), "../x")))!, /map name/);

	const withAuthorTime = (authortime: unknown) =>
		validateCourse(content(JSON.stringify({ ...JSON.parse(wrap(JSON.stringify(inner))), authortime })));
	assert.equal(withAuthorTime(43.015), undefined);
	for (const bad of [0, -1, "43", 1e9]) assert.match(withAuthorTime(bad)!, /author time/);

	const withAddons = (addons: unknown) =>
		validateCourse(content(JSON.stringify({ ...JSON.parse(wrap(JSON.stringify(inner))), addons })));
	assert.equal(withAddons(["104691717"]), undefined);
	for (const bad of ["1", [1], ["../x"], Array.from({ length: 51 }, () => "1")]) {
		assert.match(withAddons(bad)!, /addons/);
	}

	const withRules = (rules: unknown) => validateCourse(content(wrap(JSON.stringify({ ...inner, rules }))));
	assert.equal(withRules({ gravity: 300, dropkick: false, kickGlitch: 1, newerRule: "x" }), undefined);
	for (const bad of [[], "x", { gravity: 5 }, { dropkick: 1 }, { kickGlitch: 1.5 }]) {
		assert.match(withRules(bad)!, /course rule/);
	}

	const withCheckpoint = (cp: unknown) => validateCourse(content(wrap(JSON.stringify({ ...inner, cps: [cp] }))));
	assert.equal(withCheckpoint({ pos: "[1000 0 0]" }), undefined);
	assert.equal(withCheckpoint({ pos: "[1000 0 0]", ang: "{90 0 0}", tall: true }), undefined);
	for (const bad of [{}, { pos: "[1000 0 0]", ang: "up" }, { pos: "[1000 0 0]", tall: 1 }]) {
		assert.match(withCheckpoint(bad)!, /Checkpoint #1/);
	}

	for (const bad of [wrap(course(), "gm_construct", 3), wrap("{}"), wrap("oops"), "{}", "1", "null"]) {
		assert.ok("error" in parseCourse(bad), bad);
	}
});

void test("parseSplits", () => {
	assert.deepEqual(parseSplits("[1, 2.5]"), [1, 2.5]);
	for (const bad of ["", "[]", "[-1]", '["1"]', "{}"]) assert.equal(parseSplits(bad), undefined);
});

void test("checkRun", () => {
	assert.deepEqual(checkRun(content(course()), 2, [1, 1]), { ok: true });
	assert.ok("reject" in checkRun(content(course()), 3, [1, 1]), "splits don't add up");
	assert.ok("reject" in checkRun(content(course()), 2, [2]), "wrong number of splits");
	assert.ok("flag" in checkRun(content(course()), 2, [1.99, 0.01]), "faster than the engine allows");

	const tilted = { ...content(course()), cps: ["[1000 0 0]", { pos: "[2000 0 0]", ang: "{90 0 0}", tall: true }] };
	assert.deepEqual(checkRun(tilted, 2, [1.99, 0.01]), { ok: true }, "a tall column on a wall reaches far");
});

void test("recordPoints", () => {
	assert.equal(recordPoints(60, 60, 5), 500);
	assert.equal(recordPoints(120, 60, 5), 250);
	assert.equal(recordPoints(60, 60, 50), 1000);
	assert.equal(recordPoints(1, 60, 5), 500, "a banned player faster than the record");
});

void test("a course survives LZMA unchanged, or its CRC would differ", async () => {
	const json = course().replace("Test", "Тест");

	assert.equal(await decompressCourse(Buffer.from(await compressCourse(json))), json);
});
