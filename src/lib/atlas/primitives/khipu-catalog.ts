import {
	createChange,
	createVirtualizer,
	css,
	definePrimitive,
} from "@ui-sdk/core";
import { fetchIndex, fetchMeta, fetchThumbs } from "../data";
import {
	ATLAS_SORTS,
	ATLAS_VIEWS,
	type AtlasEntry,
	type AtlasFilters,
	type AtlasSort,
	type AtlasView,
	activeFilterCount,
	clampPage,
	corpusStats,
	defaultFilters,
	normalizeEntry,
	pageCount,
	pageSlice,
	queryEntries,
	readUrl,
	writeUrl,
} from "../filters";
import { decodeThumb, renderThumbSvg, type ThumbRow } from "../thumb";

export interface CatalogOptions {
	query?: string;
	view?: string;
	sort?: string;
	page?: number;
	prov?: string;
	museum?: string;
	prefix?: string;
	src?: string;
	utype?: string;
	archive?: string;
	photo?: boolean;
	disc?: boolean;
	links?: boolean;
	top?: boolean;
	debug?: boolean;
	onQueryChange?: (value: string, details: { reason: string }) => void;
	onViewChange?: (value: string, details: { reason: string }) => void;
	onSortChange?: (value: string, details: { reason: string }) => void;
	onPageChange?: (value: number, details: { reason: string }) => void;
}

interface CatalogState {
	query: string;
	view: AtlasView;
	sort: AtlasSort;
	page: number;
	filters: AtlasFilters;
	total: number;
	count: number;
	pages: number;
	status: "idle" | "loading" | "ready" | "error";
	message: string;
}

export interface CatalogApi {
	load(): Promise<void>;
	setQuery(value: unknown): boolean;
	setView(value: unknown): boolean;
	setSort(value: unknown): boolean;
	setPage(value: unknown): boolean;
	setFilter(facet: unknown, value: unknown): boolean;
	clearFilters(): boolean;
	attachResults(el: HTMLElement): () => void;
	attachCount(el: HTMLElement): () => void;
	attachPagination(el: HTMLElement): () => void;
	entry(id: string): AtlasEntry | undefined;
	snapshot(): { total: number; count: number; page: number; pages: number };
}

function filtersFromOptions(options: CatalogOptions): AtlasFilters {
	return {
		prov: options.prov ?? "",
		museum: options.museum ?? "",
		prefix: options.prefix ?? "",
		src: options.src ?? "",
		utype: options.utype ?? "",
		archive: options.archive ?? "",
		photo: options.photo === true,
		disc: options.disc === true,
		links: options.links === true,
		top: options.top === true,
	};
}

const FILTER_FIELDS: readonly (keyof AtlasFilters)[] = [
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
];

