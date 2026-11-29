import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { gzipSync } from "node:zlib";
import { CORD_COLS_V2, isHttpsUrl } from "../src/lib/atlas/data";

const INDEX_COLS = [
	"id",
	"prov",
	"museum",
	"prefix",
	"archive",
	"utype",
	"n",
	"nv",
	"flags",
	"disc",
	"photo",
	"links",
	"src",
	"inv",
	"names",
	"plen",
	"np",
	"nt",
	"ns",
	"nk",
	"ng",
];
const KNOT_COLS = ["cid", "type", "turns", "pos_cm", "src"];
const THUMB_COLS = ["id", "maxlen", "plen", "pal", "b"];
const AUDIT_DISC_COLS = ["kid", "cid", "field", "okr", "kfg", "kind"];
const AUDIT_FLAG_COLS = ["kid", "entity", "flag", "severity", "detail"];
const CORD_KINDS = ["top", "pendant", "subsidiary", "marker", "other"];
const LINK_KINDS = ["k10a", "k11a", "literature", "alias"];
const LINK_LABELS = [
	"lead",
	"control",
	"candidate",
	"exploratory",
	"literature",
	"alias",
];
const LINK_TESTS = ["K10a.2", "K10a.1", "K11a.1"];
const DENY_PAIRS = [
	["KH0028", "KH0079"],
	["KH0104", "KH0293"],
	["KH0601", "KH0143"],
	["KH0349", "KH0172"],
];
const THUMB_MAX_BYTES = 122_880;
const BASKET_BINS = 48;
const KHIPU_ID = /^KH\d{4}$/;

function cliValue(name: string, fallback: string): string {
	const index = process.argv.indexOf(name);
	if (index >= 0) return process.argv[index + 1] ?? fallback;
	const prefix = `${name}=`;
	const match = process.argv.find((arg) => arg.startsWith(prefix));
	return match ? match.slice(prefix.length) : fallback;
}

const root = resolve(cliValue("--dir", resolve("public", "atlas", "data")));
const errors: string[] = [];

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
const isString = (value: unknown): value is string =>
	typeof value === "string" && value.length > 0;
const isOptionalString = (value: unknown): value is string | null =>
	value == null || typeof value === "string";
const isNumber = (value: unknown): value is number =>
	typeof value === "number" && Number.isFinite(value);
const isInteger = (value: unknown): value is number =>
	typeof value === "number" && Number.isInteger(value);
const isRow = (value: unknown): value is unknown[] => Array.isArray(value);
const sameList = (actual: unknown, expected: string[]): boolean =>
	Array.isArray(actual) &&
	actual.length === expected.length &&
	actual.every((item, index) => item === expected[index]);
const hasOwn = (value: unknown, key: string): boolean =>
	typeof value === "object" && value !== null && key in value;
const posKey = (a: string, b: string): string => [a, b].sort().join("|");

function gzipSize(file: string): number {
	return gzipSync(readFileSync(join(root, file)), { level: 6 }).length;
}

function base64Length(text: unknown): number {
	if (typeof text !== "string") return -1;
	if (!/^[A-Za-z0-9_-]*$/.test(text)) return -1;
	if (text.length % 4 === 1) return -1;
	return Math.floor((text.length * 3) / 4);
}

