import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { INDEX_COLS, isHttpsUrl } from "../src/lib/atlas/data";
import { parseColorTokens } from "../src/lib/atlas/palette";

function cliValue(name: string, fallback: string): string {
	const index = process.argv.indexOf(name);
	if (index >= 0) return process.argv[index + 1] ?? fallback;
	const prefix = `${name}=`;
	const match = process.argv.find((arg) => arg.startsWith(prefix));
	return match ? match.slice(prefix.length) : fallback;
}

const root = resolve(cliValue("--dir", resolve("public", "atlas", "data")));
const errors: string[] = [];
const HEX = /^#[0-9a-f]{6}$/i;
const CORD_COLS = [
	"cid",
	"path",
	"parent",
	"level",
	"seq",
	"g",
	"gord",
	"att",
	"twist",
	"len",
	"pos",
	"col_okr",
	"col_kfg",
	"cstat",
	"v",
	"v_okr",
	"v_kfg",
	"vstat",
];
const KNOT_COLS = ["cid", "type", "turns", "pos_cm", "src"];
const LINK_KINDS = ["k10a", "k10b", "literature", "alias"];
const DISC_KINDS = [
	"differ",
	"register_shift",
	"missing",
	"digit",
	"kfg_changelog",
	"other",
];
const SEVERITIES = ["info", "warn", "error"];

function fail(file: string, path: string, message: string) {
	errors.push(`${file}${path ? ` ${path}` : ""}: ${message}`);
}

function readJson(file: string): unknown {
	const path = join(root, file);
	if (!existsSync(path)) {
		fail(file, "", "file is missing");
		return null;
	}
	try {
		return JSON.parse(readFileSync(path, "utf8")) as unknown;
	} catch (error) {
		fail(file, "", `invalid JSON (${(error as Error).message})`);
		return null;
	}
}

const isObject = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);
const isString = (value: unknown): value is string => typeof value === "string" && value.length > 0;
const isOptionalString = (value: unknown): value is string | null | undefined =>
	value == null || typeof value === "string";
const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const isInteger = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value);
const isPositive = (value: unknown): value is number => isNumber(value) && value > 0;

function optionalNumber(value: unknown, file: string, path: string, options: { min?: number } = {}) {
	if (value == null) return;
	if (!isNumber(value)) {
		fail(file, path, "must be a number or null");
		return;
	}
	if (options.min != null && value < options.min) fail(file, path, `must be >= ${options.min}`);
}

const metaRaw = readJson("meta.json");
if (!isObject(metaRaw)) {
	fail("meta.json", "", "must be a JSON object");
}
const meta = isObject(metaRaw) ? metaRaw : {};
const flags: string[] = Array.isArray(meta.flags) ? meta.flags.filter(isString) : [];

if (isObject(metaRaw)) {
	if (meta.v !== 1) fail("meta.json", "v", "must be 1");
	if (!isString(meta.build)) fail("meta.json", "build", "must be a non-empty string");
	if (meta.tier !== "open" && meta.tier !== "full") fail("meta.json", "tier", 'must be "open" or "full"');
	if (typeof meta.fixture !== "boolean") fail("meta.json", "fixture", "must be a boolean");
	if (!Array.isArray(meta.flags) || meta.flags.length === 0) fail("meta.json", "flags", "must be a non-empty array");
	else {
		meta.flags.forEach((flag, index) => {
			if (!isString(flag)) fail("meta.json", `flags[${index}]`, "must be a non-empty string");
		});
		if (new Set(meta.flags).size !== meta.flags.length) fail("meta.json", "flags", "must be unique");
		if (meta.flags.length > 30) fail("meta.json", "flags", "must fit a 32-bit mask (max 30 entries)");
	}
	if (!Array.isArray(meta.utypes) || meta.utypes.length < 9) fail("meta.json", "utypes", "must list at least 9 typing bits");
	else if (meta.utypes.length > 31) fail("meta.json", "utypes", "must fit a 32-bit mask (max 31 entries)");
	if (!isObject(meta.palette)) fail("meta.json", "palette", "must be an object");
	else {
		const entries = Object.entries(meta.palette);
		if (entries.length === 0) fail("meta.json", "palette", "must not be empty");
		for (const [code, hex] of entries) {
			if (!code) fail("meta.json", "palette", "color codes must be non-empty");
			if (typeof hex !== "string" || !HEX.test(hex)) fail("meta.json", `palette.${code}`, "must be a #rrggbb hex color");
		}
	}
	if (!Array.isArray(meta.sources) || meta.sources.length === 0) fail("meta.json", "sources", "must be a non-empty array");
	else {
		const names = new Set<string>();
		meta.sources.forEach((source, index) => {
			if (!isObject(source)) {
				fail("meta.json", `sources[${index}]`, "must be an object");
				return;
			}
			for (const key of ["name", "version", "license"] as const) {
				if (!isString(source[key])) fail("meta.json", `sources[${index}].${key}`, "must be a non-empty string");
			}
			if (source.doi != null) {
				if (!isString(source.doi)) fail("meta.json", `sources[${index}].doi`, "must be a string");
				else if (!source.doi.startsWith("10.")) fail("meta.json", `sources[${index}].doi`, "must look like a DOI (10.…)");
			}
			if (isString(source.name)) {
				if (names.has(source.name)) fail("meta.json", `sources[${index}].name`, "duplicate source name");
				names.add(source.name);
			}
		});
	}
}

