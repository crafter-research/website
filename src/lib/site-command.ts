import { fuzzyScore } from "@ui-sdk/core/text-match";
import "@ui-sdk/web/command";
import "@ui-sdk/web/dialog";

const KHIPU_ID = /^KH\d{4}$/;
const KHIPU_QUERY = /^\s*(?:kh)?\s*(\d{1,4})\s*$/i;

interface CommandItem {
	value: string;
	label: string;
	keywords?: string[];
}

interface CommandGroup {
	type: "group";
	label: string;
	items: CommandItem[];
}

type CommandData = (CommandItem | CommandGroup)[];

type CommandElement = HTMLElement & {
	items?: CommandData;
	query?: string;
	filter?: string;
	api?: { focus: () => void; setQuery: (query: string) => boolean };
};

type DialogElement = HTMLElement & { open?: boolean };

interface PayloadItem {
	value: string;
	label: string;
	href: string;
	keywords: string[];
}

interface CommandPayload {
	label: string;
	placeholder: string;
	empty: string;
	jump: string;
	groups: { label: string; items: PayloadItem[] }[];
}

function parsePayload(raw: string | undefined): CommandPayload | null {
	if (!raw) return null;
	try {
		const value = JSON.parse(raw) as CommandPayload;
		return Array.isArray(value?.groups) ? value : null;
	} catch {
		return null;
	}
}

export function isSafeHref(href: string): boolean {
	if (href.startsWith("//")) return false;
	if (href.startsWith("/")) return true;
	try {
		return new URL(href).protocol === "https:";
	} catch {
		return false;
	}
}

function khipuIdFromQuery(query: string): string | null {
	const match = KHIPU_QUERY.exec(query);
	if (!match) return null;
	const id = `KH${match[1].padStart(4, "0")}`;
	return fuzzyScore(id, query) > 0 ? id : null;
}

function rank(items: PayloadItem[], query: string): PayloadItem[] {
	const trimmed = query.trim();
	if (!trimmed) return items;
	return items
		.map((item) => ({
			item,
			score: fuzzyScore(`${item.label} ${item.keywords.join(" ")}`, trimmed),
		}))
		.filter((entry) => entry.score > 0)
		.sort((a, b) => b.score - a.score)
		.map((entry) => entry.item);
}

let dialog: DialogElement | null = null;
let command: CommandElement | null = null;
let payload: CommandPayload | null = null;
let targets = new Map<string, string>();
let verifiedJump: string | null = null;
let verifyingJump: string | null = null;
let indexIds: Set<string> | null = null;

async function indexHasKhipu(id: string): Promise<boolean> {
	if (indexIds === null) {
		try {
			const { fetchIndex } = await import("./atlas/data");
			const entries = await fetchIndex();
			indexIds = new Set(entries.map((entry) => entry.id));
		} catch {
			indexIds = new Set();
		}
	}
	return indexIds.has(id);
}

function verifyJump(id: string, query: string): void {
	verifyingJump = id;
	void indexHasKhipu(id).then((exists) => {
		verifyingJump = null;
		if (!exists) {
			if (verifiedJump === id) verifiedJump = null;
			return;
		}
		verifiedJump = id;
		if (command != null && (command.query ?? "") === query) render(query);
	});
}

function render(query: string): void {
	if (command == null || payload == null) return;

	const jumpId = khipuIdFromQuery(query);
	if (jumpId != null && jumpId !== verifiedJump && jumpId !== verifyingJump) {
		verifyJump(jumpId, query);
	}

	const groups: CommandData = [];
	if (jumpId != null && verifiedJump === jumpId) {
		groups.push({
			type: "group",
			label: payload.jump,
			items: [
				{ value: `khipu:${jumpId}`, label: `${payload.jump} · ${jumpId}` },
			],
		});
	}

	for (const group of payload.groups) {
		const items = rank(group.items, query);
		if (items.length === 0) continue;
		groups.push({
			type: "group",
			label: group.label,
			items: items.map((item) => ({
				value: item.value,
				label: item.label,
				keywords: item.keywords,
			})),
		});
	}

	command.items = groups;
}

function resolveHref(value: string): string | null {
	if (value.startsWith("khipu:")) {
		const id = value.slice(6);
		return KHIPU_ID.test(id) ? `/khipu/${id}` : null;
	}
	const href = targets.get(value);
	return href != null && isSafeHref(href) ? href : null;
}

function close(): void {
	if (dialog != null) dialog.open = false;
}

function navigate(value: string): void {
	const href = resolveHref(value);
	if (href == null) return;
	close();
	if (href.startsWith("/")) {
		window.location.assign(href);
		return;
	}
	window.open(href, "_blank", "noopener,noreferrer");
}

function build(data: CommandPayload): void {
	const element = document.createElement("ui-dialog") as DialogElement;
	element.setAttribute("data-site-command-dialog", "");

	const backdrop = document.createElement("ui-dialog-backdrop");
	backdrop.hidden = true;

	const content = document.createElement("ui-dialog-content");
	content.hidden = true;

	const title = document.createElement("ui-dialog-title");
	title.textContent = data.label;

	const list = document.createElement("ui-command") as CommandElement;
	list.setAttribute("filter", "false");

	const search = document.createElement("ui-command-input");
	const input = document.createElement("input");
	input.type = "search";
	input.autocomplete = "off";
	input.spellcheck = false;
	input.placeholder = data.placeholder;
	input.setAttribute("aria-label", data.label);
	search.append(input);

	const empty = document.createElement("ui-command-empty");
	empty.textContent = data.empty;

	const results = document.createElement("ui-command-list");
	list.append(search, empty, results);

	content.append(title, list);
	element.append(backdrop, content);
	document.body.append(element);

	list.addEventListener("action", (event) => {
		const value = (event as CustomEvent<{ value?: string | null }>).detail
			?.value;
		if (typeof value === "string") navigate(value);
	});
	list.addEventListener("querychange", (event) => {
		const query = (event as CustomEvent<{ value?: string }>).detail?.value;
		render(typeof query === "string" ? query : (list.query ?? ""));
	});
	element.addEventListener("openchange", (event) => {
		const open = (event as CustomEvent<{ value?: boolean }>).detail?.value;
		if (open === false) verifiedJump = null;
	});

	dialog = element;
	command = list;
}

export function openSiteCommand(): void {
	if (document.querySelector("khipu-command-search") != null) return;

	const header = document.querySelector<HTMLElement>("header[data-command]");
	const data = parsePayload(header?.dataset.command);
	if (data == null) return;

	payload = data;
	targets = new Map();
	for (const group of data.groups) {
		for (const item of group.items) {
			if (isSafeHref(item.href)) targets.set(item.value, item.href);
		}
	}

	if (dialog == null) build(data);
	if (dialog == null || command == null) return;

	verifiedJump = null;
	command.query = "";
	render("");
	dialog.open = true;
}