export const khipuCatalog = definePrimitive({
	name: "khipu-catalog",
	options: {
		query: "string",
		view: "string",
		sort: "string",
		page: "number",
		prov: "string",
		museum: "string",
		prefix: "string",
		src: "string",
		utype: "string",
		archive: "string",
		photo: "boolean",
		disc: "boolean",
		links: "boolean",
		top: "boolean",
		onQueryChange: "callback",
		onViewChange: "callback",
		onSortChange: "callback",
		onPageChange: "callback",
	},
	state: (options: CatalogOptions): CatalogState => ({
		query: options.query ?? "",
		view: ATLAS_VIEWS.includes(options.view as AtlasView)
			? (options.view as AtlasView)
			: "table",
		sort: ATLAS_SORTS.includes(options.sort as AtlasSort)
			? (options.sort as AtlasSort)
			: "id",
		page:
			typeof options.page === "number" && options.page >= 1 ? options.page : 1,
		filters: filtersFromOptions(options),
		total: 0,
		count: 0,
		pages: 1,
		status: "idle",
		message: "Loading catalog",
	}),
	live: [],
	controlled: ["query", "view", "sort", "page"],
	sync: (options: CatalogOptions): Partial<CatalogState> => {
		const next: Partial<CatalogState> = {};
		if (typeof options.query === "string") next.query = options.query;
		if (ATLAS_VIEWS.includes(options.view as AtlasView))
			next.view = options.view as AtlasView;
		if (ATLAS_SORTS.includes(options.sort as AtlasSort))
			next.sort = options.sort as AtlasSort;
		if (typeof options.page === "number" && options.page >= 1)
			next.page = Math.floor(options.page);
		next.filters = { ...filtersFromOptions(options) };
		return next;
	},
	api: (context): CatalogApi => {
		const change = createChange(context);
		const state = () => context.store.get();
		let entries: AtlasEntry[] = [];
		let filtered: AtlasEntry[] = [];
		let thumbs = new Map<string, ThumbRow>();
		let palette: Record<string, string> = {};
		let resultsEl: HTMLElement | null = null;
		let countEl: HTMLElement | null = null;
		let paginationEl: HTMLElement | null = null;
		let tableCleanup: (() => void) | null = null;
		let loading: Promise<void> | null = null;
		let wroteUrl = false;
		let lastPagination = "";
		let lastResults = "";

		const writeUrlState = () => {
			if (typeof window === "undefined") return;
			const current = state();
			const next = writeUrl(new URL(window.location.href), {
				query: current.query,
				view: current.view,
				sort: current.sort,
				page: current.page,
				filters: current.filters,
			});
			if (!wroteUrl) {
				wroteUrl = true;
				return;
			}
			window.history.replaceState(window.history.state, "", next.toString());
		};

		const applyUrl = () => {
			if (typeof window === "undefined") return;
			const initial = readUrl(new URL(window.location.href));
			if (initial.query !== "")
				change("query", initial.query, { reason: "url" });
			if (initial.view !== "table")
				change("view", initial.view, { reason: "url" });
			if (initial.sort !== "id")
				change("sort", initial.sort, { reason: "url" });
			if (initial.page !== 1) change("page", initial.page, { reason: "url" });
			change("filters", initial.filters, { reason: "url" });
		};

		const renderPagination = () => {
			const host = paginationEl;
			const current = state();
			const signature = `${current.pages}:${current.page}`;
			if (host == null) {
				lastPagination = "";
				return;
			}
			if (signature === lastPagination) return;
			lastPagination = signature;
			host.textContent = "";
			if (current.pages <= 1) return;
			const pagination = document.createElement(
				"ui-pagination",
			) as HTMLElement & {
				page?: number;
				pageCount?: number;
			};
			pagination.setAttribute("aria-label", "Catalog pages");
			pagination.pageCount = current.pages;
			const list = document.createElement("ui-pagination-list");
			const previous = document.createElement("ui-pagination-item");
			const previousStep = document.createElement("ui-pagination-previous");
			const previousButton = document.createElement("button");
			previousButton.type = "button";
			previousButton.textContent = "Previous";
			previousStep.appendChild(previousButton);
			previous.appendChild(previousStep);
			const template = document.createElement("template");
			const item = document.createElement("ui-pagination-item");
			const link = document.createElement("ui-pagination-link");
			const linkButton = document.createElement("button");
			linkButton.type = "button";
			link.appendChild(linkButton);
			item.appendChild(link);
			template.content.appendChild(item);
			const next = document.createElement("ui-pagination-item");
			const nextStep = document.createElement("ui-pagination-next");
			const nextButton = document.createElement("button");
			nextButton.type = "button";
			nextButton.textContent = "Next";
			nextStep.appendChild(nextButton);
			next.appendChild(nextStep);
			list.append(previous, template, next);
			pagination.appendChild(list);
			pagination.addEventListener("pagechange", (event) => {
				const value = (event as CustomEvent<{ value?: number }>).detail?.value;
				if (typeof value === "number") setPage(value);
			});
			pagination.page = current.page;
			host.appendChild(pagination);
		};

		const render = () => {
			const current = state();
			renderPagination();
			if (countEl) {
				countEl.textContent =
					current.status === "ready"
						? `${current.count} of ${current.total} khipu · page ${current.page} of ${current.pages}`
						: current.message;
			}
			if (resultsEl == null) return;
			const signature = [
				current.view,
				current.page,
				current.sort,
				current.query,
				current.count,
				current.status,
				JSON.stringify(current.filters),
			].join("|");
			if (signature === lastResults) return;
			lastResults = signature;
			if (current.view === "grid") {
				tableCleanup?.();
				tableCleanup = null;
				renderGrid(
					resultsEl,
					pageSlice(filtered, current.page),
					thumbs,
					palette,
				);
			} else {
				tableCleanup?.();
				tableCleanup = renderTable(resultsEl, filtered, thumbs, palette);
			}
		};

		const recompute = (reason: string) => {
			const current = state();
			filtered = queryEntries(entries, current);
			const pages = pageCount(filtered.length);
			const page = clampPage(current.page, filtered.length);
			change("total", entries.length, { reason });
			change("count", filtered.length, { reason });
			change("pages", pages, { reason });
			if (page !== current.page) change("page", page, { reason: "page-clamp" });
			change(
				"message",
				`${filtered.length} of ${entries.length} khipu · ${activeFilterCount(current.filters)} filters`,
				{ reason },
			);
			change("status", "ready", { reason });
			writeUrlState();
			render();
		};

		const load = (): Promise<void> => {
			if (entries.length > 0) {
				recompute("reuse");
				return Promise.resolve();
			}
			if (loading != null) return loading;
			change("status", "loading", { reason: "load" });
			change("message", "Loading the open-tier index", { reason: "load" });
			loading = (async () => {
				try {
					const [index, thumbRows, meta] = await Promise.all([
						fetchIndex(),
						fetchThumbs(),
						fetchMeta(),
					]);
					entries = index
						.map((entry) => normalizeEntry(entry))
						.filter((entry) => entry.id !== "");
					thumbs = new Map(thumbRows.map((row) => [row.id, row]));
					palette = meta?.palette ?? {};
					const stats = corpusStats(entries);
					change("message", `${stats.khipus} khipu · ${stats.cords} cords`, {
						reason: "load",
					});
					recompute("load");
				} catch (error) {
					change("status", "error", { reason: "load" });
					change(
						"message",
						error instanceof Error
							? error.message
							: "Could not load the catalog",
						{ reason: "load" },
					);
					render();
				} finally {
					loading = null;
				}
			})();
			return loading;
		};

		const setQuery = (value: unknown): boolean => {
			if (typeof value !== "string") {
				change("message", "setQuery expects text", { reason: "validate" });
				return false;
			}
			if (!change("query", value, { reason: "set-query" })) return false;
			change("page", 1, { reason: "set-query" });
			recompute("set-query");
			return true;
		};

		const setView = (value: unknown): boolean => {
			if (
				typeof value !== "string" ||
				!(ATLAS_VIEWS as readonly string[]).includes(value)
			) {
				change(
					"message",
					`Unknown view "${String(value)}": use grid or table`,
					{ reason: "validate" },
				);
				return false;
			}
			if (!change("view", value as AtlasView, { reason: "set-view" }))
				return false;
			render();
			return true;
		};

		const setSort = (value: unknown): boolean => {
			if (
				typeof value !== "string" ||
				!(ATLAS_SORTS as readonly string[]).includes(value)
			) {
				change("message", `Unknown sort "${String(value)}"`, {
					reason: "validate",
				});
				return false;
			}
			if (!change("sort", value as AtlasSort, { reason: "set-sort" }))
				return false;
			recompute("set-sort");
			return true;
		};

		const setPage = (value: unknown): boolean => {
			const page = typeof value === "number" ? value : Number(value);
			if (!Number.isFinite(page)) {
				change("message", "setPage expects a number", { reason: "validate" });
				return false;
			}
			const next = clampPage(page, filtered.length);
			if (!change("page", next, { reason: "set-page" })) return false;
			render();
			return true;
		};

		const setFilter = (facet: unknown, value: unknown): boolean => {
			if (
				typeof facet !== "string" ||
				!(FILTER_FIELDS as readonly string[]).includes(facet)
			) {
				change("message", `Unknown facet "${String(facet)}"`, {
					reason: "validate",
				});
				return false;
			}
			const key = facet as keyof AtlasFilters;
			const filters = { ...state().filters };
			const writable = filters as unknown as Record<string, string | boolean>;
			if (typeof filters[key] === "boolean") {
				writable[key] =
					value === true || value === "true" || value === "1" || value === 1;
			} else if (key === "utype" && value != null && String(value) !== "") {
				const index = Number(value);
				if (!Number.isInteger(index) || index < 0) {
					change("message", `Unknown utype "${String(value)}"`, {
						reason: "validate",
					});
					return false;
				}
				filters.utype = String(index);
			} else {
				writable[key] = value == null ? "" : String(value);
			}
			change("filters", filters, { reason: "set-filter" });
			change("page", 1, { reason: "set-filter" });
			recompute("set-filter");
			return true;
		};

		const clearFilters = (): boolean => {
			change("filters", defaultFilters(), { reason: "clear-filters" });
			change("query", "", { reason: "clear-filters" });
			change("page", 1, { reason: "clear-filters" });
			recompute("clear-filters");
			return true;
		};

		context.store.subscribe(() => {
			if (state().status === "ready") render();
		});

		// #region-render

		return {
			load,
			setQuery,
			setView,
			setSort,
			setPage,
			setFilter,
			clearFilters,
			attachResults: (el: HTMLElement) => {
				resultsEl = el;
				lastResults = "";
				lastPagination = "";
				applyUrl();
				render();
				void load();
				return () => {
					tableCleanup?.();
					tableCleanup = null;
					resultsEl = null;
					lastResults = "";
				};
			},
			attachCount: (el: HTMLElement) => {
				countEl = el;
				render();
				return () => {
					countEl = null;
				};
			},
			attachPagination: (el: HTMLElement) => {
				paginationEl = el;
				lastPagination = "";
				renderPagination();
				return () => {
					paginationEl = null;
				};
			},
			entry: (id: string) => entries.find((entry) => entry.id === id),
			snapshot: () => {
				const current = state();
				return {
					total: current.total,
					count: current.count,
					page: current.page,
					pages: current.pages,
				};
			},
		};
	},
	slots: (slot) => ({
		root: slot({
			attrs: (state) => ({
				"data-view": state.view,
				"data-status": state.status,
				"data-count": String(state.count),
			}),
		}),
		results: slot({
			attrs: () => ({ style: css({ display: "block", position: "relative" }) }),
			bind: (el, part) => part.api.attachResults(el),
		}),
		pagination: slot({
			attrs: () => ({ style: css({ display: "block" }) }),
			bind: (el, part) => part.api.attachPagination(el),
		}),
		count: slot({
			role: "status",
			attrs: () => ({
				style: css({
					display: "block",
					"font-variant-numeric": "tabular-nums",
				}),
			}),
			bind: (el, part) => part.api.attachCount(el),
		}),
		empty: slot({
			attrs: (state) => ({
				hidden: state.count === 0 && state.status === "ready" ? undefined : "",
				style: css({
					display:
						state.count === 0 && state.status === "ready" ? "block" : "none",
				}),
			}),
		}),
	}),
});

