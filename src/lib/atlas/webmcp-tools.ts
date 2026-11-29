import { fetchAudit, fetchIndex, fetchKhipu, fetchLinks } from "./data";
import {
	type AtlasFilters,
	clampPage,
	defaultFilters,
	normalizeEntries,
	queryEntries,
} from "./filters";

const KHIPU_ID = /^KH\d{4}$/;

export class ToolInputError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "ToolInputError";
	}
}

export interface ToolAnnotations {
	readOnlyHint: boolean;
	untrustedContentHint: boolean;
	consequentialHint: boolean;
}

export interface DomainTool {
	name: string;
	description: string;
	inputSchema: Record<string, unknown>;
	annotations: ToolAnnotations;
	run(args: unknown): Promise<unknown>;
}

const READ_ONLY: ToolAnnotations = {
	readOnlyHint: true,
	untrustedContentHint: true,
	consequentialHint: false,
};

function objectArgs(
	args: unknown,
	allowed: readonly string[],
): Record<string, unknown> {
	if (args == null) return {};
	if (typeof args !== "object" || Array.isArray(args)) {
		throw new ToolInputError("Arguments must be an object.");
	}
	const record = args as Record<string, unknown>;
	for (const key of Object.keys(record)) {
		if (!allowed.includes(key))
			throw new ToolInputError(`Unknown argument "${key}".`);
	}
	return record;
}

function stringArg(
	record: Record<string, unknown>,
	key: string,
): string | null {
	const value = record[key];
	if (value == null) return null;
	if (typeof value !== "string")
		throw new ToolInputError(`"${key}" must be a string.`);
	return value.trim() === "" ? null : value.trim();
}

function booleanArg(
	record: Record<string, unknown>,
	key: string,
): boolean | null {
	const value = record[key];
	if (value == null) return null;
	if (typeof value !== "boolean")
		throw new ToolInputError(`"${key}" must be a boolean.`);
	return value;
}

export function clampLimit(value: unknown, fallback = 20): number {
	if (value == null) return fallback;
	const number = typeof value === "number" ? value : Number(value);
	if (!Number.isFinite(number))
		throw new ToolInputError('"limit" must be a number.');
	return Math.min(50, Math.max(1, Math.floor(number)));
}

export function requireKhipuId(value: unknown): string {
	if (typeof value !== "string" || !KHIPU_ID.test(value.trim())) {
		throw new ToolInputError('"id" must look like KH0002.');
	}
	return value.trim();
}

function filtersFrom(record: Record<string, unknown>): AtlasFilters {
	const filters = defaultFilters();
	const prov = stringArg(record, "prov");
	const museum = stringArg(record, "museum");
	const prefix = stringArg(record, "prefix");
	const src = stringArg(record, "src");
	const utype = stringArg(record, "utype");
	const archive = stringArg(record, "archive");
	if (prov) filters.prov = prov;
	if (museum) filters.museum = museum;
	if (prefix) filters.prefix = prefix;
	if (src) filters.src = src;
	if (utype != null) {
		if (!/^\d+$/.test(utype))
			throw new ToolInputError('"utype" must be an index.');
		filters.utype = utype;
	}
	if (archive) filters.archive = archive;
	filters.photo = booleanArg(record, "photo") === true;
	filters.disc = booleanArg(record, "disc") === true;
	filters.links = booleanArg(record, "links") === true;
	filters.top = booleanArg(record, "top") === true;
	return filters;
}

const SEARCH_ARGS = [
	"query",
	"prov",
	"museum",
	"prefix",
	"src",
	"utype",
	"archive",
	"photo",
	"disc",
	"links",
	"top",
	"limit",
	"page",
] as const;

function entrySummary(entry: ReturnType<typeof normalizeEntries>[number]) {
	return {
		id: entry.id,
		provenance: entry.prov,
		museum: entry.museum,
		cords: entry.n,
		pendants: entry.np,
		subsidiaries: entry.ns,
		tops: entry.nt,
		knots: entry.nk,
		groups: entry.ng,
		primary_length_cm: entry.plen,
		discrepancies: entry.disc,
		links: entry.links,
		photos: entry.photo,
	};
}

