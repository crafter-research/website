import { fuzzyScore } from "@ui-sdk/core/text-match";

export type AtlasSort = "id" | "n" | "disc" | "links" | "names";
export type AtlasView = "grid" | "table";

export const ATLAS_SORTS: readonly AtlasSort[] = [
	"id",
	"n",
	"disc",
	"links",
	"names",
];
export const ATLAS_VIEWS: readonly AtlasView[] = ["grid", "table"];
export const PAGE_SIZE = 48;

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
	"inv",
	"names",
	"plen",
	"np",
	"nt",
	"ns",
	"nk",
	"ng",
] as const;

export interface AtlasEntry {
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
	names: string[];
	plen: number | null;
	np: number;
	nt: number;
	ns: number;
	nk: number;
	ng: number;
}

export interface AtlasFilters {
	prov: string;
	museum: string;
	prefix: string;
	src: string;
	utype: string;
	archive: string;
	photo: boolean;
	disc: boolean;
	links: boolean;
	top: boolean;
}

export interface AtlasQuery {
	query: string;
	view: AtlasView;
	sort: AtlasSort;
	page: number;
	filters: AtlasFilters;
}

export interface FacetValue {
	value: string;
	label: string;
	count: number;
}

export interface FacetCounts {
	prov: FacetValue[];
	museum: FacetValue[];
	prefix: FacetValue[];
	src: FacetValue[];
	utype: FacetValue[];
	archive: FacetValue[];
}

export const SOURCE_BITS: readonly (readonly [string, string, number])[] = [
	["okr", "OKR", 1],
	["kfg", "KFG", 2],
	["kdb", "KDB", 4],
	["as19", "AS1-AS9", 8],
];

export const UTYPE_LABELS: readonly string[] = [
	"Banded",
	"Seriated",
	"Anomalous",
	"Decimal",
	"Census",
	"Positional",
	"Summing",
	"Matching",
	"Large values",
];

function asString(value: unknown): string | null {
	return typeof value === "string" && value !== "" ? value : null;
}