function telemetry(entry: AtlasEntry): string {
	const parts = [`${entry.n} cords`];
	if (entry.disc > 0) parts.push(`Δ ${entry.disc}`);
	if (entry.links > 0) parts.push(`⇄ ${entry.links}`);
	if (entry.nt > 0) parts.push(`▲ ${entry.nt}`);
	if (entry.photo > 0) parts.push("photo");
	return parts.join(" · ");
}

function thumbFor(entry: AtlasEntry, thumbs: Map<string, ThumbRow>) {
	const row = thumbs.get(entry.id);
	if (row == null) {
		return decodeThumb({
			id: entry.id,
			maxlen: null,
			plen: null,
			pal: [],
			b: "",
		});
	}
	return decodeThumb(row);
}

function span(text: string, className?: string): HTMLSpanElement {
	const node = document.createElement("span");
	if (className) node.className = className;
	node.textContent = text;
	return node;
}

export function renderGrid(
	host: HTMLElement,
	rows: readonly AtlasEntry[],
	thumbs: Map<string, ThumbRow>,
	palette: Record<string, string>,
): void {
	host.textContent = "";
	const grid = document.createElement("div");
	grid.className = "atl-grid";
	grid.setAttribute("role", "list");
	Object.assign(grid.style, {
		display: "grid",
		gridTemplateColumns: "repeat(auto-fill, minmax(11rem, 1fr))",
		gap: "0.75rem",
	});
	for (const entry of rows) {
		const card = document.createElement("a");
		card.className = "atl-card";
		card.href = `/khipu/${entry.id}`;
		card.setAttribute("role", "listitem");
		Object.assign(card.style, {
			display: "block",
			padding: "0.5rem",
			border: "1px solid var(--atl-hair, rgba(207,231,210,0.18))",
			borderRadius: "0.5rem",
			textDecoration: "none",
			color: "inherit",
		});
		card.appendChild(
			renderThumbSvg(thumbFor(entry, thumbs), palette, {
				width: 222,
				height: 92,
				variant: "card",
			}),
		);
		const title = span(
			`${entry.id} · ${entry.prov ?? "Unknown"}`,
			"atl-card__id",
		);
		title.style.display = "block";
		title.style.fontWeight = "600";
		const meta = span(telemetry(entry), "atl-card__meta");
		meta.style.display = "block";
		meta.style.fontSize = "0.7rem";
		meta.style.opacity = "0.72";
		card.append(title, meta);
		grid.appendChild(card);
	}
	host.appendChild(grid);
}

