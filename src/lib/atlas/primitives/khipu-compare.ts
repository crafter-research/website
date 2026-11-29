import { createChange, css, definePrimitive } from "@ui-sdk/core";
import {
	type AlignmentHandle,
	buildAlignedView,
	renderAlignment,
	renderLinkSummary,
	renderPairTable,
} from "../align-view";
import {
	type AtlasLink,
	fetchIndex,
	fetchKhipu,
	fetchLinks,
	fetchMeta,
	type IndexEntry,
} from "../data";

const KHIPU_ID = /^KH\d{4}$/;
const VIEWS = ["aligned", "side"] as const;
type CompareView = (typeof VIEWS)[number];

export interface CompareOptions {
	a?: string;
	b?: string;
	view?: string;
	focusedPair?: number;
	onAChange?: (value: string, details: { reason: string }) => void;
	onBChange?: (value: string, details: { reason: string }) => void;
	onViewChange?: (value: string, details: { reason: string }) => void;
	onPairChange?: (value: number, details: { reason: string }) => void;
}

interface CompareState {
	a: string;
	b: string;
	view: CompareView;
	focusedPair: number;
	pairs: number;
	coverage: number;
	status: "idle" | "loading" | "ready" | "error";
	message: string;
}

export interface CompareApi {
	setPair(a: unknown, b?: unknown): Promise<boolean>;
	swap(): Promise<boolean>;
	setView(value: unknown): boolean;
	focusPair(value: unknown): boolean;
	attach(host: HTMLElement): () => void;
}

type ComboboxElement = HTMLElement & {
	items?: { value: string; label: string }[];
	value?: string | null;
};
type SelectElement = HTMLElement & { items?: unknown[]; value?: string | null };

function normalizeView(value: unknown): CompareView | null {
	return typeof value === "string" &&
		(VIEWS as readonly string[]).includes(value)
		? (value as CompareView)
		: null;
}

function labels(
	index: readonly IndexEntry[],
): { value: string; label: string }[] {
	return index.map((entry) => ({
		value: entry.id,
		label: `${entry.id} · ${entry.prov ?? entry.museum ?? "unknown"}`,
	}));
}