function asNumber(value: unknown): number | null {
	return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function asCount(value: unknown): number {
	const number = asNumber(value);
	return number == null ? 0 : number;
}

function asNames(value: unknown): string[] {
	if (Array.isArray(value)) {
		return value.filter((entry): entry is string => typeof entry === "string");
	}
	if (typeof value === "string" && value !== "") {
		return value
			.split(/[;,]/)
			.map((entry) => entry.trim())
			.filter(Boolean);
	}
	return [];
}

export function normalizeEntry(row: unknown): AtlasEntry {
	const read = (name: string): unknown => {
		if (Array.isArray(row)) {
			const index = (INDEX_COLS as readonly string[]).indexOf(name);
			return index < 0 ? undefined : row[index];
		}
		if (row != null && typeof row === "object") {
			return (row as Record<string, unknown>)[name];
		}
		return undefined;
	};
	return {
		id: asString(read("id")) ?? "",
		prov: asString(read("prov")),
		museum: asString(read("museum")),
		prefix: asString(read("prefix")),
		archive: asNumber(read("archive")),
		utype: asNumber(read("utype")),
		n: asCount(read("n")),
		nv: asCount(read("nv")),
		flags: asCount(read("flags")),
		disc: asCount(read("disc")),
		photo: asCount(read("photo")),
		links: asCount(read("links")),
		src: asCount(read("src")),
		inv: asString(read("inv")) ?? "",
		names: asNames(read("names")),
		plen: asNumber(read("plen")),
		np: asCount(read("np")),
		nt: asCount(read("nt")),
		ns: asCount(read("ns")),
		nk: asCount(read("nk")),
		ng: asCount(read("ng")),
	};
}

export function normalizeEntries(rows: readonly unknown[]): AtlasEntry[] {
	return rows.map(normalizeEntry).filter((entry) => entry.id !== "");
}

export function defaultFilters(): AtlasFilters {
	return {
		prov: "",
		museum: "",
		prefix: "",
		src: "",
		utype: "",
		archive: "",
		photo: false,
		disc: false,
		links: false,
		top: false,
	};
}

export function defaultQuery(): AtlasQuery {
	return {
		query: "",
		view: "table",
		sort: "id",
		page: 1,
		filters: defaultFilters(),
	};
}

export function searchText(entry: AtlasEntry): string {
	return [
		entry.id,
		entry.inv,
		entry.names.join(" "),
		entry.prov ?? "",
		entry.museum ?? "",
		entry.prefix ?? "",
	]
		.join(" ")
		.trim();
}

export function matchEntry(entry: AtlasEntry, filters: AtlasFilters): boolean {
	if (filters.prov && entry.prov !== filters.prov) return false;
	if (filters.museum && entry.museum !== filters.museum) return false;
	if (filters.prefix && entry.prefix !== filters.prefix) return false;
	if (filters.src) {
		const bit = SOURCE_BITS.find(([key]) => key === filters.src)?.[2];
		if (bit == null || (entry.src & bit) === 0) return false;
	}
	if (filters.utype) {
		const index = Number(filters.utype);
		if (!Number.isInteger(index) || index < 0 || index >= UTYPE_LABELS.length) {
			return false;
		}
		if (((entry.utype ?? 0) & (1 << index)) === 0) return false;
	}
	if (filters.archive) {
		if (filters.archive === "none") {
			if (entry.archive != null) return false;
		} else if (entry.archive !== Number(filters.archive)) {
			return false;
		}
	}
	if (filters.photo && entry.photo === 0) return false;
	if (filters.disc && entry.disc === 0) return false;
	if (filters.links && entry.links === 0) return false;
	if (filters.top && entry.nt === 0) return false;
	return true;
}

export function scoreEntry(entry: AtlasEntry, query: string): number {
	if (query === "") return 1;
	const idScore = fuzzyScore(entry.id, query);
	const invScore = entry.inv ? fuzzyScore(entry.inv, query) : 0;
	let nameScore = 0;
	for (const name of entry.names) {
		nameScore = Math.max(nameScore, fuzzyScore(name, query));
	}
	const textScore = fuzzyScore(searchText(entry), query) * 0.75;
	return Math.max(idScore, invScore * 0.95, nameScore * 0.9, textScore);
}

export function filterEntries(
	entries: readonly AtlasEntry[],
	filters: AtlasFilters,
	query = "",
): AtlasEntry[] {
	const trimmed = query.trim();
	const matched = entries.filter((entry) => matchEntry(entry, filters));
	if (trimmed === "") return matched;
	return matched.filter((entry) => scoreEntry(entry, trimmed) > 0);
}

export function sortEntries(
	entries: readonly AtlasEntry[],
	sort: AtlasSort,
): AtlasEntry[] {
	const sorted = [...entries];
	sorted.sort((a, b) => {
		if (sort === "id") return a.id.localeCompare(b.id);
		if (sort === "names") {
			const left = a.names[0] ?? "";
			const right = b.names[0] ?? "";
			const delta = left.localeCompare(right);
			return delta === 0 ? a.id.localeCompare(b.id) : delta;
		}
		const left = sort === "n" ? a.n : sort === "disc" ? a.disc : a.links;
		const right = sort === "n" ? b.n : sort === "disc" ? b.disc : b.links;
		const delta = right - left;
		return delta === 0 ? a.id.localeCompare(b.id) : delta;
	});
	return sorted;
}

export function queryEntries(
	entries: readonly AtlasEntry[],
	state: AtlasQuery,
): AtlasEntry[] {
	const query = state.query.trim();
	const matched = filterEntries(entries, state.filters, state.query);
	if (query === "") return sortEntries(matched, state.sort);
	return matched
		.map((entry) => ({ entry, score: scoreEntry(entry, query) }))
		.sort((a, b) => b.score - a.score || a.entry.id.localeCompare(b.entry.id))
		.map((scored) => scored.entry);
}

export function pageCount(total: number, pageSize = PAGE_SIZE): number {
	return Math.max(1, Math.ceil(total / Math.max(1, pageSize)));
}

export function clampPage(
	page: number,
	total: number,
	pageSize = PAGE_SIZE,
): number {
	if (!Number.isFinite(page)) return 1;
	return Math.min(pageCount(total, pageSize), Math.max(1, Math.floor(page)));
}

export function pageSlice<T>(
	items: readonly T[],
	page: number,
	pageSize = PAGE_SIZE,
): T[] {
	const safe = Math.max(1, Math.floor(page));
	const start = (safe - 1) * pageSize;
	return items.slice(start, start + pageSize);
}

function facetValues(
	entries: readonly AtlasEntry[],
	select: (entry: AtlasEntry) => string | null,
	label: (value: string) => string,
): FacetValue[] {
	const counts = new Map<string, number>();
	for (const entry of entries) {
		const value = select(entry);
		if (value == null || value === "") continue;
		counts.set(value, (counts.get(value) ?? 0) + 1);
	}
	return [...counts.entries()]
		.map(([value, count]) => ({ value, label: label(value), count }))
		.sort((a, b) => a.label.localeCompare(b.label));
}

export function facetCounts(
	entries: readonly AtlasEntry[],
	filters: AtlasFilters,
	query = "",
): FacetCounts {
	const without = (key: keyof AtlasFilters): AtlasFilters => ({
		...filters,
		[key]: typeof filters[key] === "boolean" ? false : "",
	});
	const base = (key: keyof AtlasFilters) =>
		filterEntries(entries, without(key), query);

	return {
		prov: facetValues(
			base("prov"),
			(entry) => entry.prov,
			(value) => value,
		),
		museum: facetValues(
			base("museum"),
			(entry) => entry.museum,
			(value) => value,
		),
		prefix: facetValues(
			base("prefix"),
			(entry) => entry.prefix,
			(value) => value,
		),
		src: SOURCE_BITS.map(([key, label, bit]) => ({
			value: key,
			label,
			count: base("src").filter((entry) => (entry.src & bit) !== 0).length,
		})),
		utype: UTYPE_LABELS.map((label, index) => ({
			value: String(index),
			label,
			count: base("utype").filter(
				(entry) => ((entry.utype ?? 0) & (1 << index)) !== 0,
			).length,
		})),
		archive: facetValues(
			base("archive"),
			(entry) => (entry.archive == null ? "none" : String(entry.archive)),
			(value) => (value === "none" ? "Unarchived" : `Archive ${value}`),
		),
	};
}

export function readUrl(url: URL): AtlasQuery {
	const params = url.searchParams;
	const view = params.get("view");
	const sort = params.get("sort");
	const page = Number(params.get("page") ?? "1");
	const filters = defaultFilters();
	filters.prov = params.get("prov") ?? "";
	filters.museum = params.get("museum") ?? "";
	filters.prefix = params.get("prefix") ?? "";
	const source = params.get("src") ?? "";
	filters.src = SOURCE_BITS.some(([key]) => key === source) ? source : "";
	const utype = params.get("utype") ?? "";
	filters.utype = UTYPE_LABELS[Number(utype)] != null ? utype : "";
	const archive = params.get("archive") ?? "";
	filters.archive = archive === "none" || /^\d+$/.test(archive) ? archive : "";
	filters.photo = params.get("photo") === "1";
	filters.disc = params.get("disc") === "1";
	filters.links = params.get("links") === "1";
	filters.top = params.get("top") === "1";
	return {
		query: params.get("q") ?? "",
		view: ATLAS_VIEWS.includes(view as AtlasView)
			? (view as AtlasView)
			: "table",
		sort: ATLAS_SORTS.includes(sort as AtlasSort) ? (sort as AtlasSort) : "id",
		page: Number.isFinite(page) && page >= 1 ? Math.floor(page) : 1,
		filters,
	};
}

export function writeUrl(url: URL, state: AtlasQuery): URL {
	const next = new URL(url.href);
	const set = (key: string, value: string) => {
		if (value) next.searchParams.set(key, value);
		else next.searchParams.delete(key);
	};
	set("q", state.query.trim());
	set("view", state.view === "table" ? "" : state.view);
	set("sort", state.sort === "id" ? "" : state.sort);
	set("page", state.page > 1 ? String(state.page) : "");
	set("prov", state.filters.prov);
	set("museum", state.filters.museum);
	set("prefix", state.filters.prefix);
	set("src", state.filters.src);
	set("utype", state.filters.utype);
	set("archive", state.filters.archive);
	set("photo", state.filters.photo ? "1" : "");
	set("disc", state.filters.disc ? "1" : "");
	set("links", state.filters.links ? "1" : "");
	set("top", state.filters.top ? "1" : "");
	return next;
}

export function activeFilterCount(filters: AtlasFilters): number {
	let count = 0;
	if (filters.prov) count += 1;
	if (filters.museum) count += 1;
	if (filters.prefix) count += 1;
	if (filters.src) count += 1;
	if (filters.utype) count += 1;
	if (filters.archive) count += 1;
	if (filters.photo) count += 1;
	if (filters.disc) count += 1;
	if (filters.links) count += 1;
	if (filters.top) count += 1;
	return count;
}

export interface CorpusStats {
	khipus: number;
	cords: number;
	knots: number;
	tops: number;
	subsidiaries: number;
	photos: number;
	links: number;
	discrepancies: number;
}

export function corpusStats(entries: readonly AtlasEntry[]): CorpusStats {
	return entries.reduce<CorpusStats>(
		(stats, entry) => ({
			khipus: stats.khipus + 1,
			cords: stats.cords + entry.n,
			knots: stats.knots + (entry.nk || entry.nv),
			tops: stats.tops + entry.nt,
			subsidiaries: stats.subsidiaries + entry.ns,
			photos: stats.photos + (entry.photo > 0 ? 1 : 0),
			links: stats.links + entry.links,
			discrepancies: stats.discrepancies + entry.disc,
		}),
		{
			khipus: 0,
			cords: 0,
			knots: 0,
			tops: 0,
			subsidiaries: 0,
			photos: 0,
			links: 0,
			discrepancies: 0,
		},
	);
}
