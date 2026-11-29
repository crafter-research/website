import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { slicePolyline } from "../src/lib/atlas/canvas";
import { type KhipuRecord, parseIndexJson, parseKhipuJson, parseThumbsJson } from "../src/lib/atlas/data";
import { type DiagramModel, cordRows, defaultMode, layoutKhipu, pointAt } from "../src/lib/atlas/diagram";
import {
	defaultFilters,
	facetCounts,
	normalizeEntries,
	pageSlice,
	queryEntries,
	readUrl,
	scoreEntry,
	writeUrl,
} from "../src/lib/atlas/filters";
import { binColor, decodeThumb } from "../src/lib/atlas/thumb";
import { DOMAIN_TOOLS, clampLimit, crafterAtlasKhipu, requireKhipuId } from "../src/lib/atlas/webmcp-tools";
import { allowStep } from "../src/lib/webmcp";

const dataDir = fileURLToPath(new URL("../public/atlas/data/", import.meta.url));

const URL_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

function encodeBase64Url(bytes: readonly number[]): string {
	let out = "";
	for (let index = 0; index < bytes.length; index += 3) {
		const a = bytes[index];
		const b = bytes[index + 1] ?? 0;
		const c = bytes[index + 2] ?? 0;
		out += URL_ALPHABET[a >> 2];
		out += URL_ALPHABET[((a & 3) << 4) | (b >> 4)];
		if (index + 1 < bytes.length) out += URL_ALPHABET[((b & 15) << 2) | (c >> 6)];
		if (index + 2 < bytes.length) out += URL_ALPHABET[c & 63];
	}
	return out;
}

function readJson<T>(relative: string): T {
	return JSON.parse(readFileSync(`${dataDir}${relative}`, "utf8")) as T;
}

function readKhipu(id: string): KhipuRecord | null {
	try {
		const raw = readJson<Record<string, unknown>>(`k/${id}.json`);
		if (raw.v !== 2) return null;
		return parseKhipuJson(raw);
	} catch {
		return null;
	}
}

let passed = 0;
const failures: string[] = [];

async function test(name: string, run: () => void | Promise<void>): Promise<void> {
	try {
		await run();
		passed += 1;
		console.log(`  ok  ${name}`);
	} catch (error) {
		failures.push(`${name}: ${error instanceof Error ? error.message : String(error)}`);
		console.log(`  FAIL ${name}`);
		console.log(`       ${error instanceof Error ? error.message : String(error)}`);
	}
}

const EPSILON = 1e-6;

function verticalTails(model: DiagramModel): number {
	let checked = 0;
	for (const geom of model.subsidiaries) {
		const points = geom.pts;
		const tail = points[points.length - 1];
		const before = points[points.length - 2];
		assert.ok(before != null, `${geom.cid} has a single point`);
		assert.ok(
			Math.abs(tail[0] - before[0]) < EPSILON,
			`${geom.cid} tail is not vertical (${before[0]} → ${tail[0]})`,
		);
		checked += 1;
	}
	return checked;
}

function syntheticKhipu(): KhipuRecord {
	const cords = [] as KhipuRecord["cords"];
	const push = (cid: string, kind: string, len: number, group: string, seq: number, pos: number | null) => {
		cords.push({
			cid,
			path: cid.slice(cid.indexOf(":") + 1),
			parent: null,
			level: 1,
			seq,
			g: group,
			gord: 1,
			att: null,
			twist: null,
			len,
			pos,
			col_okr: "MB",
			col_kfg: "MB",
			cstat: "both_agree",
			v: null,
			v_okr: null,
			v_kfg: null,
			vstat: "agree",
			kind: kind as KhipuRecord["cords"][number]["kind"],
			up: kind === "top" ? 1 : 0,
			psrc: null,
		});
	};
	for (let i = 1; i <= 6; i++) push(`KH9999:p${i}`, "pendant", 10 + i, "G1", i, null);
	push("KH9999:p7", "top", 12, "G2", 7, null);
	for (let i = 8; i <= 13; i++) push(`KH9999:p${i}`, "pendant", 9, "G3", i, null);
	push("KH9999:p14", "top", 11, "G4", 14, null);
	for (let i = 0; i < 17; i++) {
		const parent = `KH9999:p${(i % 4) + 1}`;
		cords.push({
			cid: `KH9999:s${i}`,
			path: `p${(i % 4) + 1}.${i + 1}`,
			parent,
			level: 2,
			seq: 30 + i,
			g: "G1",
			gord: i,
			att: null,
			twist: null,
			len: 3 + i * 0.2,
			pos: 1.5,
			col_okr: "MB",
			col_kfg: "MB",
			cstat: "both_agree",
			v: null,
			v_okr: null,
			v_kfg: null,
			vstat: "agree",
			kind: "subsidiary",
			up: 0,
			psrc: null,
		});
	}
	return {
		v: 2,
		id: "KH9999",
		meta: {
			other_names: [],
			investigator_num: "AS999",
			cataloger_prefix: "AS",
			museum: "Fixture Museum",
			provenance: "Berlin",
			primary_source: "fixture",
			urton_archive_num: null,
			n_cords: cords.length,
			n_pendants: 14,
			n_top: 2,
			n_subsidiaries: 17,
			n_knots: 0,
			n_groups: 4,
			pos_recorded: true,
		},
		primary: { color: "MB", length_cm: 73 },
		groups: [
			["G1", 1, 6, 23.5, 25.0, null],
			["G2", 2, 1, 25.0, 25.0, 0.0],
			["G3", 3, 6, 31.5, 33.0, 6.5],
			["G4", 4, 1, 33.0, 33.0, 0.0],
		],
		cords,
		knots: [],
		flags: [],
		disc: [],
		links: [],
	};
}