const flagSet = new Set(flags);

function checkColor(file: string, path: string, code: unknown) {
	if (code == null) return;
	if (!isString(code)) {
		fail(file, path, "must be a color expression or null");
		return;
	}
	if (parseColorTokens(code).length === 0) {
		fail(file, path, "must contain at least one color code or be null");
	}
}

function checkHttps(file: string, path: string, value: unknown) {
	if (!isHttpsUrl(value)) fail(file, path, "must be an absolute https:// URL");
}

const indexRaw = readJson("index.json");
const index = isObject(indexRaw) ? indexRaw : {};
const indexIds: string[] = [];
const indexRows: unknown[][] = Array.isArray(index.rows) ? (index.rows as unknown[][]) : [];
if (isObject(indexRaw)) {
	if (index.v !== 1) fail("index.json", "v", "must be 1");
	if (index.build !== meta.build) fail("index.json", "build", "must match meta.build");
	if (index.tier !== meta.tier) fail("index.json", "tier", "must match meta.tier");
	if (!Array.isArray(index.cols) || index.cols.join(",") !== INDEX_COLS.join(",")) {
		fail("index.json", "cols", `must be exactly ${INDEX_COLS.join(",")}`);
	}
	if (!Array.isArray(index.rows)) fail("index.json", "rows", "must be an array");
	indexRows.forEach((row, rowIndex) => {
		const path = `rows[${rowIndex}]`;
		if (!Array.isArray(row)) {
			fail("index.json", path, "must be an array");
			return;
		}
		if (row.length !== INDEX_COLS.length) {
			fail("index.json", path, `must have ${INDEX_COLS.length} values, found ${row.length}`);
			return;
		}
		const [id, prov, museum, prefix, archive, utype, n, nv, flagBits, disc, photo, links, src] = row;
		if (!isString(id) || !/^[A-Z0-9-]+$/.test(id)) fail("index.json", `${path}.id`, "must be an uppercase id");
		else {
			if (indexIds.includes(id)) fail("index.json", `${path}.id`, `duplicate id ${id}`);
			indexIds.push(id);
		}
		for (const [key, value] of [
			["prov", prov],
			["museum", museum],
			["prefix", prefix],
		] as const) {
			if (!isOptionalString(value)) fail("index.json", `${path}.${key}`, "must be a string or null");
		}
		if (!(archive == null || (isInteger(archive) && archive >= 0))) fail("index.json", `${path}.archive`, "must be a positive integer or null");
		if (!(utype == null || (isInteger(utype) && utype >= 0 && utype < 512))) fail("index.json", `${path}.utype`, "must be a 9-bit mask or null");
		for (const [key, value] of [
			["n", n],
			["nv", nv],
			["disc", disc],
			["links", links],
		] as const) {
			if (!isInteger(value) || (value as number) < 0) fail("index.json", `${path}.${key}`, "must be a non-negative integer");
		}
		if (isInteger(nv) && isInteger(n) && nv > n) fail("index.json", `${path}.nv`, "must not exceed n");
		if (!isInteger(flagBits) || flagBits < 0 || flagBits >= 2 ** Math.max(1, flags.length)) {
			fail("index.json", `${path}.flags`, "must be a valid flag bitmask");
		}
		if (photo !== 0 && photo !== 1) fail("index.json", `${path}.photo`, "must be 0 or 1");
		if (!isInteger(src) || src < 0 || src > 15) fail("index.json", `${path}.src`, "must be a 4-bit source mask");
	});
}