interface LedgerColumn {
	key: string;
	label: string;
	title: string;
	width: string;
	numeric?: boolean;
}

const LEDGER: readonly LedgerColumn[] = [
	{ key: "id", label: "Khipu", title: "Catalog id", width: "6rem" },
	{ key: "inv", label: "Inv.", title: "Investigator number", width: "7rem" },
	{
		key: "prov",
		label: "Provenance",
		title: "Recorded provenance",
		width: "minmax(6rem, 1fr)",
	},
	{
		key: "museum",
		label: "Museum",
		title: "Holding museum",
		width: "minmax(6rem, 1.1fr)",
	},
	{
		key: "seq",
		label: "Sequence",
		title: "Analytical cord sequence",
		width: "6.5rem",
	},
	{
		key: "pts",
		label: "P/T/S",
		title: "Pendants / top cords / subsidiaries",
		width: "4.5rem",
		numeric: true,
	},
	{
		key: "nk",
		label: "Knots",
		title: "Recorded knots",
		width: "3.5rem",
		numeric: true,
	},
	{
		key: "cm",
		label: "Primary",
		title: "Primary cord length in cm",
		width: "4rem",
		numeric: true,
	},
	{
		key: "disc",
		label: "Δ",
		title: "OKR / KFG discrepancies",
		width: "2.5rem",
		numeric: true,
	},
	{
		key: "links",
		label: "⇄",
		title: "Candidate or literature links",
		width: "2.5rem",
		numeric: true,
	},
	{
		key: "photo",
		label: "Photo",
		title: "Archive photographs",
		width: "3rem",
		numeric: true,
	},
	{
		key: "src",
		label: "Sources",
		title: "Source registers for this khipu",
		width: "4.5rem",
	},
];

