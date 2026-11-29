import { createChange, definePrimitive } from "@ui-sdk/core";
import { fuzzyScore } from "@ui-sdk/core/text-match";
import { fetchIndex, fetchLinks } from "../data";

const KHIPU_ID = /^KH\d{4}$/;

const PAGES: readonly {
	value: string;
	label: string;
	href: string;
	keywords: string[];
}[] = [
	{
		value: "page:catalog",
		label: "Catalog · 685 khipu",
		href: "/khipu",
		keywords: ["index", "grid", "table"],
	},
	{
		value: "page:audit",
		label: "Audit · discrepancies and flags",
		href: "/khipu/audit",
		keywords: ["disc", "flags"],
	},
	{
		value: "page:compare",
		label: "Compare · aligned cords",
		href: "/khipu/compare",
		keywords: ["pair", "align"],
	},
];

interface CommandItem {
	value: string;
	label: string;
	keywords?: string[];
	disabled?: boolean;
}

interface CommandGroup {
	type: "group";
	label: string;
	items: CommandItem[];
}

type CommandData = (CommandItem | CommandGroup)[];

interface SearchApi {
	load(): Promise<void>;
	open(): void;
	close(): void;
	query(text: unknown): CommandItem[];
	navigate(value: unknown): boolean;
}

type CommandElement = HTMLElement & {
	items?: CommandData;
	query?: string;
	defaultQuery?: string;
	filter?: string;
	autoHighlight?: boolean;
};

type DialogElement = HTMLElement & { open?: boolean };

let khipuCache: CommandItem[] | null = null;

async function khipuItems(): Promise<CommandItem[]> {
	if (khipuCache != null) return khipuCache;
	const index = await fetchIndex();
	khipuCache = index.map((entry) => {
		const place =
			entry.prov && entry.prov.toLowerCase() !== "unknown"
				? entry.prov
				: entry.museum || entry.prov || "unrecorded";
		return {
			value: `khipu:${entry.id}`,
			label: `${entry.id} · ${entry.inv || "no inv"} · ${entry.names || place}`,
			keywords: [
				entry.prov ?? "",
				entry.museum ?? "",
				entry.prefix ?? "",
			].filter(Boolean),
		};
	});
	return khipuCache;
}

function rank(items: readonly CommandItem[], query: string): CommandItem[] {
	const trimmed = query.trim();
	if (trimmed === "") return [...items];
	return items
		.map((item) => ({
			item,
			score: Math.max(
				fuzzyScore(item.label, trimmed),
				...(item.keywords ?? []).map(
					(keyword) => fuzzyScore(keyword, trimmed) * 0.8,
				),
			),
		}))
		.filter((entry) => entry.score > 0)
		.sort((a, b) => b.score - a.score)
		.slice(0, 40)
		.map((entry) => entry.item);
}

function target(value: string): string | null {
	if (value.startsWith("khipu:")) {
		const id = value.slice(6);
		return KHIPU_ID.test(id) ? `/khipu/${id}` : null;
	}
	if (value.startsWith("page:")) {
		return PAGES.find((page) => page.value === value)?.href ?? null;
	}
	if (value.startsWith("link:")) {
		const rest = value.slice(5);
		return /^KH\d{4}\/KH\d{4}$/.test(rest)
			? `/khipu/compare?a=${rest.split("/")[0]}&b=${rest.split("/")[1]}`
			: null;
	}
	return null;
}