const linksRaw = readJson("links.json");
const linkEntries = Array.isArray(linksRaw) ? linksRaw : [];
const linkIds = new Set<string>();
if (!Array.isArray(linksRaw)) fail("links.json", "", "must be an array");
else {
	linkEntries.forEach((entry, index) => {
		const path = `[${index}]`;
		if (!isObject(entry)) {
			fail("links.json", path, "must be an object");
			return;
		}
		const id = entry.id;
		if (!isString(id)) fail("links.json", `${path}.id`, "must be a non-empty string");
		else {
			if (linkIds.has(id)) fail("links.json", `${path}.id`, `duplicate link ${id}`);
			linkIds.add(id);
		}
		if (!isString(entry.a) || !indexIds.includes(entry.a)) fail("links.json", `${path}.a`, "must reference a khipu in index.json");
		if (!isString(entry.b) || !indexIds.includes(entry.b)) fail("links.json", `${path}.b`, "must reference a khipu in index.json");
		if (entry.a === entry.b) fail("links.json", path, "a and b must differ");
		if (!LINK_KINDS.includes(String(entry.kind))) fail("links.json", `${path}.kind`, `must be one of ${LINK_KINDS.join(", ")}`);
		if (entry.orient !== "forward" && entry.orient !== "reverse" && entry.orient !== "undirected") {
			fail("links.json", `${path}.orient`, 'must be "forward", "reverse" or "undirected"');
		}
		if (!(entry.score == null || isNumber(entry.score))) fail("links.json", `${path}.score`, "must be a finite number or null");
		for (const key of ["p", "q", "p_fwer"] as const) {
			if (!(entry[key] == null || (isNumber(entry[key]) && entry[key] >= 0 && entry[key] <= 1))) {
				fail("links.json", `${path}.${key}`, "must be a probability between 0 and 1 or null");
			}
		}
		if (!isString(entry.cls)) fail("links.json", `${path}.cls`, "must be a non-empty string");
		if (!Array.isArray(entry.pairs)) fail("links.json", `${path}.pairs`, "must be an array");
		else {
			const seen = new Set<string>();
			entry.pairs.forEach((pair, pairIndex) => {
				if (!Array.isArray(pair) || pair.length < 3) {
					fail("links.json", `${path}.pairs[${pairIndex}]`, "must be [cidA, cidB, type]");
					return;
				}
				if (!isString(pair[0]) || !isString(pair[1]) || !isString(pair[2])) {
					fail("links.json", `${path}.pairs[${pairIndex}]`, "all pair values must be strings");
				}
				const key = `${pair[0]}:${pair[1]}`;
				if (seen.has(key)) fail("links.json", `${path}.pairs[${pairIndex}]`, "duplicate cord pair");
				seen.add(key);
			});
		}
		if (entry.citation != null && !isString(entry.citation)) fail("links.json", `${path}.citation`, "must be a non-empty string");
		if (entry.evidence != null && !isString(entry.evidence)) fail("links.json", `${path}.evidence`, "must be a non-empty string");
	});
}