const LEDGER_TEMPLATE = LEDGER.map((column) => column.width).join(" ");
const LEDGER_MIN_WIDTH = "62rem";

function sourceList(entry: AtlasEntry): string {
	const names: string[] = [];
	if ((entry.src & 1) !== 0) names.push("OKR");
	if ((entry.src & 2) !== 0) names.push("KFG");
	if ((entry.src & 4) !== 0) names.push("KDB");
	if ((entry.src & 8) !== 0) names.push("AS");
	return names.length > 0 ? names.join("+") : "–";
}

function ledgerCell(
	entry: AtlasEntry,
	column: LedgerColumn,
	thumbs: Map<string, ThumbRow>,
	palette: Record<string, string>,
): HTMLElement {
	if (column.key === "seq") {
		const cell = document.createElement("span");
		cell.className = "atl-table__cell atl-table__cell--seq";
		cell.appendChild(
			renderThumbSvg(thumbFor(entry, thumbs), palette, {
				width: 96,
				height: 24,
				variant: "row",
			}),
		);
		return cell;
	}
	let text = "";
	if (column.key === "id") text = entry.id;
	else if (column.key === "inv") text = entry.inv || "–";
	else if (column.key === "prov") text = entry.prov ?? "Unknown";
	else if (column.key === "museum") text = entry.museum ?? "Unknown";
	else if (column.key === "pts") text = `${entry.np}/${entry.nt}/${entry.ns}`;
	else if (column.key === "nk") text = String(entry.nk);
	else if (column.key === "cm")
		text = entry.plen == null ? "–" : entry.plen.toFixed(1);
	else if (column.key === "disc") text = String(entry.disc);
	else if (column.key === "links") text = String(entry.links);
	else if (column.key === "photo")
		text = entry.photo > 0 ? String(entry.photo) : "–";
	else if (column.key === "src") text = sourceList(entry);
	const cell = span(text, `atl-table__cell atl-table__cell--${column.key}`);
	if (column.numeric) cell.style.textAlign = "right";
	cell.style.fontVariantNumeric = "tabular-nums";
	cell.style.whiteSpace = "nowrap";
	cell.style.overflow = "hidden";
	cell.style.textOverflow = "ellipsis";
	cell.title = text;
	return cell;
}