function codeOf(expression: unknown): string {
	if (typeof expression !== "string") return "";
	const cleaned = expression.replace(/\([^)]*\)/g, " ");
	const token = cleaned.split(/[:/*\-\s]+/).find((part) => part.length > 0);
	return token ?? "";
}

const metaRaw = readJson("meta.json");
const meta = isObject(metaRaw) ? metaRaw : {};
const tier = meta.tier === "full" ? "full" : "open";
const palette = isObject(meta.palette) ? meta.palette : {};
const paletteCodes = Object.keys(palette);

if (isObject(metaRaw)) {
	if (meta.v !== 2) fail("meta.json", "v", "must be 2");
	if (!isString(meta.build)) fail("meta.json", "build", "must be a non-empty string");
	if (meta.tier !== "open" && meta.tier !== "full") {
		fail("meta.json", "tier", 'must be "open" or "full"');
	}
	if (typeof meta.fixture !== "boolean") fail("meta.json", "fixture", "must be a boolean");
	if (paletteCodes.length === 0) {
		fail("meta.json", "palette", "must not be empty");
	}
	for (const code of paletteCodes) {
		if (!/^\S+$/.test(code)) fail("meta.json", `palette.${code}`, "code must not contain whitespace");
		if (!/^#[0-9a-f]{6}$/i.test(String(palette[code]))) {
			fail("meta.json", `palette.${code}`, "must be a #rrggbb colour");
		}
	}
	if (!Array.isArray(meta.flags) || meta.flags.length === 0) {
		fail("meta.json", "flags", "must be a non-empty array");
	} else if (!meta.flags.every(isString)) {
		fail("meta.json", "flags", "must contain non-empty strings only");
	} else if (new Set(meta.flags).size !== meta.flags.length) {
		fail("meta.json", "flags", "must be unique");
	}
	if (!Array.isArray(meta.utypes) || meta.utypes.length === 0) {
		fail("meta.json", "utypes", "must be a non-empty array");
	}
	const sources = Array.isArray(meta.sources) ? meta.sources : [];
	if (sources.length === 0) fail("meta.json", "sources", "must be a non-empty array");
	sources.forEach((source, index) => {
		if (!isObject(source)) {
			fail("meta.json", `sources[${index}]`, "must be an object");
			return;
		}
		if (!isString(source.name)) fail("meta.json", `sources[${index}].name`, "must be a string");
		if (!isString(source.version)) fail("meta.json", `sources[${index}].version`, "must be a string");
		if (!isString(source.license)) fail("meta.json", `sources[${index}].license`, "must be a string");
		if (!isOptionalString(source.doi)) fail("meta.json", `sources[${index}].doi`, "must be a string");
	});
	const sourceNames = sources
		.map((source) => (isObject(source) ? String(source.name ?? "") : ""))
		.join(" ")
		.toLowerCase();
	if (tier === "open" && /harvard|khipu database|\bkdb\b/.test(sourceNames)) {
		fail("meta.json", "sources", "open tier must not carry a Harvard KDB source");
	}
}

const indexRaw = readJson("index.json");
const indexRows: unknown[][] = [];
const indexById = new Map<string, Record<string, unknown>>();
if (isObject(indexRaw)) {
	if (indexRaw.v !== 2) fail("index.json", "v", "must be 2");
	if (!sameList(indexRaw.cols, INDEX_COLS)) fail("index.json", "cols", "must match contract C3 v2");
	if (!Array.isArray(indexRaw.rows)) {
		fail("index.json", "rows", "must be an array");
	} else {
		for (const row of indexRaw.rows) {
			if (!isRow(row)) {
				fail("index.json", "rows", "every row must be an array");
				continue;
			}
			indexRows.push(row);
		}
	}
}

indexRows.forEach((row, position) => {
	const at = `rows[${position}]`;
	if (row.length !== INDEX_COLS.length) {
		fail("index.json", at, `must have ${INDEX_COLS.length} columns, found ${row.length}`);
		return;
	}
	const entry = Object.fromEntries(INDEX_COLS.map((col, index) => [col, row[index]]));
	if (typeof entry.id !== "string" || !KHIPU_ID.test(entry.id)) {
		fail("index.json", at, "id must look like KH0000");
		return;
	}
	if (indexById.has(entry.id)) fail("index.json", at, `duplicate id ${entry.id}`);
	indexById.set(entry.id, entry);
	if (!isOptionalString(entry.prov)) fail("index.json", at, "prov must be a string or null");
	if (!isOptionalString(entry.museum)) fail("index.json", at, "museum must be a string or null");
	if (!isOptionalString(entry.prefix)) fail("index.json", at, "prefix must be a string or null");
	if (!isOptionalString(entry.inv)) fail("index.json", at, "inv must be a string");
	if (!isOptionalString(entry.names)) fail("index.json", at, "names must be a string");
	for (const col of ["archive", "utype", "plen"]) {
		if (entry[col] !== null && !isNumber(entry[col])) {
			fail("index.json", at, `${col} must be a number or null`);
		}
	}
	for (const col of ["n", "nv", "flags", "disc", "photo", "links", "src", "np", "nt", "ns", "nk", "ng"]) {
		if (!isInteger(entry[col]) || (entry[col] as number) < 0) {
			fail("index.json", at, `${col} must be a non-negative integer`);
		}
	}
	if (isInteger(entry.src) && (entry.src & 4) !== 0 && tier === "open") {
		fail("index.json", at, "open tier must not use the KDB 2012 source bit");
	}
});

const khipuFiles = existsSync(join(root, "k"))
	? readdirSync(join(root, "k")).filter((name) => name.endsWith(".json")).sort()
	: [];
const cordCids = new Map<string, Set<string>>();
const khipuRecords = new Map<string, Record<string, unknown>>();

if (khipuFiles.length === 0) fail("k", "", "no khipu records found");
if (khipuFiles.length !== indexRows.length) {
	fail("k", "", `has ${khipuFiles.length} records but index.json has ${indexRows.length} rows`);
}

for (const name of khipuFiles) {
	const file = `k/${name}`;
	const kid = name.slice(0, -".json".length);
	const raw = readJson(file);
	if (!isObject(raw)) continue;
	khipuRecords.set(kid, raw);
	if (!KHIPU_ID.test(kid) || raw.id !== kid) fail(file, "id", "must match the file name");
	if (raw.v !== 2) fail(file, "v", "must be 2");
	const recordMeta = isObject(raw.meta) ? raw.meta : {};
	if (!isObject(raw.meta)) fail(file, "meta", "must be an object");
	const cords = isObject(raw.cords) ? raw.cords : {};
	const knots = isObject(raw.knots) ? raw.knots : {};
	if (!sameList(cords.cols, [...CORD_COLS_V2])) fail(file, "cords.cols", "must match CORD_COLS_V2");
	if (!sameList(knots.cols, KNOT_COLS)) fail(file, "knots.cols", "must match contract C3 v2");
	const rows: Record<string, unknown>[] = [];
	const cols = Array.isArray(cords.cols) ? cords.cols : [...CORD_COLS_V2];
	if (!Array.isArray(cords.rows)) {
		fail(file, "cords.rows", "must be an array");
	} else {
		cords.rows.forEach((row, position) => {
			if (!isRow(row) || row.length !== cols.length) {
				fail(file, `cords.rows[${position}]`, `must have ${cols.length} columns`);
				return;
			}
			rows.push(Object.fromEntries(cols.map((col, index) => [String(col), row[index]])));
		});
	}

	const levels = new Map<string, number>();
	const parents = new Map<string, string | null>();
	const kinds = new Map<string, string>();
	for (const row of rows) {
		const cid = String(row.cid ?? "");
		if (!cid.startsWith(`${kid}:`)) fail(file, "cords", `cid ${cid} must start with ${kid}:`);
		if (levels.has(cid)) fail(file, "cords", `duplicate cid ${cid}`);
		if (!isInteger(row.level)) fail(file, cid, "level must be an integer");
		levels.set(cid, isInteger(row.level) ? row.level : 0);
		const kind = String(row.kind ?? "");
		if (!CORD_KINDS.includes(kind)) fail(file, cid, `unsupported kind ${kind}`);
		kinds.set(cid, kind);
		if (row.up !== 0 && row.up !== 1) fail(file, cid, "up must be 0 or 1");
		const parent = row.parent;
		if (parent !== null && typeof parent !== "string") {
			fail(file, cid, "parent must be a string or null");
			parents.set(cid, null);
			continue;
		}
		if (kind === "top" && parent !== null) fail(file, cid, 'kind "top" requires parent null');
		if (parent === null && row.psrc !== null) fail(file, cid, "psrc must be null when parent is null");
		if (parent !== null && row.psrc !== "c" && row.psrc !== "p") {
			fail(file, cid, 'psrc must be "c" or "p" when parent is set');
		}
		parents.set(cid, parent);
		if (!isOptionalString(row.col_okr) || !isOptionalString(row.col_kfg)) {
			fail(file, cid, "colour columns must be strings or null");
		}
		if (typeof row.col_okr === "string" && !/^\S/.test(row.col_okr)) {
			fail(file, cid, "col_okr must start with a palette code");
		}
	}

	for (const [cid, parent] of parents) {
		if (parent === null) continue;
		if (!parent.startsWith(`${kid}:`)) {
			fail(file, cid, "parent must belong to the same khipu");
			continue;
		}
		const parentLevel = levels.get(parent);
		if (parentLevel === undefined) {
			fail(file, cid, `parent ${parent} is not an exported cord`);
			continue;
		}
		if (parentLevel >= (levels.get(cid) ?? 0)) {
			fail(file, cid, `parent ${parent} must have a lower level`);
		}
		const seen = new Set<string>([cid]);
		let cursor: string | null | undefined = parent;
		while (cursor) {
			if (seen.has(cursor)) {
				fail(file, cid, "parent chain contains a cycle");
				break;
			}
			seen.add(cursor);
			cursor = parents.get(cursor) ?? null;
		}
	}

	const cordCidSet = new Set(rows.map((row) => String(row.cid ?? "")));
	cordCids.set(kid, cordCidSet);

	const knotRows = Array.isArray(knots.rows) ? knots.rows : [];
	knotRows.forEach((row, position) => {
		if (!isRow(row) || row.length !== KNOT_COLS.length) {
			fail(file, `knots.rows[${position}]`, `must have ${KNOT_COLS.length} columns`);
			return;
		}
		if (!cordCidSet.has(String(row[0] ?? ""))) {
			fail(file, `knots.rows[${position}]`, "cid is not an exported cord");
		}
		if (tier === "open" && isInteger(row[4]) && (row[4] & 4) !== 0) {
			fail(file, `knots.rows[${position}]`, "open tier must not use the kdb2012 knot source");
		}
	});

	const nPendants = rows.filter((row) => row.kind === "pendant").length;
	const nTop = rows.filter((row) => row.kind === "top").length;
	const nSubs = rows.filter((row) => row.kind === "subsidiary").length;
	const counts: Record<string, number> = {
		n_cords: rows.length,
		n_pendants: nPendants,
		n_top: nTop,
		n_subsidiaries: nSubs,
		n_knots: knotRows.length,
		n_groups: Array.isArray(raw.groups) ? raw.groups.length : 0,
	};
	for (const [key, value] of Object.entries(counts)) {
		if (recordMeta[key] !== value) {
			fail(file, `meta.${key}`, `must be ${value}, found ${String(recordMeta[key])}`);
		}
	}
	if (typeof recordMeta.pos_recorded !== "boolean") {
		fail(file, "meta.pos_recorded", "must be a boolean");
	} else if (recordMeta.pos_recorded === false) {
		const positioned = rows.filter(
			(row) => (row.kind === "pendant" || row.kind === "top") && row.pos !== null,
		);
		if (positioned.length > 0) {
			fail(file, "meta.pos_recorded", "is false but attached cords still carry positions");
		}
	}

	const primary = isObject(raw.primary) ? raw.primary : {};
	if (!isOptionalString(primary.color)) fail(file, "primary.color", "must be a string or null");
	if (primary.length_cm !== null && !isNumber(primary.length_cm)) {
		fail(file, "primary.length_cm", "must be a number or null");
	}

	if (!Array.isArray(raw.flags)) fail(file, "flags", "must be an array");
	if (!Array.isArray(raw.disc)) fail(file, "disc", "must be an array");
	if (!Array.isArray(raw.links)) fail(file, "links", "must be an array");
	if (hasOwn(raw, "k8")) fail(file, "k8", "contract C3 v2 has no K8 field");
}

const linksRaw = readJson("links.json");
const links: Record<string, unknown>[] = [];
if (isObject(linksRaw)) {
	if (linksRaw.v !== 2) fail("links.json", "v", "must be 2");
	if (linksRaw.tier !== undefined && linksRaw.tier !== tier) {
		fail("links.json", "tier", "must match meta.json");
	}
	if (!Array.isArray(linksRaw.links)) {
		fail("links.json", "links", "must be an array");
	} else {
		for (const entry of linksRaw.links) {
			if (isObject(entry)) links.push(entry);
			else fail("links.json", "links", "every link must be an object");
		}
	}
}

const seenLinkIds = new Set<string>();
const denyKeys = new Set(DENY_PAIRS.map(([a, b]) => posKey(a, b)));
links.forEach((link, position) => {
	const at = `links[${position}]`;
	for (const key of [
		"id",
		"a",
		"b",
		"kind",
		"label",
		"test",
		"orient",
		"score",
		"z",
		"p",
		"q",
		"p_fwer",
		"cls",
		"pairs",
	]) {
		if (!hasOwn(link, key)) fail("links.json", at, `missing key ${key}`);
	}
	const id = String(link.id ?? "");
	if (!isString(id)) fail("links.json", at, "id must be a non-empty string");
	if (seenLinkIds.has(id)) fail("links.json", at, `duplicate id ${id}`);
	seenLinkIds.add(id);
	const a = String(link.a ?? "");
	const b = String(link.b ?? "");
	if (!KHIPU_ID.test(a) || !KHIPU_ID.test(b)) fail("links.json", at, "a and b must look like KH0000");
	if (a === b) fail("links.json", at, "a and b must differ");
	if (!indexById.has(a) || !indexById.has(b)) fail("links.json", at, "a and b must exist in index.json");
	const kind = String(link.kind ?? "");
	if (!LINK_KINDS.includes(kind)) fail("links.json", at, `unsupported kind ${kind}`);
	if (kind === "k10b") fail("links.json", at, "k10b links are not part of contract C3 v2");
	if (!LINK_LABELS.includes(String(link.label ?? ""))) {
		fail("links.json", at, `unsupported label ${String(link.label)}`);
	}
	if (link.test !== null && !LINK_TESTS.includes(String(link.test ?? ""))) {
		fail("links.json", at, `unsupported test ${String(link.test)}`);
	}
	if (link.orient !== "forward" && link.orient !== "reverse" && link.orient !== "undirected") {
		fail("links.json", at, "orient must be forward, reverse, or undirected");
	}
	if (link.q !== null) fail("links.json", at, "q must be null");
	for (const key of ["score", "z", "p", "p_fwer"]) {
		if (link[key] !== null && !isNumber(link[key])) {
			fail("links.json", at, `${key} must be a number or null`);
		}
	}
	if (link.cls !== null && typeof link.cls !== "string") {
		fail("links.json", at, "cls must be a string or null");
	}
	if (kind === "k10a" || kind === "k11a") {
		if (link.test === null) fail("links.json", at, `${kind} links must name a test`);
	}
	if ((kind === "k10a" || kind === "k11a") && denyKeys.has(posKey(a, b))) {
		fail("links.json", at, `pair ${a}-${b} is on the deny-list`);
	}
	const pairs = Array.isArray(link.pairs) ? link.pairs : [];
	if (!Array.isArray(link.pairs)) fail("links.json", at, "pairs must be an array");
	const cidsA = cordCids.get(a);
	const cidsB = cordCids.get(b);
	pairs.forEach((pair, pairIndex) => {
		if (!isRow(pair) || pair.length < 3 || pair.some((part) => typeof part !== "string")) {
			fail("links.json", `${at}.pairs[${pairIndex}]`, "must be [cid, cid, kind]");
			return;
		}
		if (cidsA && !cidsA.has(String(pair[0]))) {
			fail("links.json", `${at}.pairs[${pairIndex}]`, `${String(pair[0])} is not an exported cord of ${a}`);
		}
		if (cidsB && !cidsB.has(String(pair[1]))) {
			fail("links.json", `${at}.pairs[${pairIndex}]`, `${String(pair[1])} is not an exported cord of ${b}`);
		}
	});
});

const khipuLinks = new Map<string, Set<string>>();
for (const link of links) {
	for (const side of [String(link.a ?? ""), String(link.b ?? "")]) {
		if (!khipuLinks.has(side)) khipuLinks.set(side, new Set());
		khipuLinks.get(side)?.add(String(link.id ?? ""));
	}
}
for (const [kid, record] of khipuRecords) {
	const ids = Array.isArray(record.links) ? record.links : [];
	const expected = khipuLinks.get(kid) ?? new Set<string>();
	if (ids.length !== expected.size) {
		fail(`k/${kid}.json`, "links", `must list ${expected.size} link ids, found ${ids.length}`);
	}
	for (const id of ids) {
		if (typeof id !== "string" || !expected.has(id)) {
			fail(`k/${kid}.json`, "links", `unknown link id ${String(id)}`);
		}
	}
}

const thumbsRaw = readJson("thumbs.json");
const thumbRows: unknown[][] = [];
if (isObject(thumbsRaw)) {
	if (thumbsRaw.v !== 2) fail("thumbs.json", "v", "must be 2");
	if (!sameList(thumbsRaw.cols, THUMB_COLS)) fail("thumbs.json", "cols", "must match contract C3 v2");
	if (thumbsRaw.bins !== BASKET_BINS) fail("thumbs.json", "bins", `must be ${BASKET_BINS}`);
	if (!Array.isArray(thumbsRaw.rows)) {
		fail("thumbs.json", "rows", "must be an array");
	} else {
		for (const row of thumbsRaw.rows) {
			if (isRow(row) && row.length === THUMB_COLS.length) thumbRows.push(row);
			else fail("thumbs.json", "rows", "every row must be an array of 5 cells");
		}
	}
}
if (thumbRows.length !== indexRows.length) {
	fail("thumbs.json", "rows", `must have ${indexRows.length} rows, found ${thumbRows.length}`);
}
const seenThumbIds = new Set<string>();
thumbRows.forEach((row, position) => {
	const at = `rows[${position}]`;
	const id = String(row[0] ?? "");
	if (!KHIPU_ID.test(id)) fail("thumbs.json", at, "id must look like KH0000");
	if (seenThumbIds.has(id)) fail("thumbs.json", at, `duplicate id ${id}`);
	seenThumbIds.add(id);
	const entry = indexById.get(id);
	if (!entry) {
		fail("thumbs.json", at, `${id} is not in index.json`);
		return;
	}
	if (row[1] !== null && !isNumber(row[1])) fail("thumbs.json", at, "maxlen must be a number or null");
	if (row[2] !== null && !isNumber(row[2])) fail("thumbs.json", at, "plen must be a number or null");
	const attached = Number(entry.np ?? 0) + Number(entry.nt ?? 0);
	const expectedBytes = 2 * Math.min(BASKET_BINS, attached);
	const actualBytes = base64Length(row[4]);
	if (actualBytes !== expectedBytes) {
		fail("thumbs.json", at, `b must decode to ${expectedBytes} bytes, found ${actualBytes}`);
	}
	const pal = typeof row[3] === "string" ? row[3] : "";
	const codes = pal.length > 0 ? pal.split(",") : [];
	if (codes.length > 7) fail("thumbs.json", at, "pal must carry at most 7 codes");
	for (const code of codes) {
		if (!/^\S+$/.test(code)) fail("thumbs.json", at, `palette code ${code} must not contain whitespace`);
	}
});
const thumbsGzip = existsSync(join(root, "thumbs.json")) ? gzipSize("thumbs.json") : -1;
if (thumbsGzip >= THUMB_MAX_BYTES) {
	fail("thumbs.json", "", `gzip is ${thumbsGzip} bytes, limit is ${THUMB_MAX_BYTES}`);
}

const auditRaw = readJson("audit.json");
if (isObject(auditRaw)) {
	if (auditRaw.v !== 2) fail("audit.json", "v", "must be 2");
	const discBlock = isObject(auditRaw.disc) ? auditRaw.disc : {};
	const flagBlock = isObject(auditRaw.flags) ? auditRaw.flags : {};
	if (!isObject(auditRaw.disc)) fail("audit.json", "disc", "must be an object");
	if (!isObject(auditRaw.flags)) fail("audit.json", "flags", "must be an object");
	if (!sameList(discBlock.cols, AUDIT_DISC_COLS)) fail("audit.json", "disc.cols", "must match");
	if (!sameList(flagBlock.cols, AUDIT_FLAG_COLS)) fail("audit.json", "flags.cols", "must match");
	const discRows = Array.isArray(discBlock.rows) ? discBlock.rows : [];
	const flagRows = Array.isArray(flagBlock.rows) ? flagBlock.rows : [];
	discRows.forEach((row, position) => {
		if (!isRow(row) || row.length !== AUDIT_DISC_COLS.length) {
			fail("audit.json", `disc.rows[${position}]`, "must be an array of 6 cells");
			return;
		}
		if (!indexById.has(String(row[0] ?? ""))) {
			fail("audit.json", `disc.rows[${position}]`, "kid is not in index.json");
		}
	});
	flagRows.forEach((row, position) => {
		if (!isRow(row) || row.length !== AUDIT_FLAG_COLS.length) {
			fail("audit.json", `flags.rows[${position}]`, "must be an array of 5 cells");
			return;
		}
		if (!indexById.has(String(row[0] ?? ""))) {
			fail("audit.json", `flags.rows[${position}]`, "kid is not in index.json");
		}
		if (row[3] !== "info" && row[3] !== "warn" && row[3] !== "error") {
			fail("audit.json", `flags.rows[${position}]`, "severity must be info, warn, or error");
		}
	});
}

const photosRaw = readJson("photos.json");
if (isObject(photosRaw)) {
	for (const [kid, value] of Object.entries(photosRaw)) {
		if (!KHIPU_ID.test(kid)) fail("photos.json", kid, "key must look like KH0000");
		if (!isObject(value)) {
			fail("photos.json", kid, "must be an object");
			continue;
		}
		for (const key of ["license_url", "image_url", "source_url"]) {
			if (!isHttpsUrl(value[key])) fail("photos.json", `${kid}.${key}`, "must be an https url");
		}
		if (!isNumber(value.width) || value.width <= 0) fail("photos.json", `${kid}.width`, "must be positive");
		if (!isNumber(value.height) || value.height <= 0) fail("photos.json", `${kid}.height`, "must be positive");
	}
}

const kh0002 = khipuRecords.get("KH0002");
if (!kh0002) {
	fail("k/KH0002.json", "", "spot-check record is missing");
} else {
	const cords = isObject(kh0002.cords) ? kh0002.cords : {};
	const cols = Array.isArray(cords.cols) ? cords.cols : [];
	const rows = Array.isArray(cords.rows) ? cords.rows.filter(isRow) : [];
	const byCid = new Map<string, Record<string, unknown>>();
	for (const row of rows) {
		byCid.set(String(row[0] ?? ""), Object.fromEntries(cols.map((col, index) => [String(col), row[index]])));
	}
	for (const cid of ["KH0002:p7", "KH0002:p14"]) {
		const row = byCid.get(cid);
		if (!row) {
			fail("k/KH0002.json", cid, "is missing");
			continue;
		}
		if (row.kind !== "top") fail("k/KH0002.json", cid, `kind must be "top", found ${String(row.kind)}`);
		if (row.parent !== null) fail("k/KH0002.json", cid, "top cord must have a null parent");
	}
	const deep = [...byCid.entries()].filter(([, row]) => isInteger(row.level) && row.level >= 2);
	if (deep.length !== 17) fail("k/KH0002.json", "cords", `expected 17 level>=2 cords, found ${deep.length}`);
	for (const [cid, row] of deep) {
		if (row.parent === null) fail("k/KH0002.json", cid, "level>=2 cord must resolve a parent");
	}
	const primary = isObject(kh0002.primary) ? kh0002.primary : {};
	if (primary.length_cm !== 73) {
		fail("k/KH0002.json", "primary.length_cm", `must be 73, found ${String(primary.length_cm)}`);
	}
}

if (errors.length > 0) {
	const head = errors.slice(0, 40).map((line) => `  ${line}`).join("\n");
	console.error(`atlas data invalid: ${errors.length} problem(s) in ${root}\n${head}`);
	if (errors.length > 40) console.error(`  ... and ${errors.length - 40} more`);
	process.exit(1);
}

const linkKinds = new Map<string, number>();
for (const link of links) {
	const kind = String(link.kind ?? "");
	linkKinds.set(kind, (linkKinds.get(kind) ?? 0) + 1);
}
console.log(
	`atlas data ok: v2, ${indexRows.length} khipus, ${links.length} links ${JSON.stringify(Object.fromEntries(linkKinds))}, thumbs gzip ${thumbsGzip} B`,
);