async function main(): Promise<void> {
	console.log("atlas layout checks");

	const kh0002 = readKhipu("KH0002") ?? syntheticKhipu();
	const synthetic = readKhipu("KH0002") == null;

	await test("KH0002 opens as a schematic blueprint and still measures 73 cm", () => {
		assert.equal(defaultMode(kh0002), "schematic");
		const blueprint = layoutKhipu(kh0002, {}, defaultMode(kh0002));
		assert.equal(blueprint.mode, "schematic");
		assert.equal(blueprint.unit, "slot");
		const physical = layoutKhipu(kh0002, {}, "physical");
		assert.equal(physical.primary.lengthCm, 73);
		assert.equal(physical.mode, "physical");
		assert.equal(physical.unit, "cm");
	});

	await test("top cords climb above the primary cord", () => {
		const model = layoutKhipu(kh0002, {}, "physical");
		const tops = model.cords.filter((geom) => geom.dir === -1);
		assert.ok(tops.length >= 2, `expected at least two top cords, saw ${tops.length}`);
		for (const geom of tops) {
			for (const point of geom.pts) assert.ok(point[1] <= EPSILON, `${geom.cid} point ${point[1]} is below the primary`);
		}
		const p7 = model.byCid.get(`${kh0002.id}:p7`);
		const p14 = model.byCid.get(`${kh0002.id}:p14`);
		assert.ok(p7 != null && p14 != null, "p7 and p14 must exist");
		assert.equal(p7?.dir, -1);
		assert.equal(p14?.dir, -1);
	});

	await test("pendant subtrees stay below the primary cord", () => {
		const model = layoutKhipu(kh0002, {}, "physical");
		const pendants = model.cords.filter((geom) => geom.dir === 1);
		assert.ok(pendants.length > 0);
		for (const geom of pendants) {
			for (const point of geom.pts) assert.ok(point[1] >= -EPSILON, `${geom.cid} point ${point[1]} is above the primary`);
		}
	});

	await test("every subsidiary hangs from a parent with a vertical tail", () => {
		const model = layoutKhipu(kh0002, {}, "physical");
		assert.ok(model.subsidiaries.length > 0, "expected subsidiaries");
		for (const geom of model.subsidiaries) {
			assert.ok(geom.parent != null, `${geom.cid} has no parent`);
			assert.ok(model.byCid.has(geom.parent as string), `${geom.cid} parent is unresolved`);
		}
		const tails = verticalTails(model);
		assert.equal(tails, model.subsidiaries.length);
	});

	await test("group 1 spreads p1..p6 across 23.5..25.0 cm", () => {
		const model = layoutKhipu(kh0002, {}, "physical");
		const xs = [1, 2, 3, 4, 5, 6].map((index) => {
			const geom = model.byCid.get(`${kh0002.id}:p${index}`);
			assert.ok(geom != null, `p${index} missing`);
			return geom.x;
		});
		assert.ok(Math.abs(xs[0] - 23.5) < 0.001, `p1 at ${xs[0]}`);
		assert.ok(Math.abs(xs[5] - 25.0) < 0.001, `p6 at ${xs[5]}`);
		for (let i = 1; i < xs.length; i++) {
			assert.ok(xs[i] > xs[i - 1], "p1..p6 must be strictly ordered");
			assert.ok(Math.abs(xs[i] - xs[i - 1] - 0.3) < 0.001, `step ${xs[i] - xs[i - 1]}`);
		}
	});

	await test("schematic layout keeps every cord ordered and finite", () => {
		const model = layoutKhipu(kh0002, {}, "schematic");
		assert.equal(model.mode, "schematic");
		assert.equal(defaultMode(kh0002), "schematic");
		for (const geom of model.cords) {
			for (const point of geom.pts) {
				assert.ok(Number.isFinite(point[0]) && Number.isFinite(point[1]), `${geom.cid} has a bad point`);
			}
		}
		assert.equal(verticalTails(model), model.subsidiaries.length);
		const end = pointAt(model.cords[0], 1);
		assert.ok(Number.isFinite(end[0]) && Number.isFinite(end[1]));
	});

	await test("polyline slicing splits bands at equal arc length", () => {
		const straight = slicePolyline(
			[
				[0, 0],
				[0, 10],
			],
			0.5,
			1,
		);
		assert.equal(straight.length, 2);
		assert.ok(Math.abs(straight[0][1] - 5) < 1e-9);
		assert.ok(Math.abs(straight[1][1] - 10) < 1e-9);
		const elbow = slicePolyline(
			[
				[0, 0],
				[2, 0],
				[2, 10],
			],
			0,
			0.5,
		);
		assert.ok(elbow.length >= 3);
		assert.ok(Math.abs(elbow[elbow.length - 1][1] - 4) < 1e-9);
	});

	await test("a khipu without a primary length falls back to the schematic layout", () => {
		const record = {
			primary: { color: null, length_cm: null },
			cords: [
				{ cid: "KH9998:p1", kind: "pendant", len: 10, seq: 1, g: null, gord: 1, pos: 3 },
			],
			groups: [],
		};
		assert.equal(defaultMode(record), "schematic");
		const model = layoutKhipu(record, {}, "schematic");
		assert.equal(model.unit, "slot");
	});

	await test("an empty khipu renders an empty model", () => {
		const model = layoutKhipu({ cords: [] }, {}, "physical");
		assert.equal(model.empty, true);
		assert.equal(model.cords.length, 0);
		assert.equal(model.knots.length, 0);
		assert.ok(model.primary.x1 > 0);
	});

	await test("cord rows read as objects and as columnar tuples", () => {
		const rows = cordRows(kh0002);
		assert.ok(rows.length > 0);
		assert.ok(rows.every((row) => typeof row.cid === "string" && row.cid.includes(":")));
		const tupleModel = layoutKhipu(
			{
				primary: { color: "MB", length_cm: 73 },
				groups: [["G1", 1, 2, 10, 12, null]],
				cords: [
					["KH9999:p1", "p1", null, 1, 1, "G1", 1, null, null, 10, null, "MB", "MB", "both_agree", 1, 1, 1, "agree", "pendant", 0, null],
					["KH9999:t1", "t1", null, 1, 2, "G1", 1, null, null, 12, 12, "MB", "MB", "both_agree", 1, 1, 1, "agree", "top", 1, null],
				],
				knots: [["KH9999:p1", "S", 1, 4, 1]],
			},
			{},
			"physical",
		);
		assert.equal(tupleModel.cords[0].x, 10);
		assert.equal(tupleModel.cords[1].dir, -1);
		assert.equal(tupleModel.knots.length, 1);
	});

	const kh0128 = readKhipu("KH0128");
	await test("KH0128 lays out in both modes", () => {
		if (kh0128 == null) {
			console.log("       (KH0128 not exported yet, skipping)");
			return;
		}
		for (const mode of ["physical", "schematic"] as const) {
			const model = layoutKhipu(kh0128, {}, mode);
			assert.ok(model.cords.length > 0, "no cords");
			for (const geom of model.cords) {
				for (const point of geom.pts) {
					assert.ok(Number.isFinite(point[0]) && Number.isFinite(point[1]));
				}
				if (geom.dir === -1) {
					for (const point of geom.pts) assert.ok(point[1] <= EPSILON);
				} else {
					for (const point of geom.pts) assert.ok(point[1] >= -EPSILON);
				}
			}
			for (const geom of model.subsidiaries) {
				const tail = geom.pts[geom.pts.length - 1];
				const before = geom.pts[geom.pts.length - 2];
				assert.ok(Math.abs(tail[0] - before[0]) < EPSILON, `${geom.cid} tail not vertical`);
			}
		}
	});

	await test("thumbnails decode bins and lengths", () => {
		const rows = parseThumbsJson(readJson("thumbs.json"));
		assert.ok(rows.length > 0);
		const row = rows.find((entry) => entry.id === "KH0002");
		assert.ok(row != null, "KH0002 thumbnail missing");
		const thumb = decodeThumb(row);
		assert.ok(thumb != null, "thumbnail did not decode");
		if (thumb == null) return;
		assert.ok(thumb.bins.length > 0);
		const pendant = thumb.bins[0];
		assert.ok(pendant.length > 0 && pendant.length <= 1);
		const expected = layoutKhipu(kh0002, {}, "physical").byCid.get(`${kh0002.id}:p1`);
		if (expected != null && expected.lengthCm != null && thumb.maxlen != null) {
			const estimate = pendant.length * thumb.maxlen;
			assert.ok(Math.abs(estimate - expected.lengthCm) < 1.2, `${estimate} vs ${expected.lengthCm}`);
		}
		assert.ok(thumb.bins.some((bin) => bin.top), "no upward bin decoded");
	});

	await test("thumbnail flags decode palIdx, subCount and valued", () => {
		const rows = parseThumbsJson(readJson("thumbs.json"));
		const row = rows.find((entry) => entry.id === "KH0002");
		assert.ok(row != null, "KH0002 thumbnail missing");
		const thumb = decodeThumb(row as (typeof rows)[number]);
		assert.ok(thumb != null);
		if (thumb == null || row == null) return;
		assert.deepEqual(thumb.pal, row.pal);
		const first = thumb.bins[0];
		assert.equal(first.palIdx, 0);
		assert.equal(first.valued, true);
		assert.ok(first.subCount >= 0 && first.subCount <= 3, `subCount ${first.subCount}`);
		const tops = thumb.bins.filter((bin) => bin.top);
		assert.ok(tops.length >= 2, "no top bins");
		assert.ok(
			tops.every((bin) => bin.palIdx === 1),
			"top cords must use their own palette entry",
		);
		assert.ok(tops.every((bin) => bin.disc), "top cords carry the discrepancy flag");

		const plain = decodeThumb({
			id: "T",
			maxlen: 10,
			plen: 10,
			pal: ["MB"],
			b: encodeBase64Url([32, 0x00]),
		});
		assert.ok(plain != null);
		assert.equal(plain?.bins[0].valued, false);
		assert.equal(plain?.bins[0].subCount, 0);
		assert.equal(plain?.bins[0].disc, false);
		assert.equal(plain?.bins[0].link, false);

		const flagged = decodeThumb({
			id: "T",
			maxlen: 10,
			plen: 10,
			pal: ["MB"],
			b: encodeBase64Url([0x3f | 0x40, 0x07 | 0x18 | 0x20 | 0x40 | 0x80]),
		});
		assert.ok(flagged != null);
		const bin = flagged?.bins[0];
		assert.ok(bin != null);
		if (bin == null || flagged == null) return;
		assert.equal(bin.top, true);
		assert.equal(bin.palIdx, 7);
		assert.equal(bin.subCount, 3);
		assert.equal(bin.disc, true);
		assert.equal(bin.link, true);
		assert.equal(bin.valued, true);
		assert.equal(binColor(bin, flagged, {}), "#8c8275");
	});

	await test("malformed thumbnails return null without throwing", () => {
		const base = { id: "KH0000", maxlen: 10, plen: 10, pal: [], b: "" };
		assert.equal(decodeThumb({ ...base, b: "!!!" }), null);
		assert.equal(decodeThumb({ ...base, b: "abcde" }), null);
		assert.equal(decodeThumb({ ...base, b: "KE" }), null);
		assert.equal(decodeThumb({ ...base, b: 5 as unknown as string }), null);
		assert.equal(decodeThumb(null as unknown as typeof base), null);
	});

	const entries = normalizeEntries(parseIndexJson(readJson("index.json")));
	await test("fuzzy search ranks ids, investigator numbers and museums", () => {
		assert.ok(entries.length > 0);
		const ranked = queryEntries(entries, { query: "KH0128", view: "grid", sort: "id", page: 1, filters: defaultFilters() });
		assert.equal(ranked[0]?.id, "KH0128");
		const byInv = queryEntries(entries, { query: "AS114", view: "grid", sort: "id", page: 1, filters: defaultFilters() });
		assert.ok(byInv.length > 0, "AS114 matched nothing");
		assert.ok(
			byInv.slice(0, 3).some((entry) => entry.names.some((name) => name.toUpperCase().includes("AS114"))),
			`AS114 ranked ${byInv.slice(0, 3).map((entry) => entry.id).join(", ")}`,
		);
		const byMuseum = queryEntries(entries, { query: "Berlin", view: "grid", sort: "id", page: 1, filters: defaultFilters() });
		assert.ok(byMuseum.length > 0, "Berlin matched nothing");
		assert.ok(scoreEntry(byMuseum[0], "Berlin") > 0);
	});

	await test("facet counts respect the other filters", () => {
		const facets = facetCounts(entries, defaultFilters(), "");
		assert.ok(facets.prov.length > 1);
		assert.equal(facets.src.length, 4);
		assert.equal(facets.utype.length, 9);
		const filtered = facetCounts(entries, { ...defaultFilters(), prov: facets.prov[0].value }, "");
		assert.ok(filtered.prov.length <= facets.prov.length);
		const slice = pageSlice(entries, 2, 48);
		assert.equal(slice.length, 48);
	});

	await test("URL sync sanitizes bad values", () => {
		const url = new URL("https://example.test/atlas?page=-3&view=evil&sort=nope&q=berlin&src=zzz");
		const state = readUrl(url);
		assert.equal(state.page, 1);
		assert.equal(state.view, "table");
		assert.equal(state.sort, "id");
		assert.equal(state.query, "berlin");
		assert.equal(state.filters.src, "");
		const written = writeUrl(new URL("https://example.test/atlas"), {
			query: "kh0128",
			view: "table",
			sort: "disc",
			page: 3,
			filters: { ...defaultFilters(), prov: "Berlin", photo: true },
		});
		const again = readUrl(written);
		assert.equal(again.query, "kh0128");
		assert.equal(again.view, "table");
		assert.equal(again.sort, "disc");
		assert.equal(again.page, 3);
		assert.equal(again.filters.prov, "Berlin");
		assert.equal(again.filters.photo, true);
	});

	await test("allowStep refuses confirmation and press steps", () => {
		const base = { ref: "c1", component: "khipu-diagram", args: [] };
		assert.equal(allowStep({ ...base, action: "press", confirm: "Delete?" }), false);
		assert.equal(allowStep({ ...base, action: "press" }), false);
		assert.equal(allowStep({ ...base, action: "setMode", confirm: "Change layout?" }), false);
		assert.equal(allowStep({ ...base, action: "setMode" }), true);
		assert.equal(allowStep({ ...base, action: "setOverlays" }), true);
		assert.equal(allowStep({ ...base, action: "deleteEverything" }), false);
		assert.equal(allowStep({ ...base, action: "" }), false);
	});

	await test("domain tools validate ids, unknown keys and limits", async () => {
		await assert.rejects(() => crafterAtlasKhipu.run({ id: 5 }));
		await assert.rejects(() => crafterAtlasKhipu.run({ id: "KH0002", x: 1 }));
		assert.throws(() => requireKhipuId("nope"));
		assert.equal(requireKhipuId("KH0002"), "KH0002");
		assert.equal(clampLimit(1e6), 50);
		assert.equal(clampLimit(0), 1);
		assert.equal(clampLimit(undefined), 20);
		assert.throws(() => clampLimit("many"));
		assert.equal(DOMAIN_TOOLS.length, 5);
		assert.deepEqual(
			DOMAIN_TOOLS.map((tool) => tool.annotations.readOnlyHint),
			[true, true, true, true, true],
		);
	});

	await test("khipu tool accepts a valid id and then reaches the data layer", async () => {
		if (typeof window !== "undefined") return;
		await assert.rejects(() => crafterAtlasKhipu.run({ id: "KH0002" }));
		const schema = crafterAtlasKhipu.inputSchema as { additionalProperties?: boolean };
		assert.equal(schema.additionalProperties, false);
		assert.equal(crafterAtlasKhipu.annotations.readOnlyHint, true);
	});

	console.log(`\n${passed} passed, ${failures.length} failed${synthetic ? " (KH0002 fixture: not exported yet)" : ""}`);
	if (failures.length > 0) {
		for (const failure of failures) console.error(`- ${failure}`);
		process.exit(1);
	}
}

await main();