export function renderTable(
	host: HTMLElement,
	rows: readonly AtlasEntry[],
	thumbs: Map<string, ThumbRow>,
	palette: Record<string, string>,
): () => void {
	host.textContent = "";
	const wrapper = document.createElement("div");
	wrapper.className = "atl-table";
	wrapper.setAttribute("role", "table");
	wrapper.setAttribute("aria-rowcount", String(rows.length + 1));
	wrapper.setAttribute("aria-colcount", String(LEDGER.length));
	Object.assign(wrapper.style, {
		display: "block",
		minWidth: LEDGER_MIN_WIDTH,
		fontSize: "0.74rem",
	});

	const header = document.createElement("div");
	header.className = "atl-table__header";
	header.setAttribute("role", "row");
	Object.assign(header.style, {
		display: "grid",
		gridTemplateColumns: LEDGER_TEMPLATE,
		gap: "0.5rem",
		padding: "0.35rem 0.5rem",
		position: "sticky",
		top: "0",
		zIndex: "1",
		background: "var(--atl-bg, #07100d)",
		borderBottom: "1px solid var(--atl-hair, rgba(207,231,210,0.18))",
		fontSize: "0.66rem",
		letterSpacing: "0.06em",
		textTransform: "uppercase",
	});
	for (const column of LEDGER) {
		const cell = span(column.label, "atl-table__head");
		cell.setAttribute("role", "columnheader");
		cell.title = column.title;
		cell.style.opacity = "0.72";
		if (column.numeric) cell.style.textAlign = "right";
		cell.style.whiteSpace = "nowrap";
		header.appendChild(cell);
	}

	const scroller = document.createElement("div");
	scroller.className = "atl-table__scroll";
	scroller.setAttribute("role", "rowgroup");
	Object.assign(scroller.style, {
		position: "relative",
		overflow: "auto",
		height: "min(68vh, 34rem)",
	});
	const sizer = document.createElement("div");
	Object.assign(sizer.style, { position: "relative", height: "0" });
	scroller.appendChild(sizer);

	const virtualizer = createVirtualizer({
		count: () => rows.length,
		estimate: () => 36,
		key: (index) => rows[index]?.id ?? String(index),
		overscan: 6,
	});

	const draw = () => {
		sizer.textContent = "";
		sizer.style.height = `${virtualizer.size()}px`;
		for (const item of virtualizer.items()) {
			const entry = rows[item.index];
			if (entry == null) continue;
			const row = document.createElement("a");
			row.className = "atl-table__row";
			row.href = `/khipu/${entry.id}`;
			row.setAttribute("role", "row");
			row.setAttribute("aria-rowindex", String(item.index + 2));
			row.dataset.id = entry.id;
			Object.assign(row.style, {
				position: "absolute",
				left: "0",
				right: "0",
				top: `${item.start}px`,
				height: `${item.size}px`,
				display: "grid",
				gridTemplateColumns: LEDGER_TEMPLATE,
				gap: "0.5rem",
				alignItems: "center",
				padding: "0 0.5rem",
				textDecoration: "none",
				color: "inherit",
				borderBottom: "1px solid var(--atl-hair, rgba(207,231,210,0.08))",
			});
			row.addEventListener("pointerenter", () => {
				row.style.background = "var(--atl-panel, rgba(15,28,23,0.7))";
			});
			row.addEventListener("pointerleave", () => {
				row.style.background = "transparent";
			});
			for (const column of LEDGER) {
				row.appendChild(ledgerCell(entry, column, thumbs, palette));
			}
			sizer.appendChild(row);
		}
	};

	const disconnect = virtualizer.connect(scroller);
	const unsubscribe = virtualizer.subscribe(draw);
	host.append(wrapper);
	wrapper.append(header, scroller);
	draw();

	return () => {
		unsubscribe();
		disconnect();
		host.textContent = "";
	};
}