const photosRaw = readJson("photos.json");
const photos = isObject(photosRaw) ? photosRaw : {};
if (!isObject(photosRaw)) fail("photos.json", "", "must be an object keyed by khipu id");
else {
	for (const [id, photo] of Object.entries(photos)) {
		if (!indexIds.includes(id)) fail("photos.json", id, "does not match any khipu id in index.json");
		if (!isObject(photo)) {
			fail("photos.json", id, "must be an object");
			continue;
		}
		for (const key of ["accession", "credit", "license"] as const) {
			if (!isString(photo[key])) fail("photos.json", `${id}.${key}`, "must be a non-empty string");
		}
		checkHttps("photos.json", `${id}.image_url`, photo.image_url);
		checkHttps("photos.json", `${id}.source_url`, photo.source_url);
		checkHttps("photos.json", `${id}.license_url`, photo.license_url);
		if (
			!isPositive(photo.width) ||
			!isPositive(photo.height) ||
			!Number.isInteger(photo.width) ||
			!Number.isInteger(photo.height)
		) {
			fail("photos.json", id, "width and height must be positive integers");
		}
	}
}

const kDir = join(root, "k");
const files = existsSync(kDir) ? readdirSync(kDir).filter((file) => file.endsWith(".json")).sort() : [];
const fileIds = new Set(files.map((file) => file.replace(/\.json$/, "")));
for (const id of indexIds) {
	if (!fileIds.has(id)) fail("k", id, "missing khipu file");
}
for (const fileId of fileIds) {
	if (!indexIds.includes(fileId)) fail("k", fileId, "file has no row in index.json");
}

let totalDiscrepancies = 0;
let totalFlags = 0;
let totalKnots = 0;
let totalCords = 0;

