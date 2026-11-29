export const DATA_BASE = "/atlas/data";

export const CORD_COLS_V2 = [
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
	"kind",
	"up",
	"psrc",
] as const;

const KNOT_COLS = ["cid", "type", "turns", "pos_cm", "src"] as const;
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
] as const;
const THUMB_COLS = ["id", "maxlen", "plen", "pal", "b"] as const;

export const CORD_KINDS = [
	"top",
	"pendant",
	"subsidiary",
	"marker",
	"other",
] as const;

export const LINK_KINDS = ["k10a", "k11a", "literature", "alias"] as const;

export const LINK_LABELS = [
	"lead",
	"control",
	"candidate",
	"exploratory",
	"literature",
	"alias",
] as const;

export const LINK_TESTS = ["K10a.2", "K10a.1", "K11a.1"] as const;

export const DIFF_CLASSES = [
	"agree",
	"differ",
	"register_shift",
	"missing",
] as const;

export type CordKind = (typeof CORD_KINDS)[number];
export type DiffClass = (typeof DIFF_CLASSES)[number];
export type LinkKind = (typeof LINK_KINDS)[number];
export type LinkLabel = (typeof LINK_LABELS)[number];
export type LinkTest = (typeof LINK_TESTS)[number];
export type Tier = "open" | "full";
export type LinkOrient = "forward" | "reverse" | "undirected";
export type KnotType = string;
export type KnotGlyph = "bar" | "ring" | "dot";
export type Severity = "info" | "warn" | "error";

export interface IndexEntry {
	id: string;
	prov: string | null;
	museum: string | null;
	prefix: string | null;
	archive: number | null;
	utype: number | null;
	n: number;
	nv: number;
	flags: number;
	disc: number;
	photo: number;
	links: number;
	src: number;
	inv: string;
	names: string;
	plen: number | null;
	np: number;
	nt: number;
	ns: number;
	nk: number;
	ng: number;
}

export interface CordRow {
	cid: string;
	path: string;
	parent: string | null;
	level: number;
	seq: number;
	g: string | null;
	gord: number;
	att: string | null;
	twist: string | null;
	len: number | null;
	pos: number | null;
	col_okr: string | null;
	col_kfg: string | null;
	cstat: string;
	v: number | null;
	v_okr: number | null;
	v_kfg: number | null;
	vstat: string;
	kind: CordKind;
	up: 0 | 1;
	psrc: "c" | "p" | null;
}

export type KnotRow = [
	cid: string,
	type: KnotType | null,
	turns: number | null,
	posCm: number | null,
	src: number,
];

export type GroupRow = [
	gid: string,
	ordinal: number,
	n: number,
	start: number | null,
	end: number | null,
	gap: number | null,
];

export type FlagRow = [
	entity: string,
	flag: string,
	severity: Severity,
	detail: string,
];

export type DiscRow = [
	cid: string,
	field: string,
	okr: string | number | null,
	kfg: string | number | null,
	kind: string,
];

export interface KhipuMeta {
	other_names: string[];
	investigator_num: string;
	cataloger_prefix: string;
	museum: string;
	provenance: string;
	primary_source: string;
	urton_archive_num: number | null;
	n_cords: number;
	n_pendants: number;
	n_top: number;
	n_subsidiaries: number;
	n_knots: number;
	n_groups: number;
	pos_recorded: boolean;
}

export interface PrimaryCord {
	color: string | null;
	length_cm: number | null;
}

export interface KhipuRecord {
	v: 2;
	id: string;
	meta: KhipuMeta;
	primary: PrimaryCord;
	groups: GroupRow[];
	cords: CordRow[];
	knots: KnotRow[];
	flags: FlagRow[];
	disc: DiscRow[];
	links: string[];
}

export interface AtlasLink {
	id: string;
	a: string;
	b: string;
	kind: LinkKind;
	label: LinkLabel;
	test: LinkTest | null;
	orient: LinkOrient;
	score: number | null;
	z: number | null;
	p: number | null;
	q: null;
	p_fwer: number | null;
	cls: string | null;
	note?: string | null;
	pairs: [string, string, string][];
}

export interface AtlasPhoto {
	accession: string;
	credit: string;
	license: string;
	license_url: string;
	image_url: string;
	source_url: string;
	width: number;
	height: number;
}