export const crafterSiteMap: DomainTool = {
	name: "crafter_site_map",
	description:
		"Lists the public Crafter Research atlas pages and the shape of the open-tier khipu dataset.",
	inputSchema: {
		type: "object",
		properties: {},
		additionalProperties: false,
	},
	annotations: READ_ONLY,
	async run(args: unknown) {
		objectArgs(args, []);
		const entries = normalizeEntries(await fetchIndex());
		const cords = entries.reduce((total, entry) => total + entry.n, 0);
		return {
			site: "Crafter Research",
			pages: [
				{
					path: "/khipu",
					title: "Atlas catalog",
					description: "Grid and table views of every khipu.",
				},
				{
					path: "/khipu/KH0002",
					title: "Khipu detail",
					description: "Gravity-accurate cord layout.",
				},
				{
					path: "/khipu/compare",
					title: "Compare",
					description: "Aligned cords between two khipu.",
				},
				{
					path: "/khipu/audit",
					title: "Audit",
					description: "Discrepancies, flags and candidate links.",
				},
			],
			dataset: {
				khipus: entries.length,
				cords,
				tier: "open",
				sources: ["OKR", "KFG", "KDB", "AS1-AS9"],
			},
			notes: [
				"Positions and lengths are museum measurements; unrecorded values are marked, never invented.",
				"Candidate links are statistical, not historical claims.",
			],
		};
	},
};

export const crafterAtlasSearch: DomainTool = {
	name: "crafter_atlas_search",
	description:
		"Searches the open-tier khipu index by id, investigator number, names, provenance or museum. Read only.",
	inputSchema: {
		type: "object",
		properties: {
			query: {
				type: "string",
				description: "Fuzzy text, like KH0128, AS114 or Berlin.",
			},
			prov: { type: "string" },
			museum: { type: "string" },
			prefix: { type: "string" },
			src: { type: "string", enum: ["okr", "kfg", "kdb", "as19"] },
			utype: { type: "string" },
			archive: { type: "string" },
			photo: { type: "boolean" },
			disc: { type: "boolean" },
			links: { type: "boolean" },
			top: { type: "boolean" },
			page: { type: "number", minimum: 1 },
			limit: { type: "number", minimum: 1, maximum: 50 },
		},
		additionalProperties: false,
	},
	annotations: READ_ONLY,
	async run(args: unknown) {
		const record = objectArgs(args, SEARCH_ARGS);
		const query = stringArg(record, "query") ?? "";
		const limit = clampLimit(record.limit);
		const filters = filtersFrom(record);
		const entries = normalizeEntries(await fetchIndex());
		const matched = queryEntries(entries, {
			query,
			view: "table",
			sort: "id",
			page: 1,
			filters,
		});
		const page = clampPage(Number(record.page ?? 1), matched.length, limit);
		const start = (page - 1) * limit;
		return {
			query,
			filters,
			total: matched.length,
			page,
			returned: matched.slice(start, start + limit).map(entrySummary),
			note: "Open-tier collection only. Lengths and positions come from museum records.",
		};
	},
};

export const crafterAtlasKhipu: DomainTool = {
	name: "crafter_atlas_khipu",
	description:
		"Returns one khipu with its measured cords, knots and discrepancies. Read only, cords capped at 400.",
	inputSchema: {
		type: "object",
		properties: {
			id: { type: "string", pattern: "^KH\\d{4}$" },
		},
		required: ["id"],
		additionalProperties: false,
	},
	annotations: READ_ONLY,
	async run(args: unknown) {
		const record = objectArgs(args, ["id"]);
		const id = requireKhipuId(record.id);
		const khipu = await fetchKhipu(id);
		const cords = khipu.cords.slice(0, 400).map((cord) => ({
			cid: cord.cid,
			path: cord.path,
			parent: cord.parent,
			kind: cord.kind,
			level: cord.level,
			length_cm: cord.len,
			position_cm: cord.pos,
			group: cord.g,
			color_okr: cord.col_okr,
			color_kfg: cord.col_kfg,
			value: cord.v,
			color_status: cord.cstat,
			value_status: cord.vstat,
		}));
		return {
			id: khipu.id,
			primary: khipu.primary,
			meta: khipu.meta,
			groups: khipu.groups,
			cord_count: khipu.cords.length,
			cords,
			cords_truncated: khipu.cords.length > cords.length,
			knot_count: khipu.knots.length,
			flags: khipu.flags,
			discrepancies: khipu.disc,
			note:
				cords.length < khipu.cords.length
					? `Only the first ${cords.length} cords are listed here.`
					: "Values are transcribed museum records, not interpretations.",
		};
	},
};