for (const id of indexIds) {
	const file = `k/${id}.json`;
	const raw = readJson(file);
	if (!isObject(raw)) {
		fail(file, "", "must be a JSON object");
		continue;
	}
	const khipu = raw;
	if (khipu.id !== id) fail(file, "id", `must equal ${id}`);

	const kmeta = isObject(khipu.meta) ? khipu.meta : {};
	if (!isObject(khipu.meta)) fail(file, "meta", "must be an object");
	for (const key of ["investigator_num", "cataloger_prefix", "museum", "provenance", "primary_source"] as const) {
		if (!isString(kmeta[key])) fail(file, `meta.${key}`, "must be a non-empty string");
	}
	if (!Array.isArray(kmeta.other_names) || !kmeta.other_names.every((name) => typeof name === "string")) {
		fail(file, "meta.other_names", "must be an array of strings");
	}
	if (!(kmeta.urton_archive_num == null || (isInteger(kmeta.urton_archive_num) && kmeta.urton_archive_num >= 0))) {
		fail(file, "meta.urton_archive_num", "must be a non-negative integer or null");
	}

	const primary = isObject(khipu.primary) ? khipu.primary : {};
	checkColor(file, "primary.color", primary.color);
	optionalNumber(primary.length_cm, file, "primary.length_cm", { min: 0 });

	const groups = Array.isArray(khipu.groups) ? khipu.groups : [];
	if (!Array.isArray(khipu.groups)) fail(file, "groups", "must be an array");
	const groupIds = new Set<string>();
	groups.forEach((group, groupIndex) => {
		const path = `groups[${groupIndex}]`;
		if (!Array.isArray(group) || group.length !== 6) {
			fail(file, path, "must be [gid, ord, n, start, end, spacing]");
			return;
		}
		const [gid, ord, n, start, end, spacing] = group;
		if (!isString(gid)) fail(file, `${path}[0]`, "gid must be a non-empty string");
		else {
			if (groupIds.has(gid)) fail(file, `${path}[0]`, `duplicate group ${gid}`);
			groupIds.add(gid);
		}
		if (!isInteger(ord) || ord < 1) fail(file, `${path}[1]`, "ord must be a positive integer");
		if (!isInteger(n) || n < 0) fail(file, `${path}[2]`, "n must be a non-negative integer");
		for (const [index, value] of [
			[3, start, "start"],
			[4, end, "end"],
			[5, spacing, "spacing"],
		] as const) {
			optionalNumber(value, file, `${path}[${index}]`, { min: 0 });
		}
		if (isNumber(start) && isNumber(end) && end < start) fail(file, path, "end must be >= start");
	});

	const cords = isObject(khipu.cords) ? khipu.cords : {};
	const cordRows = Array.isArray(cords.rows) ? cords.rows : [];
	const cordIds = new Set<string>();
	if (!isObject(khipu.cords)) fail(file, "cords", "must be an object");
	if (!Array.isArray(cords.cols) || cords.cols.join(",") !== CORD_COLS.join(",")) {
		fail(file, "cords.cols", "must match the C3 cord column order");
	}
	cordRows.forEach((row, rowIndex) => {
		const path = `cords.rows[${rowIndex}]`;
		if (!Array.isArray(row) || row.length !== CORD_COLS.length) {
			fail(file, path, `must have ${CORD_COLS.length} values`);
			return;
		}
		const [
			cid,
			cordPath,
			parent,
			level,
			seq,
			group,
			,
			att,
			twist,
			len,
			pos,
			colOkr,
			colKfg,
			,
			,
			,
			,
		] = row;
		if (!isString(cid)) fail(file, `${path}.cid`, "must be a non-empty string");
		else {
			if (cordIds.has(cid)) fail(file, `${path}.cid`, `duplicate cord ${cid}`);
			cordIds.add(cid);
		}
		if (!isString(cordPath)) fail(file, `${path}.path`, "must be a non-empty string");
		if (!isOptionalString(parent)) fail(file, `${path}.parent`, "must be a string or null");
		if (!isInteger(level) || level < -6 || level > 12) fail(file, `${path}.level`, "must be an integer between -6 and 12");
		if (!isInteger(seq) || seq < 0) fail(file, `${path}.seq`, "must be a non-negative integer");
		if (!(group == null || (isString(group) && groupIds.has(group)))) fail(file, `${path}.g`, "must reference a group gid or be null");
		if (!(att == null || isString(att))) fail(file, `${path}.att`, "must be a non-empty string or null");
		if (!(twist == null || twist === "S" || twist === "Z")) fail(file, `${path}.twist`, 'must be "S", "Z" or null');
		optionalNumber(len, file, `${path}.len`, { min: 0 });
		optionalNumber(pos, file, `${path}.pos`, { min: 0 });
		checkColor(file, `${path}.col_okr`, colOkr);
		checkColor(file, `${path}.col_kfg`, colKfg);
	});

	cordRows.forEach((row, rowIndex) => {
		if (!Array.isArray(row)) return;
		const parent = row[2];
		if (typeof parent === "string" && parent !== "P" && !cordIds.has(parent)) {
			fail(file, `cords.rows[${rowIndex}].parent`, `unknown parent ${parent}`);
		}
	});

	const knots = isObject(khipu.knots) ? khipu.knots : {};
	const knotRows = Array.isArray(knots.rows) ? knots.rows : [];
	if (!isObject(khipu.knots)) fail(file, "knots", "must be an object");
	if (!Array.isArray(knots.cols) || knots.cols.join(",") !== KNOT_COLS.join(",")) {
		fail(file, "knots.cols", "must match the C3 knot column order");
	}
	knotRows.forEach((row, rowIndex) => {
		const path = `knots.rows[${rowIndex}]`;
		if (!Array.isArray(row) || row.length !== KNOT_COLS.length) {
			fail(file, path, "must have 5 values");
			return;
		}
		const [cid, type, turns, position, src] = row;
		if (!isString(cid) || !cordIds.has(cid)) fail(file, `${path}.cid`, "must reference a cord cid");
		if (type != null && !isString(type)) fail(file, `${path}.type`, "must be a knot type string or null");
		if (!(turns == null || (isInteger(turns) && turns >= 0))) fail(file, `${path}.turns`, "must be a non-negative integer or null");
		optionalNumber(position, file, `${path}.pos_cm`, { min: 0 });
		if (!(isString(src) || (isInteger(src) && src >= 0))) fail(file, `${path}.src`, "must be a source string or non-negative integer mask");
	});

	const kFlags = Array.isArray(khipu.flags) ? khipu.flags : [];
	if (!Array.isArray(khipu.flags)) fail(file, "flags", "must be an array");
	let flagBits = 0;
	kFlags.forEach((row, flagIndex) => {
		const path = `flags[${flagIndex}]`;
		if (!Array.isArray(row) || row.length !== 4) {
			fail(file, path, "must be [entity, flag, severity, detail]");
			return;
		}
		const [entity, flag, severity, detail] = row;
		if (!isString(entity) || (entity !== id && !cordIds.has(entity))) {
			fail(file, `${path}[0]`, "must reference a cord cid or the khipu id");
		}
		if (!isString(flag) || !flagSet.has(flag)) fail(file, `${path}[1]`, "must be listed in meta.flags");
		else flagBits |= 1 << flags.indexOf(flag);
		if (!SEVERITIES.includes(String(severity))) fail(file, `${path}[2]`, "must be info, warn or error");
		if (!isString(detail)) fail(file, `${path}[3]`, "must be a non-empty string");
	});

	const disc = Array.isArray(khipu.disc) ? khipu.disc : [];
	if (!Array.isArray(khipu.disc)) fail(file, "disc", "must be an array");
	disc.forEach((row, discIndex) => {
		const path = `disc[${discIndex}]`;
		if (!Array.isArray(row) || row.length !== 5) {
			fail(file, path, "must be [cid, field, okr, kfg, kind]");
			return;
		}
		const [cid, field, okr, kfg, kind] = row;
		if (!isString(cid) || !cordIds.has(cid)) fail(file, `${path}[0]`, "must reference a cord cid");
		if (!isString(field)) fail(file, `${path}[1]`, "must be a non-empty field name");
		for (const [index, value] of [
			[2, okr],
			[3, kfg],
		] as const) {
			if (!(value == null || typeof value === "string" || isNumber(value))) {
				fail(file, `${path}[${index}]`, "must be a string, number or null");
			}
		}
		if (!DISC_KINDS.includes(String(kind))) fail(file, `${path}[4]`, `must be one of ${DISC_KINDS.join(", ")}`);
	});

	const k8 = khipu.k8;
	if (k8 != null) {
		if (!isObject(k8)) fail(file, "k8", "must be an object or null");
		else {
			if (!isNumber(k8.rho) || k8.rho < -1 || k8.rho > 1) fail(file, "k8.rho", "must be between -1 and 1");
			if (!isNumber(k8.p_khipu) || k8.p_khipu < 0 || k8.p_khipu > 1) fail(file, "k8.p_khipu", "must be between 0 and 1");
			if (!Array.isArray(k8.boundaries)) fail(file, "k8.boundaries", "must be an array");
			else {
				k8.boundaries.forEach((boundary, boundaryIndex) => {
					const path = `k8.boundaries[${boundaryIndex}]`;
					if (!Array.isArray(boundary) || boundary.length !== 4) {
						fail(file, path, "must be [gid, gap_cm, R, topq]");
						return;
					}
					const [gid, gap, r, topq] = boundary;
					if (!isString(gid) || !groupIds.has(gid)) fail(file, `${path}[0]`, "must reference a group gid");
					if (!isNumber(gap) || gap < 0) fail(file, `${path}[1]`, "gap_cm must be a non-negative number");
					if (!isNumber(r) || r < 0) fail(file, `${path}[2]`, "R must be a non-negative number");
					if (topq !== 0 && topq !== 1) fail(file, `${path}[3]`, "topq must be 0 or 1");
				});
			}
		}
	}

	if (!Array.isArray(khipu.links) || !khipu.links.every((link) => typeof link === "string")) {
		fail(file, "links", "must be an array of link ids");
	} else {
		for (const linkId of khipu.links) {
			if (!linkIds.has(linkId)) fail(file, "links", `unknown link ${linkId}`);
		}
	}

	const counts = [
		["n_cords", cordRows.length],
		["n_pendants", cordRows.filter((row) => Array.isArray(row) && row[3] === 1).length],
		["n_subsidiaries", cordRows.filter((row) => Array.isArray(row) && isInteger(row[3]) && (row[3] as number) >= 2).length],
		["n_knots", knotRows.length],
		["n_groups", groups.length],
	] as const;
	for (const [key, expected] of counts) {
		if (kmeta[key] !== expected) fail(file, `meta.${key}`, `must equal ${expected}, found ${String(kmeta[key])}`);
	}

	const indexRow = indexRows.find((row) => Array.isArray(row) && row[0] === id);
	if (indexRow) {
		const [, , , , , , n, nv, indexFlags, indexDisc, indexPhoto, indexLinks, src] = indexRow;
		if (n !== cordRows.length) fail("index.json", `${id}.n`, `must equal cord row count ${cordRows.length}`);
		if (nv !== cordRows.filter((row) => Array.isArray(row) && (row[14] != null || row[15] != null || row[16] != null)).length) {
			fail("index.json", `${id}.nv`, "must equal the number of valued cords");
		}
		if (indexFlags !== flagBits) fail("index.json", `${id}.flags`, "bitmask must match the flags recorded in the khipu file");
		if (indexDisc !== disc.length) fail("index.json", `${id}.disc`, `must equal ${disc.length}`);
		if (indexPhoto !== (id in photos ? 1 : 0)) fail("index.json", `${id}.photo`, "must match photos.json");
		if (indexLinks !== (Array.isArray(khipu.links) ? khipu.links.length : 0)) fail("index.json", `${id}.links`, "must equal the khipu links array length");
		if (!isInteger(src) || src < 0 || src > 15) fail("index.json", `${id}.src`, "must be a 4-bit source mask");
	}

	totalDiscrepancies += disc.length;
	totalFlags += kFlags.length;
	totalKnots += knotRows.length;
	totalCords += cordRows.length;
}

