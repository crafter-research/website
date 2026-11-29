import {
	createChange,
	createVirtualizer,
	css,
	definePrimitive,
} from "@ui-sdk/core";
import {
	type AtlasLink,
	type AuditData,
	fetchAudit,
	fetchLinks,
} from "../data";

const KHIPU_ID = /^KH\d{4}$/;
const TYPES = ["disc", "flags", "links"] as const;
type AuditType = (typeof TYPES)[number];
const SORTS = ["id", "field", "severity"] as const;
type AuditSort = (typeof SORTS)[number];

export interface AuditOptions {
	type?: string;
	khipu?: string;
	query?: string;
	sort?: string;
	onTypeChange?: (value: string, details: { reason: string }) => void;
	onKhipuChange?: (value: string, details: { reason: string }) => void;
	onQueryChange?: (value: string, details: { reason: string }) => void;
	onSortChange?: (value: string, details: { reason: string }) => void;
}

interface AuditState {
	type: AuditType;
	khipu: string;
	query: string;
	sort: AuditSort;
	count: number;
	total: number;
	status: "idle" | "loading" | "ready" | "error";
	message: string;
}

export interface AuditApi {
	setType(value: unknown): boolean;
	setKhipu(value: unknown): boolean;
	setQuery(value: unknown): boolean;
	setSort(value: unknown): boolean;
	attach(host: HTMLElement): () => void;
}

interface AuditRow {
	key: string;
	cells: string[];
	severity: number;
}

function normalizeType(value: unknown): AuditType | null {
	return typeof value === "string" &&
		(TYPES as readonly string[]).includes(value)
		? (value as AuditType)
		: null;
}

function normalizeSort(value: unknown): AuditSort | null {
	return typeof value === "string" &&
		(SORTS as readonly string[]).includes(value)
		? (value as AuditSort)
		: null;
}

function severityRank(value: string): number {
	if (value === "error") return 3;
	if (value === "warn") return 2;
	return 1;
}

function columns(type: AuditType): string[] {
	if (type === "disc") return ["Khipu", "Cord", "Field", "OKR", "KFG", "Kind"];
	if (type === "flags")
		return ["Khipu", "Entity", "Flag", "Severity", "Detail"];
	return ["Pair", "Label", "Test", "z", "p FWER", "Note"];
}

function rowsFor(
	type: AuditType,
	audit: AuditData | null,
	links: readonly AtlasLink[],
	khipu: string,
	query: string,
): AuditRow[] {
	const needle = query.trim().toLowerCase();
	const keep = (cells: string[]) =>
		(khipu === "" || cells[0].startsWith(khipu)) &&
		(needle === "" || cells.join(" ").toLowerCase().includes(needle));
	if (type === "disc") {
		return (audit?.disc ?? [])
			.map((entry) => ({
				key: `${entry.kid}|${entry.cid}|${entry.field}|${entry.kind}`,
				cells: [
					entry.kid,
					entry.cid,
					entry.field,
					entry.okr ?? "-",
					entry.kfg ?? "-",
					entry.kind,
				],
				severity: entry.kind === "differ" ? 3 : 1,
			}))
			.filter((row) => keep(row.cells));
	}
	if (type === "flags") {
		return (audit?.flags ?? [])
			.map((entry) => ({
				key: `${entry.kid}|${entry.entity}|${entry.flag}`,
				cells: [entry.kid, entry.entity, entry.flag, entry.sev, entry.detail],
				severity: severityRank(entry.sev),
			}))
			.filter((row) => keep(row.cells));
	}
	return links
		.map((link) => ({
			key: link.id,
			cells: [
				`${link.a} ⇄ ${link.b}`,
				link.label,
				link.test ?? "-",
				link.z == null ? "-" : link.z.toFixed(2),
				link.p_fwer == null ? "-" : link.p_fwer.toFixed(4),
				link.note ?? "-",
			],
			severity: link.label === "lead" ? 3 : link.label === "control" ? 2 : 1,
		}))
		.filter((row) => {
			if (khipu !== "" && !row.cells[0].includes(khipu)) return false;
			return (
				needle === "" || row.cells.join(" ").toLowerCase().includes(needle)
			);
		});
}