export const khipuCommandSearch = definePrimitive({
	name: "khipu-command-search",
	options: {
		open: "boolean",
		onOpenChange: "callback",
	},
	state: (options: {
		open?: boolean;
		onOpenChange?: (value: boolean, details: { reason: string }) => void;
	}) => ({
		open: options.open ?? false,
		results: 0,
	}),
	controlled: ["open"],
	sync: (options: { open?: boolean }) =>
		options.open === undefined ? {} : { open: options.open },
	api: (context): SearchApi => {
		const change = createChange(context);
		let dialog: DialogElement | null = null;
		let command: CommandElement | null = null;
		let khipus: CommandItem[] = [];
		let links: CommandItem[] = [];
		let loaded = false;

		const build = (root: HTMLElement) => {
			const dialogEl = document.createElement("ui-dialog") as DialogElement;
			const content = document.createElement("ui-dialog-content");
			content.setAttribute("hidden", "");
			const title = document.createElement("ui-dialog-title");
			title.textContent = "Search the atlas";
			const commandEl = document.createElement("ui-command") as CommandElement;
			commandEl.setAttribute("filter", "false");
			commandEl.setAttribute("auto-highlight", "");
			const input = document.createElement("ui-command-input");
			const nativeInput = document.createElement("input");
			nativeInput.setAttribute("aria-label", "Search khipu, pages and links");
			nativeInput.placeholder = "Search khipu, pages, links";
			input.appendChild(nativeInput);
			const empty = document.createElement("ui-command-empty");
			empty.textContent = "No matches.";
			const list = document.createElement("ui-command-list");
			commandEl.append(input, empty, list);
			content.append(title, commandEl);
			dialogEl.append(content);
			root.appendChild(dialogEl);
			dialog = dialogEl;
			command = commandEl;

			commandEl.addEventListener("action", (event) => {
				const value = (event as CustomEvent<{ value?: string }>).detail?.value;
				if (typeof value !== "string") return;
				navigate(value);
			});
			commandEl.addEventListener("querychange", (event) => {
				const value =
					(event as CustomEvent<{ value?: string }>).detail?.value ??
					commandEl.query ??
					"";
				apply(value);
			});
			dialogEl.addEventListener("openchange", (event) => {
				const value =
					(event as CustomEvent<{ value?: boolean }>).detail?.value === true;
				change("open", value, { reason: "open-change" });
			});
		};

		const apply = (queryText: string) => {
			if (command == null) return;
			const khipuMatches = rank(khipus, queryText);
			const linkMatches = rank(links, queryText).slice(0, 6);
			const pageMatches = rank(
				PAGES.map((page) => ({
					value: page.value,
					label: page.label,
					keywords: page.keywords,
				})),
				queryText,
			);
			const groups: CommandData = [];
			if (pageMatches.length > 0)
				groups.push({ type: "group", label: "Pages", items: pageMatches });
			if (khipuMatches.length > 0) {
				groups.push({
					type: "group",
					label: "Khipu",
					items: khipuMatches.slice(0, 30),
				});
			}
			if (linkMatches.length > 0) {
				groups.push({ type: "group", label: "Links", items: linkMatches });
			}
			command.items = groups;
			change(
				"results",
				khipuMatches.length + pageMatches.length + linkMatches.length,
				{
					reason: "query",
				},
			);
		};

		const navigate = (value: string): boolean => {
			const href = target(value);
			if (href == null) {
				change("results", 0, { reason: "invalid-target" });
				return false;
			}
			close();
			if (typeof window !== "undefined") window.location.assign(href);
			return true;
		};

		const open = () => {
			if (dialog != null) dialog.open = true;
			change("open", true, { reason: "open" });
		};

		const close = () => {
			if (dialog != null) dialog.open = false;
			change("open", false, { reason: "close" });
		};

		const load = async (): Promise<void> => {
			if (loaded) return;
			loaded = true;
			try {
				const [items, allLinks] = await Promise.all([
					khipuItems(),
					fetchLinks(),
				]);
				khipus = items;
				const seen = new Set<string>();
				links = [];
				for (const link of allLinks.slice(0, 400)) {
					const key = `${link.a}/${link.b}`;
					if (seen.has(key)) continue;
					seen.add(key);
					links.push({
						value: `link:${key}`,
						label: `${link.a} ⇄ ${link.b} · ${link.label}`,
						keywords: [link.test ?? "", link.kind].filter(Boolean),
					});
				}
				apply("");
			} catch {
				change("results", 0, { reason: "load-failed" });
			}
		};

		const onKeydown = (event: KeyboardEvent) => {
			if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
				event.preventDefault();
				open();
			}
		};

		context.store.subscribe(() => {
			const wantsOpen = context.store.get().open;
			if (dialog != null) dialog.open = wantsOpen;
		});

		return {
			load,
			open,
			close,
			query: (text: unknown) => {
				const value = typeof text === "string" ? text : "";
				apply(value);
				return rank(khipus, value);
			},
			navigate,
			attach: (root: HTMLElement) => {
				build(root);
				window.addEventListener("keydown", onKeydown);
				void load();
				return () => {
					window.removeEventListener("keydown", onKeydown);
					root.textContent = "";
					dialog = null;
					command = null;
				};
			},
		} as SearchApi & { attach(root: HTMLElement): () => void };
	},
	slots: (slot) => ({
		root: slot({
			bind: (el, part) => {
				const api = part.api as unknown as {
					attach(root: HTMLElement): () => void;
				};
				return api.attach(el);
			},
		}),
	}),
});
