import {
	type AtlasIndex,
	type AtlasMeta,
	flagLabels,
	type IndexRecord,
	isHttpsUrl,
	type PhotoInfo,
	parseIndex,
	sourceNames,
	utypeLabels,
} from "./data";

export type SortKey = "id" | "n" | "disc" | "links";

export interface FilterState {
	q: string;
	prov: string;
	prefix: string;
	source: string;
	archive: string;
	utype: string;
	photo: boolean;
	disc: boolean;
	links: boolean;
	sort: SortKey;
}

export interface CorpusStats {
	khipus: number;
	cords: number;
	sources: number;
	photos: number;
	links: number;
	discrepancies: number;
	flags: number;
}

export interface FilterOptions {
	provenances: string[];
	prefixes: string[];
	archives: number[];
}

const SOURCE_BIT: Record<string, number> = { okr: 1, kfg: 2, kdb: 4, as19: 8 };
const SORTS: SortKey[] = ["id", "n", "disc", "links"];

export function defaultFilters(): FilterState {
	return {
		q: "",
		prov: "",
		prefix: "",
		source: "",
		archive: "",
		utype: "",
		photo: false,
		disc: false,
		links: false,
		sort: "id",
	};
}

export function readFilters(url: URL): FilterState {
	const params = url.searchParams;
	const sort = params.get("sort");
	return {
		q: params.get("q") ?? "",
		prov: params.get("prov") ?? "",
		prefix: params.get("prefix") ?? "",
		source: params.get("src") ?? "",
		archive: params.get("archive") ?? "",
		utype: params.get("utype") ?? "",
		photo: params.get("photo") === "1",
		disc: params.get("disc") === "1",
		links: params.get("links") === "1",
		sort: sort && SORTS.includes(sort as SortKey) ? (sort as SortKey) : "id",
	};
}

export function writeFilters(url: URL, state: FilterState): URL {
	const next = new URL(url.href);
	const set = (key: string, value: string) => {
		if (value) next.searchParams.set(key, value);
		else next.searchParams.delete(key);
	};
	set("q", state.q.trim());
	set("prov", state.prov);
	set("prefix", state.prefix);
	set("src", state.source);
	set("archive", state.archive);
	set("utype", state.utype);
	set("photo", state.photo ? "1" : "");
	set("disc", state.disc ? "1" : "");
	set("links", state.links ? "1" : "");
	set("sort", state.sort === "id" ? "" : state.sort);
	return next;
}

export function filterOptions(records: IndexRecord[]): FilterOptions {
	const provenances = [
		...new Set(
			records
				.map((record) => record.prov)
				.filter((value): value is string => !!value),
		),
	].sort();
	const prefixes = [
		...new Set(
			records
				.map((record) => record.prefix)
				.filter((value): value is string => !!value),
		),
	].sort();
	const archives = [
		...new Set(
			records
				.map((record) => record.archive)
				.filter((value): value is number => value != null),
		),
	].sort((a, b) => a - b);
	return { provenances, prefixes, archives };
}

export function searchText(
	record: IndexRecord,
	meta: AtlasMeta,
	aliases: string[] = [],
): string {
	return [
		record.id,
		record.prov ?? "",
		record.museum ?? "",
		record.prefix ?? "",
		record.archive == null ? "" : String(record.archive),
		...utypeLabels(record.utype, meta),
		...flagLabels(record.flags, meta),
		...aliases,
	]
		.join(" ")
		.toLowerCase();
}

export function matchesRecord(
	record: IndexRecord,
	state: FilterState,
): boolean {
	if (state.prov && record.prov !== state.prov) return false;
	if (state.prefix && record.prefix !== state.prefix) return false;
	if (state.source) {
		const bit = SOURCE_BIT[state.source];
		if (bit && (record.src & bit) === 0) return false;
	}
	if (state.archive === "none" && record.archive != null) return false;
	if (
		state.archive &&
		state.archive !== "none" &&
		record.archive !== Number(state.archive)
	)
		return false;
	if (state.utype) {
		const index = Number(state.utype);
		if (
			!Number.isFinite(index) ||
			(Number(record.utype ?? 0) & (1 << index)) === 0
		)
			return false;
	}
	if (state.photo && record.photo === 0) return false;
	if (state.disc && record.disc === 0) return false;
	if (state.links && record.links === 0) return false;
	if (state.q.trim()) {
		const haystack =
			`${record.id} ${record.prov ?? ""} ${record.museum ?? ""}`.toLowerCase();
		if (!haystack.includes(state.q.trim().toLowerCase())) return false;
	}
	return true;
}

export function sortRecords(
	records: IndexRecord[],
	sort: SortKey,
): IndexRecord[] {
	const sorted = [...records];
	sorted.sort((a, b) => {
		if (sort === "id") return a.id.localeCompare(b.id);
		const delta = (b[sort] as number) - (a[sort] as number);
		return delta === 0 ? a.id.localeCompare(b.id) : delta;
	});
	return sorted;
}

export function corpusStats(
	index: AtlasIndex,
	meta: AtlasMeta,
	links: unknown[],
	photos: Record<string, PhotoInfo>,
): CorpusStats {
	const records = parseIndex(index);
	const validPhotos = records.filter((record) => {
		const photo = photos[record.id];
		return (
			record.photo > 0 &&
			photo != null &&
			isHttpsUrl(photo.image_url) &&
			isHttpsUrl(photo.source_url) &&
			isHttpsUrl(photo.license_url)
		);
	}).length;
	return {
		khipus: records.length,
		cords: records.reduce((total, record) => total + record.n, 0),
		sources: meta.sources.length,
		photos: validPhotos,
		links: links.length,
		discrepancies: records.reduce((total, record) => total + record.disc, 0),
		flags: records.reduce(
			(total, record) => total + flagLabels(record.flags, meta).length,
			0,
		),
	};
}

export function filterRecords(
	records: IndexRecord[],
	state: FilterState,
	meta: AtlasMeta,
	aliases: Map<string, string[]> = new Map(),
): IndexRecord[] {
	const query = state.q.trim().toLowerCase();
	const base = query ? { ...state, q: "" } : state;
	return records.filter((record) => {
		if (!matchesRecord(record, base)) return false;
		if (!query) return true;
		return searchText(record, meta, aliases.get(record.id) ?? []).includes(
			query,
		);
	});
}

export function sourceLabels(bits: number): string[] {
	return sourceNames(bits);
}