function span(text: string, className?: string): HTMLSpanElement {
	const node = document.createElement("span");
	if (className) node.className = className;
	node.textContent = text;
	return node;
}

export const khipuAudit = definePrimitive({
	name: "khipu-audit",
	options: {
		type: "string",
		khipu: "string",
		query: "string",
		sort: "string",
		onTypeChange: "callback",
		onKhipuChange: "callback",
		onQueryChange: "callback",
		onSortChange: "callback",
	},
	state: (options: AuditOptions): AuditState => ({
		type: normalizeType(options.type) ?? "disc",
		khipu: KHIPU_ID.test(options.khipu ?? "") ? (options.khipu as string) : "",
		query: options.query ?? "",
		sort: normalizeSort(options.sort) ?? "id",
		count: 0,
		total: 0,
		status: "idle",
		message: "Loading the audit tables",
	}),
	controlled: ["type", "query", "sort"],
	sync: (options: AuditOptions): Partial<AuditState> => {
		const next: Partial<AuditState> = {};
		const type = normalizeType(options.type);
		if (type != null) next.type = type;
		if (typeof options.query === "string") next.query = options.query;
		const sort = normalizeSort(options.sort);
		if (sort != null) next.sort = sort;
		if (KHIPU_ID.test(options.khipu ?? ""))
			next.khipu = options.khipu as string;
		return next;
	},
	agent: { actions: ["setType", "setKhipu", "setQuery", "setSort"] },
	api: (context): AuditApi => {
		const change = createChange(context);
		let audit: AuditData | null = null;
		let links: AtlasLink[] = [];
		let host: HTMLElement | null = null;
		let tableHost: HTMLElement | null = null;
		let controls: HTMLElement | null = null;
		let cleanupTable: (() => void) | null = null;
		let loading: Promise<void> | null = null;
		let khipuIds: string[] = [];

		const state = () => context.store.get();

		const currentRows = (): AuditRow[] => {
			const current = state();
			const rows = rowsFor(
				current.type,
				audit,
				links,
				current.khipu,
				current.query,
			);
			const sorted = [...rows];
			if (current.sort === "field") {
				sorted.sort(
					(a, b) =>
						(a.cells[2] ?? "").localeCompare(b.cells[2] ?? "") ||
						a.key.localeCompare(b.key),
				);
			} else if (current.sort === "severity") {
				sorted.sort(
					(a, b) => b.severity - a.severity || a.key.localeCompare(b.key),
				);
			} else {
				sorted.sort(
					(a, b) =>
						a.cells[0].localeCompare(b.cells[0]) || a.key.localeCompare(b.key),
				);
			}
			return sorted;
		};

		const renderTable = () => {
			if (tableHost == null) return;
			cleanupTable?.();
			const rows = currentRows();
			const current = state();
			change("count", rows.length, { reason: "render" });
			const wrapper = document.createElement("div");
			wrapper.className = "atl-audit";
			wrapper.setAttribute("role", "table");
			wrapper.setAttribute("aria-rowcount", String(rows.length + 1));
			const header = document.createElement("div");
			header.setAttribute("role", "row");
			const cols = columns(current.type);
			Object.assign(header.style, {
				display: "grid",
				gridTemplateColumns: `repeat(${cols.length}, minmax(4rem, 1fr))`,
				gap: "0.5rem",
				padding: "0.3rem 0.5rem",
				position: "sticky",
				top: "0",
				zIndex: "1",
				background: "var(--atl-bg, #07100d)",
				fontSize: "0.7rem",
			});
			for (const name of cols) {
				const cell = span(name, "atl-audit__head");
				cell.setAttribute("role", "columnheader");
				header.appendChild(cell);
			}
			const scroller = document.createElement("div");
			scroller.setAttribute("role", "rowgroup");
			Object.assign(scroller.style, {
				position: "relative",
				overflow: "auto",
				height: "min(66vh, 32rem)",
			});
			const sizer = document.createElement("div");
			Object.assign(sizer.style, { position: "relative", height: "0" });
			sizer.setAttribute("role", "presentation");
			scroller.appendChild(sizer);

			const virtualizer = createVirtualizer({
				count: () => rows.length,
				estimate: () => 32,
				key: (index) => rows[index]?.key ?? String(index),
			});
			const draw = () => {
				sizer.textContent = "";
				sizer.style.height = `${virtualizer.size()}px`;
				for (const item of virtualizer.items()) {
					const row = rows[item.index];
					if (row == null) continue;
					const node = document.createElement("div");
					node.className = "atl-audit__row";
					node.setAttribute("role", "row");
					node.setAttribute("aria-rowindex", String(item.index + 2));
					Object.assign(node.style, {
						position: "absolute",
						left: "0",
						right: "0",
						top: `${item.start}px`,
						height: `${item.size}px`,
						display: "grid",
						gridTemplateColumns: `repeat(${cols.length}, minmax(4rem, 1fr))`,
						gap: "0.5rem",
						alignItems: "center",
						padding: "0 0.5rem",
						fontSize: "0.72rem",
					});
					for (const text of row.cells) node.appendChild(span(text));
					sizer.appendChild(node);
				}
			};
			const disconnect = virtualizer.connect(scroller);
			const unsubscribe = virtualizer.subscribe(draw);
			tableHost?.appendChild(wrapper);
			wrapper.append(header, scroller);
			draw();
			cleanupTable = () => {
				unsubscribe();
				disconnect();
				wrapper.remove();
			};
		};

		const renderControls = () => {
			if (controls == null) return;
			controls.textContent = "";
			const bar = document.createElement("div");
			Object.assign(bar.style, {
				display: "flex",
				gap: "0.5rem",
				flexWrap: "wrap",
				alignItems: "center",
			});
			const segmented = document.createElement(
				"ui-segmented-control",
			) as HTMLElement & {
				value?: string;
				items?: unknown;
			};
			segmented.setAttribute("aria-label", "Audit table");
			for (const [value, label] of [
				["disc", "Discrepancies"],
				["flags", "Flags"],
				["links", "Links"],
			] as const) {
				const item = document.createElement("ui-segmented-control-item");
				item.setAttribute("value", value);
				item.textContent = label;
				segmented.appendChild(item);
			}
			segmented.addEventListener("valuechange", (event) => {
				const value = (event as CustomEvent<{ value?: string }>).detail?.value;
				if (value != null) setType(value);
			});
			const search = document.createElement("ui-input") as HTMLElement & {
				value?: string;
			};
			const input = document.createElement("input");
			input.type = "search";
			input.placeholder = "Filter rows";
			input.setAttribute("aria-label", "Filter audit rows");
			search.appendChild(input);
			search.addEventListener("valuechange", (event) => {
				const value = (event as CustomEvent<{ value?: string }>).detail?.value;
				if (typeof value === "string") setQuery(value);
			});
			segmented.value = state().type;
			const khipuBox = document.createElement("ui-combobox") as HTMLElement & {
				items?: { value: string; label: string }[];
				value?: string | null;
			};
			khipuBox.setAttribute("aria-label", "Filter by khipu");
			khipuBox.items = khipuIds.map((id) => ({ value: id, label: id }));
			const khipuLabel = document.createElement("ui-combobox-label");
			khipuLabel.textContent = "Khipu";
			const khipuInput = document.createElement("ui-combobox-input");
			const khipuNative = document.createElement("input");
			khipuNative.setAttribute("aria-label", "Filter by khipu id");
			khipuInput.appendChild(khipuNative);
			const khipuContent = document.createElement("ui-combobox-content");
			khipuContent.setAttribute("hidden", "");
			const khipuList = document.createElement("ui-combobox-list");
			const khipuEmpty = document.createElement("ui-combobox-empty");
			khipuEmpty.textContent = "No khipu match.";
			khipuContent.append(khipuEmpty, khipuList);
			khipuBox.append(khipuLabel, khipuInput, khipuContent);
			khipuBox.addEventListener("valuechange", (event) => {
				const value = (event as CustomEvent<{ value?: string }>).detail?.value;
				setKhipu(value ?? "");
			});
			if (state().khipu !== "") khipuBox.value = state().khipu;
			bar.append(segmented, search, khipuBox);
			controls.appendChild(bar);
		};

		const setType = (value: unknown): boolean => {
			const type = normalizeType(value);
			if (type == null) {
				change("message", `Unknown audit type "${String(value)}"`, {
					reason: "validate",
				});
				return false;
			}
			if (!change("type", type, { reason: "set-type" })) return false;
			renderControls();
			renderTable();
			return true;
		};

		const setKhipu = (value: unknown): boolean => {
			const id = typeof value === "string" ? value.trim() : "";
			if (id !== "" && !KHIPU_ID.test(id)) {
				change("message", `Invalid khipu id "${id}"`, { reason: "validate" });
				return false;
			}
			if (!change("khipu", id, { reason: "set-khipu" })) return false;
			renderTable();
			return true;
		};

		const setQuery = (value: unknown): boolean => {
			if (typeof value !== "string") return false;
			if (!change("query", value, { reason: "set-query" })) return false;
			renderTable();
			return true;
		};

		const setSort = (value: unknown): boolean => {
			const sort = normalizeSort(value);
			if (sort == null) {
				change("message", `Unknown sort "${String(value)}"`, {
					reason: "validate",
				});
				return false;
			}
			if (!change("sort", sort, { reason: "set-sort" })) return false;
			renderTable();
			return true;
		};

		const load = (): Promise<void> => {
			if (audit != null) return Promise.resolve();
			if (loading != null) return loading;
			change("status", "loading", { reason: "load" });
			loading = (async () => {
				try {
					const [nextAudit, nextLinks] = await Promise.all([
						fetchAudit(),
						fetchLinks(),
					]);
					audit = nextAudit;
					links = nextLinks;
					khipuIds = [
						...new Set([
							...audit.disc.map((entry) => entry.kid),
							...audit.flags.map((entry) => entry.kid),
						]),
					].sort();
					change(
						"total",
						audit.disc.length + audit.flags.length + links.length,
						{ reason: "load" },
					);
					change("status", "ready", { reason: "load" });
					change(
						"message",
						`${audit.disc.length} discrepancies · ${audit.flags.length} flags`,
						{
							reason: "load",
						},
					);
					renderControls();
					renderTable();
				} catch (error) {
					change("status", "error", { reason: "load" });
					change(
						"message",
						error instanceof Error ? error.message : "Could not load the audit",
						{
							reason: "load",
						},
					);
				} finally {
					loading = null;
				}
			})();
			return loading;
		};

		return {
			setType,
			setKhipu,
			setQuery,
			setSort,
			attach: (el: HTMLElement) => {
				host = el;
				host.textContent = "";
				const wrapper = document.createElement("div");
				Object.assign(wrapper.style, { display: "grid", gap: "0.75rem" });
				controls = document.createElement("div");
				tableHost = document.createElement("div");
				wrapper.append(controls, tableHost);
				host.appendChild(wrapper);
				void load();
				return () => {
					cleanupTable?.();
					cleanupTable = null;
					if (host) host.textContent = "";
					host = null;
					tableHost = null;
					controls = null;
				};
			},
		};
	},
	slots: (slot) => ({
		root: slot({
			attrs: (state) => ({
				"data-status": state.status,
				"data-type": state.type,
				style: css({ display: "block" }),
			}),
			bind: (el, part) => part.api.attach(el),
		}),
	}),
});