export const crafterAtlasLinks: DomainTool = {
	name: "crafter_atlas_links",
	description:
		"Lists candidate or literature links for a khipu with honest labels, test names and FWER p-values. Read only.",
	inputSchema: {
		type: "object",
		properties: {
			id: { type: "string", pattern: "^KH\\d{4}$" },
			limit: { type: "number", minimum: 1, maximum: 50 },
		},
		additionalProperties: false,
	},
	annotations: READ_ONLY,
	async run(args: unknown) {
		const record = objectArgs(args, ["id", "limit"]);
		const limit = clampLimit(record.limit);
		const id = record.id == null ? null : requireKhipuId(record.id);
		const links = await fetchLinks();
		const selected = (
			id == null
				? links
				: links.filter((link) => link.a === id || link.b === id)
		)
			.slice(0, limit)
			.map((link) => ({
				id: link.id,
				a: link.a,
				b: link.b,
				kind: link.kind,
				label: link.label,
				test: link.test,
				z: link.z,
				p_fwer: link.p_fwer,
				class: link.cls,
				note: link.note ?? null,
				pairs: link.pairs.slice(0, 20),
			}));
		return {
			requested: id,
			returned: selected,
			count: selected.length,
			provenance:
				"Labels are lead, control, candidate, exploratory, literature or alias. Tests name the statistic used. p_fwer is the family-wise error rate corrected p-value; no q-values are published.",
		};
	},
};

export const crafterAtlasAudit: DomainTool = {
	name: "crafter_atlas_audit",
	description:
		"Returns open-tier audit rows: OKR/KFG discrepancies, data flags or link rows. Read only.",
	inputSchema: {
		type: "object",
		properties: {
			type: { type: "string", enum: ["disc", "flags", "links"] },
			khipu: { type: "string", pattern: "^KH\\d{4}$" },
			limit: { type: "number", minimum: 1, maximum: 50 },
		},
		additionalProperties: false,
	},
	annotations: READ_ONLY,
	async run(args: unknown) {
		const record = objectArgs(args, ["type", "khipu", "limit"]);
		const type = stringArg(record, "type") ?? "disc";
		if (type !== "disc" && type !== "flags" && type !== "links") {
			throw new ToolInputError('"type" must be disc, flags or links.');
		}
		const khipu = record.khipu == null ? null : requireKhipuId(record.khipu);
		const limit = clampLimit(record.limit);
		if (type === "links") {
			const links = await fetchLinks();
			const rows = links
				.filter((link) => khipu == null || link.a === khipu || link.b === khipu)
				.slice(0, limit)
				.map((link) => ({
					pair: `${link.a} ⇄ ${link.b}`,
					label: link.label,
					test: link.test,
					z: link.z,
					p_fwer: link.p_fwer,
					note: link.note ?? null,
				}));
			return {
				type,
				khipu,
				rows,
				note: "Candidate rows are statistical associations, not historical claims.",
			};
		}
		const audit = await fetchAudit();
		if (type === "flags") {
			const rows = audit.flags
				.filter((entry) => khipu == null || entry.kid === khipu)
				.slice(0, limit);
			return { type, khipu, rows, total: audit.flags.length };
		}
		const rows = audit.disc
			.filter((entry) => khipu == null || entry.kid === khipu)
			.slice(0, limit);
		return { type, khipu, rows, total: audit.disc.length };
	},
};

export const DOMAIN_TOOLS: readonly DomainTool[] = [
	crafterSiteMap,
	crafterAtlasSearch,
	crafterAtlasKhipu,
	crafterAtlasLinks,
	crafterAtlasAudit,
];

export function findDomainTool(name: string): DomainTool | null {
	return DOMAIN_TOOLS.find((tool) => tool.name === name) ?? null;
}

export function toolNames(): string[] {
	return DOMAIN_TOOLS.map((tool) => tool.name);
}