export interface AtlasSource {
	name: string;
	version: string;
	license: string;
	doi?: string;
	url?: string;
	note?: string;
}

export interface AtlasMeta {
	v: 2;
	build: string;
	tier: Tier;
	fixture: boolean;
	palette: Record<string, string>;
	flags: string[];
	utypes: string[];
	sources: AtlasSource[];
}

export interface ThumbRow {
	id: string;
	maxlen: number | null;
	plen: number | null;
	pal: string[];
	b: string;
}

export interface AuditDiscEntry {
	kid: string;
	cid: string;
	field: string;
	okr: string | null;
	kfg: string | null;
	kind: string;
}

export interface AuditFlagEntry {
	kid: string;
	entity: string;
	flag: string;
	sev: string;
	detail: string;
}

export interface AuditData {
	v: 2;
	disc: AuditDiscEntry[];
	flags: AuditFlagEntry[];
}

const KHIPU_ID = /^KH\d{4}$/;

export function isValidKhipuId(value: unknown): value is string {
	return typeof value === "string" && KHIPU_ID.test(value);
}

export function isHttpsUrl(value: unknown): value is string {
	if (typeof value !== "string" || value.length === 0) return false;
	try {
		const url = new URL(value);
		return url.protocol === "https:" && url.hostname.length > 0;
	} catch {
		return false;
	}
}

export function knotGlyphKind(type: KnotType | null): KnotGlyph {
	if (type == null) return "dot";
	const upper = type.trim().toUpperCase();
	if (upper === "L" || upper === "LL" || upper === "BL") return "bar";
	if (upper === "E" || upper === "EE" || upper === "8") return "ring";
	return "dot";
}

export function formatScore(value: number | null | undefined): string {
	if (value == null || !Number.isFinite(value)) return "-";
	if (Number.isInteger(value)) return String(value);
	const fixed = value.toFixed(3).replace(/0+$/, "");
	return fixed.endsWith(".") ? fixed.slice(0, -1) : fixed;
}

export function classifyCordDiff(
	row: CordRow,
	disc: readonly DiscRow[] = [],
): DiffClass {
	const own = disc.find((entry) => entry[0] === row.cid);
	if (own) {
		const kind = own[4];
		if (kind === "register_shift" || kind === "missing" || kind === "differ") {
			return kind;
		}
		return "differ";
	}
	if (row.vstat === "register_shift") return "register_shift";
	if (row.vstat === "differ" || row.cstat === "both_differ") return "differ";
	return "agree";
}

function asRecord(value: unknown): Record<string, unknown> {
	if (typeof value !== "object" || value === null || Array.isArray(value)) {
		return {};
	}
	return value as Record<string, unknown>;
}

function asRows(value: unknown): unknown[][] {
	if (!Array.isArray(value)) return [];
	return value.filter((row): row is unknown[] => Array.isArray(row));
}

function asCols(value: unknown, fallback: readonly string[]): string[] {
	if (!Array.isArray(value)) return [...fallback];
	const cols = value.filter((col): col is string => typeof col === "string");
	return cols.length > 0 ? cols : [...fallback];
}

function asText(value: unknown): string {
	return typeof value === "string" ? value : "";
}

function asMaybeText(value: unknown): string | null {
	return typeof value === "string" && value.length > 0 ? value : null;
}