for (const entry of linkEntries) {
	if (!isObject(entry) || !Array.isArray(entry.pairs)) continue;
	const a = isString(entry.a) ? entry.a : "";
	const b = isString(entry.b) ? entry.b : "";
	if (!a || !b) continue;
	const cordIdsA = new Set<string>();
	const cordIdsB = new Set<string>();
	const linksOfA: string[] = [];
	const linksOfB: string[] = [];
	for (const id of indexIds) {
		if (id !== a && id !== b) continue;
		const raw = readJson(`k/${id}.json`);
		const rows = isObject(raw) && isObject(raw.cords) && Array.isArray(raw.cords.rows) ? raw.cords.rows : [];
		const owned = isObject(raw) && Array.isArray(raw.links) ? raw.links.filter(isString) : [];
		if (id === a) linksOfA.push(...owned);
		else linksOfB.push(...owned);
		for (const row of rows) if (Array.isArray(row) && isString(row[0])) (id === a ? cordIdsA : cordIdsB).add(row[0]);
	}
	if (isString(entry.id)) {
		if (linksOfA.length > 0 && !linksOfA.includes(entry.id)) fail(`k/${a}.json`, "links", `does not list ${entry.id}`);
		if (linksOfB.length > 0 && !linksOfB.includes(entry.id)) fail(`k/${b}.json`, "links", `does not list ${entry.id}`);
	}
	entry.pairs.forEach((pair, pairIndex) => {
		if (!Array.isArray(pair)) return;
		if (typeof pair[0] === "string" && cordIdsA.size > 0 && !cordIdsA.has(pair[0])) {
			fail("links.json", `${entry.id}.pairs[${pairIndex}][0]`, `cord ${pair[0]} is not in ${a}`);
		}
		if (typeof pair[1] === "string" && cordIdsB.size > 0 && !cordIdsB.has(pair[1])) {
			fail("links.json", `${entry.id}.pairs[${pairIndex}][1]`, `cord ${pair[1]} is not in ${b}`);
		}
	});
}

for (const [id, photo] of Object.entries(photos)) {
	if (!isObject(photo)) continue;
	const indexRow = indexRows.find((row) => Array.isArray(row) && row[0] === id);
	if (indexRow && indexRow[10] !== 1) fail("index.json", `${id}.photo`, "photos.json has an entry but the index photo flag is 0");
}

if (errors.length > 0) {
	console.error(`Atlas data validation failed with ${errors.length} error(s):`);
	for (const error of errors) console.error(`  - ${error}`);
	process.exit(1);
}

console.log(
	`Atlas data valid: ${indexIds.length} khipus, ${totalCords} cords, ${totalKnots} knots, ${totalDiscrepancies} discrepancies, ${totalFlags} flags, ${linkIds.size} links, ${Object.keys(photos).length} photos (${String(meta.build)}).`,
);
