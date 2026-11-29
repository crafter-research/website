export const DATA_BASE = "/atlas/data";

export const INDEX_COLS = [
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
] as const;

export const SOURCE_BITS = [
	["OKR", 1],
	["KFG", 2],
	["KDB", 4],
	["AS1-AS9", 8],
] as const;

export const UTYPE_BITS = [
	["Banded", 1],
	["Seriated", 2],
	["Anomalous", 4],
	["Decimal", 8],
	["Census", 16],
	["Positional", 32],
	["Summing", 64],
	["Matching", 128],
	["Large values", 256],
] as const;

export type Tier = "open" | "full";

export interface SourceInfo {
	name: string;
	version: string;
	license: string;
	doi?: string;
}

export interface AtlasMeta {
	v: 1;
	build: string;
	tier: Tier;
	fixture: boolean;
	palette: Record<string, string>;
	flags: string[];
	utypes: string[];
	sources: SourceInfo[];
}

export interface IndexRecord {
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
}

export interface AtlasIndex {
	v: 1;
	build: string;
	tier: Tier;
	cols: string[];
	rows: unknown[][];
}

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
	n_subsidiaries: number;
	n_knots: number;
	n_groups: number;
}

export interface PrimaryCord {
	color: string | null;
	length_cm: number | null;
}

export type GroupRow = [
	string,
	number,
	number,
	number | null,
	number | null,
	number | null,
];

export interface Cord {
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
}

export type KnotType = string;

export interface Knot {
	cid: string;
	type: KnotType | null;
	turns: number | null;
	pos_cm: number | null;
	src: string | number;
}

export type KnotGlyph = "bar" | "ring" | "dot";

export function knotGlyphKind(type: KnotType | null): KnotGlyph {
	if (type == null) return "dot";
	const upper = type.toUpperCase();
	if (upper === "L" || upper === "LL" || upper === "BL") return "bar";
	if (upper === "E" || upper === "EE" || upper === "8") return "ring";
	return "dot";
}

export type Severity = "info" | "warn" | "error";

export type FlagRow = [string, string, Severity, string];

export type DiscRow = [
	string,
	string,
	string | number | null,
	string | number | null,
	string,
];

export interface GroupBoundary {
	gid: string;
	gap: number;
	r: number;
	topq: boolean;
}

export interface K8Result {
	rho: number;
	p_khipu: number;
	boundaries: [string, number, number, number][];
}

export interface Khipu {
	id: string;
	meta: KhipuMeta;
	primary: PrimaryCord;
	groups: GroupRow[];
	cords: { cols: string[]; rows: unknown[][] };
	knots: { cols: string[]; rows: unknown[][] };
	flags: FlagRow[];
	disc: DiscRow[];
	k8: K8Result | null;
	links: string[];
}

export type LinkKind = "k10a" | "k10b" | "literature" | "alias";

export interface KhipuLink {
	id: string;
	a: string;
	b: string;
	kind: LinkKind;
	orient: "forward" | "reverse" | "undirected";
	score: number | null;
	p: number | null;
	q: number | null;
	p_fwer: number | null;
	cls: string;
	pairs: [string, string, string][];
	citation?: string;
	evidence?: string;
}