function asNumber(value: unknown): number {
	return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function asMaybeNumber(value: unknown): number | null {
	return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function asStringList(value: unknown): string[] {
	if (!Array.isArray(value)) return [];
	return value.filter((item): item is string => typeof item === "string");
}

function cellReader(cols: readonly string[], row: unknown[]) {
	return (name: string): unknown => {
		const index = cols.indexOf(name);
		return index >= 0 ? row[index] : undefined;
	};
}

function cordKindOf(value: unknown): CordKind {
	return typeof value === "string" &&
		(CORD_KINDS as readonly string[]).includes(value)
		? (value as CordKind)
		: "other";
}

function linkKindOf(value: unknown): LinkKind {
	return typeof value === "string" &&
		(LINK_KINDS as readonly string[]).includes(value)
		? (value as LinkKind)
		: "literature";
}

function linkLabelOf(value: unknown): LinkLabel {
	return typeof value === "string" &&
		(LINK_LABELS as readonly string[]).includes(value)
		? (value as LinkLabel)
		: "literature";
}

function linkTestOf(value: unknown): LinkTest | null {
	return typeof value === "string" &&
		(LINK_TESTS as readonly string[]).includes(value)
		? (value as LinkTest)
		: null;
}

function orientOf(value: unknown): LinkOrient {
	if (value === "reverse") return "reverse";
	if (value === "undirected") return "undirected";
	return "forward";
}

function severityOf(value: unknown): Severity {
	return value === "warn" || value === "error" ? value : "info";
}

function toCord(cols: readonly string[], row: unknown[]): CordRow {
	const cell = cellReader(cols, row);
	const up = cell("up") === 1 ? 1 : 0;
	const psrc =
		cell("psrc") === "c" || cell("psrc") === "p" ? cell("psrc") : null;
	return {
		cid: asText(cell("cid")),
		path: asText(cell("path")),
		parent: asMaybeText(cell("parent")),
		level: asNumber(cell("level")),
		seq: asNumber(cell("seq")),
		g: asMaybeText(cell("g")),
		gord: asNumber(cell("gord")),
		att: asMaybeText(cell("att")),
		twist: asMaybeText(cell("twist")),
		len: asMaybeNumber(cell("len")),
		pos: asMaybeNumber(cell("pos")),
		col_okr: asMaybeText(cell("col_okr")),
		col_kfg: asMaybeText(cell("col_kfg")),
		cstat: asText(cell("cstat")) || "none",
		v: asMaybeNumber(cell("v")),
		v_okr: asMaybeNumber(cell("v_okr")),
		v_kfg: asMaybeNumber(cell("v_kfg")),
		vstat: asText(cell("vstat")) || "none",
		kind: cordKindOf(cell("kind")),
		up,
		psrc: psrc as "c" | "p" | null,
	};
}

function toKnot(cols: readonly string[], row: unknown[]): KnotRow {
	const cell = cellReader(cols, row);
	const turns = asMaybeNumber(cell("turns"));
	const posCm = asMaybeNumber(cell("pos_cm"));
	return [
		asText(cell("cid")),
		asMaybeText(cell("type")),
		turns,
		posCm,
		asNumber(cell("src")),
	];
}

function toGroup(value: unknown): GroupRow | null {
	if (!Array.isArray(value) || value.length < 6) return null;
	return [
		asText(value[0]),
		asNumber(value[1]),
		asNumber(value[2]),
		asMaybeNumber(value[3]),
		asMaybeNumber(value[4]),
		asMaybeNumber(value[5]),
	];
}

function toFlag(value: unknown): FlagRow | null {
	if (!Array.isArray(value) || value.length < 4) return null;
	return [
		asText(value[0]),
		asText(value[1]),
		severityOf(value[2]),
		asText(value[3]),
	];
}

function toDisc(value: unknown): DiscRow | null {
	if (!Array.isArray(value) || value.length < 5) return null;
	const okr = value[2];
	const kfg = value[3];
	return [
		asText(value[0]),
		asText(value[1]),
		typeof okr === "number" || typeof okr === "string" ? okr : null,
		typeof kfg === "number" || typeof kfg === "string" ? kfg : null,
		asText(value[4]),
	];
}

function toPair(value: unknown): [string, string, string] | null {
	if (!Array.isArray(value) || value.length < 2) return null;
	const [a, b, kind] = value;
	if (typeof a !== "string" || typeof b !== "string") return null;
	return [a, b, typeof kind === "string" ? kind : ""];
}

export function parseIndexJson(raw: unknown): IndexEntry[] {
	const payload = asRecord(raw);
	const cols = asCols(payload.cols, INDEX_COLS);
	return asRows(payload.rows).map((row) => {
		const cell = cellReader(cols, row);
		return {
			id: asText(cell("id")),
			prov: asMaybeText(cell("prov")),
			museum: asMaybeText(cell("museum")),
			prefix: asMaybeText(cell("prefix")),
			archive: asMaybeNumber(cell("archive")),
			utype: asMaybeNumber(cell("utype")),
			n: asNumber(cell("n")),
			nv: asNumber(cell("nv")),
			flags: asNumber(cell("flags")),
			disc: asNumber(cell("disc")),
			photo: asNumber(cell("photo")),
			links: asNumber(cell("links")),
			src: asNumber(cell("src")),
			inv: asText(cell("inv")),
			names: asText(cell("names")),
			plen: asMaybeNumber(cell("plen")),
			np: asNumber(cell("np")),
			nt: asNumber(cell("nt")),
			ns: asNumber(cell("ns")),
			nk: asNumber(cell("nk")),
			ng: asNumber(cell("ng")),
		};
	});
}

export function parseKhipuJson(raw: unknown): KhipuRecord {
	const payload = asRecord(raw);
	const meta = asRecord(payload.meta);
	const primary = asRecord(payload.primary);
	const cordBlock = asRecord(payload.cords);
	const knotBlock = asRecord(payload.knots);
	const cordCols = asCols(cordBlock.cols, CORD_COLS_V2);
	const knotCols = asCols(knotBlock.cols, KNOT_COLS);
	return {
		v: 2,
		id: asText(payload.id),
		meta: {
			other_names: asStringList(meta.other_names),
			investigator_num: asText(meta.investigator_num),
			cataloger_prefix: asText(meta.cataloger_prefix),
			museum: asText(meta.museum),
			provenance: asText(meta.provenance),
			primary_source: asText(meta.primary_source),
			urton_archive_num: asMaybeNumber(meta.urton_archive_num),
			n_cords: asNumber(meta.n_cords),
			n_pendants: asNumber(meta.n_pendants),
			n_top: asNumber(meta.n_top),
			n_subsidiaries: asNumber(meta.n_subsidiaries),
			n_knots: asNumber(meta.n_knots),
			n_groups: asNumber(meta.n_groups),
			pos_recorded: meta.pos_recorded === true,
		},
		primary: {
			color: asMaybeText(primary.color),
			length_cm: asMaybeNumber(primary.length_cm),
		},
		groups: (Array.isArray(payload.groups) ? payload.groups : [])
			.map(toGroup)
			.filter((group): group is GroupRow => group !== null),
		cords: asRows(cordBlock.rows).map((row) => toCord(cordCols, row)),
		knots: asRows(knotBlock.rows).map((row) => toKnot(knotCols, row)),
		flags: (Array.isArray(payload.flags) ? payload.flags : [])
			.map(toFlag)
			.filter((flag): flag is FlagRow => flag !== null),
		disc: (Array.isArray(payload.disc) ? payload.disc : [])
			.map(toDisc)
			.filter((disc): disc is DiscRow => disc !== null),
		links: asStringList(payload.links),
	};
}

function parseLinks(raw: unknown): AtlasLink[] {
	const payload = asRecord(raw);
	const entries = Array.isArray(payload.links) ? payload.links : [];
	return entries.map((entry) => {
		const link = asRecord(entry);
		const pairs = Array.isArray(link.pairs) ? link.pairs : [];
		return {
			id: asText(link.id),
			a: asText(link.a),
			b: asText(link.b),
			kind: linkKindOf(link.kind),
			label: linkLabelOf(link.label),
			test: linkTestOf(link.test),
			orient: orientOf(link.orient),
			score: asMaybeNumber(link.score),
			z: asMaybeNumber(link.z),
			p: asMaybeNumber(link.p),
			q: null,
			p_fwer: asMaybeNumber(link.p_fwer),
			cls: asMaybeText(link.cls),
			note: asMaybeText(link.note),
			pairs: pairs
				.map(toPair)
				.filter((pair): pair is [string, string, string] => pair !== null),
		};
	});
}

function parsePhotos(raw: unknown): Record<string, AtlasPhoto> {
	const out: Record<string, AtlasPhoto> = {};
	for (const [id, value] of Object.entries(asRecord(raw))) {
		const photo = asRecord(value);
		out[id] = {
			accession: asText(photo.accession),
			credit: asText(photo.credit),
			license: asText(photo.license),
			license_url: asText(photo.license_url),
			image_url: asText(photo.image_url),
			source_url: asText(photo.source_url),
			width: asNumber(photo.width),
			height: asNumber(photo.height),
		};
	}
	return out;
}

export function parseThumbsJson(raw: unknown): ThumbRow[] {
	const payload = asRecord(raw);
	const cols = asCols(payload.cols, THUMB_COLS);
	return asRows(payload.rows).map((row) => {
		const cell = cellReader(cols, row);
		const pal = cell("pal");
		const codes = Array.isArray(pal)
			? asStringList(pal)
			: asText(pal)
					.split(",")
					.map((code) => code.trim())
					.filter((code) => code.length > 0);
		return {
			id: asText(cell("id")),
			maxlen: asMaybeNumber(cell("maxlen")),
			plen: asMaybeNumber(cell("plen")),
			pal: codes,
			b: asText(cell("b")),
		};
	});
}

export function parseAuditJson(raw: unknown): AuditData {
	const payload = asRecord(raw);
	const discBlock = asRecord(payload.disc);
	const flagBlock = asRecord(payload.flags);
	const discCols = asCols(discBlock.cols, [
		"kid",
		"cid",
		"field",
		"okr",
		"kfg",
		"kind",
	]);
	const flagCols = asCols(flagBlock.cols, [
		"kid",
		"entity",
		"flag",
		"severity",
		"detail",
	]);
	return {
		v: 2,
		disc: asRows(discBlock.rows).map((row) => {
			const cell = cellReader(discCols, row);
			return {
				kid: asText(cell("kid")),
				cid: asText(cell("cid")),
				field: asText(cell("field")),
				okr: asMaybeText(cell("okr")),
				kfg: asMaybeText(cell("kfg")),
				kind: asText(cell("kind")),
			};
		}),
		flags: asRows(flagBlock.rows).map((row) => {
			const cell = cellReader(flagCols, row);
			return {
				kid: asText(cell("kid")),
				entity: asText(cell("entity")),
				flag: asText(cell("flag")),
				sev: asText(cell("severity")),
				detail: asText(cell("detail")),
			};
		}),
	};
}

const cache = new Map<string, Promise<unknown>>();

function fetchJson(path: string): Promise<unknown> {
	const cached = cache.get(path);
	if (cached) return cached;
	const request = fetch(path, { headers: { accept: "application/json" } }).then(
		(response) => {
			if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
			return response.json() as Promise<unknown>;
		},
	);
	request.catch(() => cache.delete(path));
	cache.set(path, request);
	return request;
}

export async function fetchMeta(): Promise<AtlasMeta> {
	const payload = asRecord(await fetchJson(`${DATA_BASE}/meta.json`));
	const sources = Array.isArray(payload.sources) ? payload.sources : [];
	return {
		v: 2,
		build: asText(payload.build),
		tier: payload.tier === "full" ? "full" : "open",
		fixture: payload.fixture === true,
		palette: Object.fromEntries(
			Object.entries(asRecord(payload.palette)).filter(
				(entry): entry is [string, string] => typeof entry[1] === "string",
			),
		),
		flags: asStringList(payload.flags),
		utypes: asStringList(payload.utypes),
		sources: sources.map((source) => {
			const item = asRecord(source);
			return {
				name: asText(item.name),
				version: asText(item.version),
				license: asText(item.license),
				doi: asMaybeText(item.doi) ?? undefined,
				url: asMaybeText(item.url) ?? undefined,
				note: asMaybeText(item.note) ?? undefined,
			};
		}),
	};
}

export async function fetchIndex(): Promise<IndexEntry[]> {
	return parseIndexJson(await fetchJson(`${DATA_BASE}/index.json`));
}

export async function fetchKhipu(id: string): Promise<KhipuRecord> {
	if (!isValidKhipuId(id)) throw new Error(`invalid khipu id: ${String(id)}`);
	return parseKhipuJson(
		await fetchJson(`${DATA_BASE}/k/${encodeURIComponent(id)}.json`),
	);
}

export async function fetchLinks(): Promise<AtlasLink[]> {
	return parseLinks(await fetchJson(`${DATA_BASE}/links.json`));
}

export async function fetchPhotos(): Promise<Record<string, AtlasPhoto>> {
	return parsePhotos(await fetchJson(`${DATA_BASE}/photos.json`));
}

export async function fetchThumbs(): Promise<ThumbRow[]> {
	return parseThumbsJson(await fetchJson(`${DATA_BASE}/thumbs.json`));
}

export async function fetchAudit(): Promise<AuditData> {
	return parseAuditJson(await fetchJson(`${DATA_BASE}/audit.json`));
}