export const khipuCompare = definePrimitive({
	name: "khipu-compare",
	options: {
		a: "string",
		b: "string",
		view: "string",
		focusedPair: "number",
		onAChange: "callback",
		onBChange: "callback",
		onViewChange: "callback",
		onPairChange: "callback",
	},
	state: (options: CompareOptions): CompareState => ({
		a: KHIPU_ID.test(options.a ?? "") ? (options.a as string) : "",
		b: KHIPU_ID.test(options.b ?? "") ? (options.b as string) : "",
		view: normalizeView(options.view) ?? "aligned",
		focusedPair:
			typeof options.focusedPair === "number" ? options.focusedPair : 0,
		pairs: 0,
		coverage: 0,
		status: "idle",
		message: "Pick two khipu to align",
	}),
	controlled: ["a", "b", "view"],
	sync: (options: CompareOptions): Partial<CompareState> => {
		const next: Partial<CompareState> = {};
		if (KHIPU_ID.test(options.a ?? "")) next.a = options.a as string;
		if (KHIPU_ID.test(options.b ?? "")) next.b = options.b as string;
		const view = normalizeView(options.view);
		if (view != null) next.view = view;
		return next;
	},
	api: (context): CompareApi => {
		const change = createChange(context);
		let index: IndexEntry[] = [];
		let links: AtlasLink[] = [];
		let host: HTMLElement | null = null;
		let alignment: AlignmentHandle | null = null;
		let loadToken = 0;

		const state = () => context.store.get();

		const buildPickers = (wrap: HTMLElement) => {
			const bar = document.createElement("div");
			bar.className = "atl-compare__pickers";
			Object.assign(bar.style, {
				display: "flex",
				gap: "0.75rem",
				flexWrap: "wrap",
			});
			for (const side of ["a", "b"] as const) {
				const box = document.createElement("ui-combobox") as ComboboxElement;
				box.setAttribute(
					"aria-label",
					side === "a" ? "First khipu" : "Second khipu",
				);
				box.items = labels(index);
				const label = document.createElement("ui-combobox-label");
				label.textContent = side === "a" ? "Khipu A" : "Khipu B";
				const input = document.createElement("ui-combobox-input");
				const native = document.createElement("input");
				native.setAttribute(
					"aria-label",
					side === "a" ? "First khipu" : "Second khipu",
				);
				input.appendChild(native);
				const content = document.createElement("ui-combobox-content");
				content.setAttribute("hidden", "");
				const list = document.createElement("ui-combobox-list");
				const empty = document.createElement("ui-combobox-empty");
				empty.textContent = "No khipu match.";
				content.append(empty, list);
				box.append(label, input, content);
				box.addEventListener("valuechange", (event) => {
					const value = (event as CustomEvent<{ value?: string }>).detail
						?.value;
					if (typeof value !== "string" || !KHIPU_ID.test(value)) return;
					const other = side === "a" ? state().b : state().a;
					void setPair(
						side === "a" ? value : other,
						side === "a" ? other : value,
					);
				});
				if (state()[side] !== "") box.value = state()[side];
				bar.appendChild(box);
			}
			const swap = document.createElement("button");
			swap.type = "button";
			swap.textContent = "Swap";
			swap.addEventListener("click", () => void swapSides());
			bar.appendChild(swap);
			wrap.appendChild(bar);
		};

		const buildPresets = (wrap: HTMLElement) => {
			const select = document.createElement("ui-select") as SelectElement;
			select.setAttribute("aria-label", "Link presets");
			const label = document.createElement("ui-select-label");
			label.textContent = "Candidate links";
			const trigger = document.createElement("ui-select-trigger");
			const button = document.createElement("button");
			button.type = "button";
			const value = document.createElement("ui-select-value");
			value.textContent = "Choose a recorded link";
			button.appendChild(value);
			trigger.appendChild(button);
			const content = document.createElement("ui-select-content");
			content.setAttribute("hidden", "");
			select.append(label, trigger, content);
			const groups = new Map<
				string,
				{
					type: "group";
					label: string;
					items: { value: string; label: string }[];
				}
			>();
			for (const link of links.slice(0, 200)) {
				const key = link.label;
				const group = groups.get(key) ?? {
					type: "group" as const,
					label: key,
					items: [],
				};
				group.items.push({
					value: `${link.a}|${link.b}`,
					label: `${link.a} ⇄ ${link.b} · ${link.test ?? link.kind}`,
				});
				groups.set(key, group);
			}
			select.items = [...groups.values()];
			select.addEventListener("valuechange", (event) => {
				const pair = (event as CustomEvent<{ value?: string }>).detail?.value;
				if (typeof pair !== "string") return;
				const [a, b] = pair.split("|");
				void setPair(a, b);
			});
			wrap.appendChild(select);
		};

		const render = async () => {
			if (host == null) return;
			const token = ++loadToken;
			host.textContent = "";
			const wrap = document.createElement("div");
			wrap.className = "atl-compare";
			Object.assign(wrap.style, { display: "grid", gap: "1rem" });
			buildPickers(wrap);
			buildPresets(wrap);
			const summary = document.createElement("div");
			const stage = document.createElement("div");
			const table = document.createElement("div");
			wrap.append(summary, stage, table);
			host.appendChild(wrap);

			const current = state();
			if (!KHIPU_ID.test(current.a) || !KHIPU_ID.test(current.b)) {
				summary.textContent = "Pick two khipu ids to align their cords.";
				alignment = null;
				return;
			}
			change("status", "loading", { reason: "render" });
			try {
				const [meta, first, second] = await Promise.all([
					fetchMeta(),
					fetchKhipu(current.a),
					fetchKhipu(current.b),
				]);
				if (token !== loadToken) return;
				const link = links.find(
					(entry) =>
						(entry.a === current.a && entry.b === current.b) ||
						(entry.a === current.b && entry.b === current.a),
				);
				const aligned = buildAlignedView(
					{
						id: current.a,
						source: first,
						title: current.a,
						provenance: first.meta?.provenance ?? null,
					},
					{
						id: current.b,
						source: second,
						title: current.b,
						provenance: second.meta?.provenance ?? null,
					},
					link
						? {
								label: link.label,
								test: link.test,
								z: link.z,
								pFwer: link.p_fwer,
								note: link.note ?? null,
								pairs: link.pairs,
							}
						: null,
					meta?.palette ?? {},
				);
				alignment?.destroy();
				alignment = renderAlignment(stage, aligned);
				renderLinkSummary(summary, aligned);
				renderPairTable(table, aligned);
				change("pairs", aligned.pairs.length, { reason: "render" });
				change("coverage", aligned.coverage, { reason: "render" });
				change("status", "ready", { reason: "render" });
				change(
					"message",
					`${aligned.pairs.length} aligned cord pairs between ${current.a} and ${current.b}`,
					{ reason: "render" },
				);
			} catch (error) {
				change("status", "error", { reason: "render" });
				change(
					"message",
					error instanceof Error ? error.message : "Could not load the pair",
					{ reason: "render" },
				);
			}
		};

		const setPair = async (a: unknown, b?: unknown): Promise<boolean> => {
			const first = typeof a === "string" ? a.trim() : "";
			const second = typeof b === "string" ? b.trim() : state().b;
			if (!KHIPU_ID.test(first) || !KHIPU_ID.test(second)) {
				change("message", "Both khipu ids must look like KH0002", {
					reason: "validate",
				});
				return false;
			}
			change("a", first, { reason: "set-pair" });
			change("b", second, { reason: "set-pair" });
			await render();
			return true;
		};

		const swapSides = async (): Promise<boolean> => {
			const current = state();
			if (!KHIPU_ID.test(current.a) || !KHIPU_ID.test(current.b)) return false;
			change("a", current.b, { reason: "swap" });
			change("b", current.a, { reason: "swap" });
			await render();
			return true;
		};

		const setView = (value: unknown): boolean => {
			const view = normalizeView(value);
			if (view == null) {
				change("message", `Unknown view "${String(value)}"`, {
					reason: "validate",
				});
				return false;
			}
			change("view", view, { reason: "set-view" });
			void render();
			return true;
		};

		const focusPair = (value: unknown): boolean => {
			const index2 = typeof value === "number" ? value : Number(value);
			if (!Number.isInteger(index2) || index2 < 0) {
				change("message", "focusPair expects a pair index", {
					reason: "validate",
				});
				return false;
			}
			change("focusedPair", index2, { reason: "focus-pair" });
			return true;
		};

		return {
			setPair,
			swap: swapSides,
			setView,
			focusPair,
			attach: (el: HTMLElement) => {
				host = el;
				void (async () => {
					try {
						[index, links] = await Promise.all([fetchIndex(), fetchLinks()]);
					} catch {
						change("status", "error", { reason: "index" });
					}
					await render();
				})();
				return () => {
					alignment?.destroy();
					alignment = null;
					if (host) host.textContent = "";
					host = null;
				};
			},
		};
	},
	slots: (slot) => ({
		root: slot({
			attrs: (state) => ({
				"data-status": state.status,
				"data-view": state.view,
				style: css({ display: "block" }),
			}),
			bind: (el, part) => (part.api as CompareApi).attach(el),
		}),
	}),
});