export interface PhotoInfo {
	accession: string;
	credit: string;
	license: string;
	license_url: string;
	image_url: string;
	source_url: string;
	width: number;
	height: number;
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

export function bitsToNames(
	bits: number,
	table: readonly (readonly [string, number])[],
): string[] {
	return table.filter(([, bit]) => (bits & bit) !== 0).map(([name]) => name);
}

export function sourceNames(bits: number): string[] {
	return bitsToNames(bits, SOURCE_BITS);
}

export function utypeLabels(bits: number | null, meta: AtlasMeta): string[] {
	if (bits == null) return [];
	return meta.utypes.filter((_, index) => ((bits ?? 0) & (1 << index)) !== 0);
}

export function flagLabels(bits: number, meta: AtlasMeta): string[] {
	return meta.flags.filter((_, index) => (bits & (1 << index)) !== 0);
}

export function formatCm(value: number | null | undefined): string {
	if (value == null || !Number.isFinite(value)) return "-";
	return `${value.toFixed(1)} cm`;
}

export function formatInt(value: number | null | undefined): string {
	if (value == null || !Number.isFinite(value)) return "-";
	return new Intl.NumberFormat("en-US").format(value);
}

export function formatP(value: number | null | undefined): string {
	if (value == null || !Number.isFinite(value)) return "-";
	if (value < 0.0001) return "< 0.0001";
	return value.toFixed(4);
}

export function formatScore(value: number | null | undefined): string {
	if (value == null || !Number.isFinite(value)) return "-";
	if (Number.isInteger(value)) return String(value);
	const fixed = value.toFixed(3).replace(/0+$/, "");
	return fixed.endsWith(".") ? fixed.slice(0, -1) : fixed;
}

export function orientLabel(orient: KhipuLink["orient"]): string {
	if (orient === "reverse") return "reverse";
	if (orient === "undirected") return "undirected";
	return "forward";
}

export function tierLabel(tier: Tier): string {
	return tier === "full" ? "Full corpus" : "Open tier";
}

function num(value: unknown): number {
	return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function numOrNull(value: unknown): number | null {
	return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function str(value: unknown): string {
	return typeof value === "string" ? value : "";
}

function strOrNull(value: unknown): string | null {
	return typeof value === "string" ? value : null;
}

export function toObjects(
	cols: string[],
	rows: unknown[][],
): Record<string, unknown>[] {
	return rows.map((row) => {
		const record: Record<string, unknown> = {};
		for (let i = 0; i < cols.length; i++) record[cols[i]] = row[i];
		return record;
	});
}

export function parseIndex(index: AtlasIndex): IndexRecord[] {
	const cols = index.cols.length ? index.cols : [...INDEX_COLS];
	return index.rows.map((row) => {
		const record = toObjects(cols, [row])[0];
		return {
			id: str(record.id),
			prov: strOrNull(record.prov),
			museum: strOrNull(record.museum),
			prefix: strOrNull(record.prefix),
			archive: numOrNull(record.archive),
			utype: numOrNull(record.utype),
			n: num(record.n),
			nv: num(record.nv),
			flags: num(record.flags),
			disc: num(record.disc),
			photo: num(record.photo),
			links: num(record.links),
			src: num(record.src),
		};
	});
}

export function parseCords(khipu: Khipu): Cord[] {
	const cols = khipu.cords.cols;
	return khipu.cords.rows.map((row) => {
		const r = toObjects(cols, [row])[0];
		return {
			cid: str(r.cid),
			path: str(r.path) || str(r.cid),
			parent: strOrNull(r.parent),
			level: num(r.level),
			seq: num(r.seq),
			g: strOrNull(r.g),
			gord: num(r.gord),
			att: strOrNull(r.att),
			twist: strOrNull(r.twist),
			len: numOrNull(r.len),
			pos: numOrNull(r.pos),
			col_okr: strOrNull(r.col_okr),
			col_kfg: strOrNull(r.col_kfg),
			cstat: str(r.cstat),
			v: numOrNull(r.v),
			v_okr: numOrNull(r.v_okr),
			v_kfg: numOrNull(r.v_kfg),
			vstat: str(r.vstat),
		};
	});
}

export function parseKnots(khipu: Khipu): Knot[] {
	const cols = khipu.knots.cols;
	return khipu.knots.rows.map((row) => {
		const r = toObjects(cols, [row])[0];
		const src = r.src;
		return {
			cid: str(r.cid),
			type: strOrNull(r.type),
			turns: numOrNull(r.turns),
			pos_cm: numOrNull(r.pos_cm),
			src: typeof src === "string" ? src : num(src),
		};
	});
}

export function parseGroups(khipu: Khipu): GroupRow[] {
	return khipu.groups
		.filter(
			(group): group is GroupRow => Array.isArray(group) && group.length >= 6,
		)
		.map((group) => [
			str(group[0]),
			num(group[1]),
			num(group[2]),
			numOrNull(group[3]),
			numOrNull(group[4]),
			numOrNull(group[5]),
		]);
}

export function parseK8(khipu: Khipu): K8Result | null {
	if (!khipu.k8) return null;
	return {
		rho: num(khipu.k8.rho),
		p_khipu: num(khipu.k8.p_khipu),
		boundaries: khipu.k8.boundaries.map((boundary) => [
			str(boundary[0]),
			num(boundary[1]),
			num(boundary[2]),
			boundary[3] ? 1 : 0,
		]),
	};
}

export function parseFlags(khipu: Khipu): FlagRow[] {
	return khipu.flags
		.filter((flag): flag is FlagRow => Array.isArray(flag) && flag.length >= 4)
		.map((flag) => [
			str(flag[0]),
			str(flag[1]),
			flag[2] === "warn" || flag[2] === "error" ? flag[2] : "info",
			str(flag[3]),
		]);
}

export function parseDisc(khipu: Khipu): DiscRow[] {
	return khipu.disc
		.filter((disc): disc is DiscRow => Array.isArray(disc) && disc.length >= 5)
		.map((disc) => [
			str(disc[0]),
			str(disc[1]),
			disc[2] ?? null,
			disc[3] ?? null,
			str(disc[4]),
		]);
}

export function parseLinks(raw: unknown): KhipuLink[] {
	if (!Array.isArray(raw)) return [];
	return raw.map((entry) => {
		const link = entry as Partial<KhipuLink>;
		return {
			id: str(link.id),
			a: str(link.a),
			b: str(link.b),
			kind: (link.kind ?? "literature") as LinkKind,
			orient:
				link.orient === "reverse"
					? "reverse"
					: link.orient === "undirected"
						? "undirected"
						: "forward",
			score: numOrNull(link.score),
			p: numOrNull(link.p),
			q: numOrNull(link.q),
			p_fwer: numOrNull(link.p_fwer),
			cls: str(link.cls),
			pairs: Array.isArray(link.pairs)
				? link.pairs
						.filter(
							(pair): pair is [string, string, string] =>
								Array.isArray(pair) && pair.length >= 2,
						)
						.map((pair) => [str(pair[0]), str(pair[1]), str(pair[2] ?? "")])
				: [],
			citation: typeof link.citation === "string" ? link.citation : undefined,
			evidence: typeof link.evidence === "string" ? link.evidence : undefined,
		};
	});
}

export function parsePhotos(raw: unknown): Record<string, PhotoInfo> {
	if (!raw || typeof raw !== "object") return {};
	const out: Record<string, PhotoInfo> = {};
	for (const [id, value] of Object.entries(
		raw as Record<string, Partial<PhotoInfo>>,
	)) {
		out[id] = {
			accession: str(value.accession),
			credit: str(value.credit),
			license: str(value.license),
			license_url: str(value.license_url),
			image_url: str(value.image_url),
			source_url: str(value.source_url),
			width: num(value.width),
			height: num(value.height),
		};
	}
	return out;
}

const cache = new Map<string, Promise<unknown>>();

export function fetchJson<T>(path: string): Promise<T> {
	const cached = cache.get(path);
	if (cached) return cached as Promise<T>;
	const request = fetch(path, { headers: { accept: "application/json" } }).then(
		(response) => {
			if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
			return response.json() as Promise<T>;
		},
	);
	request.catch(() => cache.delete(path));
	cache.set(path, request);
	return request as Promise<T>;
}

export function loadMeta(): Promise<AtlasMeta> {
	return fetchJson<AtlasMeta>(`${DATA_BASE}/meta.json`);
}

export function loadIndex(): Promise<AtlasIndex> {
	return fetchJson<AtlasIndex>(`${DATA_BASE}/index.json`);
}

export function loadKhipu(id: string): Promise<Khipu> {
	return fetchJson<Khipu>(`${DATA_BASE}/k/${encodeURIComponent(id)}.json`);
}

export function loadLinks(): Promise<unknown> {
	return fetchJson<unknown>(`${DATA_BASE}/links.json`);
}

export async function loadPhotos(): Promise<Record<string, PhotoInfo>> {
	return parsePhotos(await fetchJson<unknown>(`${DATA_BASE}/photos.json`));
}

export function counterpart(
	link: KhipuLink,
	id: string,
): { other: string; side: "a" | "b" } | null {
	if (link.a === id) return { other: link.b, side: "a" };
	if (link.b === id) return { other: link.a, side: "b" };
	return null;
}

export function linkKindLabel(kind: LinkKind): string {
	if (kind === "k10a") return "K10a";
	if (kind === "k10b") return "K10b";
	if (kind === "alias") return "Alias";
	return "Literature";
}

export function severityRank(severity: Severity): number {
	return severity === "error" ? 3 : severity === "warn" ? 2 : 1;
}

export const DISC_KINDS = [
	"differ",
	"register_shift",
	"missing",
	"digit",
	"kfg_changelog",
	"other",
] as const;

export function isDiscDiff(kind: string): boolean {
	return (DISC_KINDS as readonly string[]).includes(kind);
}
