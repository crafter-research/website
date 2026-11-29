import {
	type AtlasMeta,
	fetchIndex,
	fetchMeta,
	fetchThumbs,
	type IndexEntry,
	isValidKhipuId,
	type ThumbRow,
} from "./atlas/data";
import { decodeThumb, renderThumbSvg } from "./atlas/thumb";

interface PreviewBundle {
	index: Map<string, IndexEntry>;
	thumbs: Map<string, ThumbRow>;
	palette: Record<string, string>;
}

let bundlePromise: Promise<PreviewBundle> | null = null;

function loadBundle(): Promise<PreviewBundle> {
	if (bundlePromise != null) return bundlePromise;
	bundlePromise = Promise.all([fetchIndex(), fetchThumbs(), fetchMeta()]).then(
		([indexRows, thumbRows, meta]: [IndexEntry[], ThumbRow[], AtlasMeta]) => {
			const index = new Map<string, IndexEntry>();
			for (const row of indexRows) index.set(row.id, row);
			const thumbs = new Map<string, ThumbRow>();
			for (const row of thumbRows) thumbs.set(row.id, row);
			return { index, thumbs, palette: meta.palette };
		},
	);
	return bundlePromise;
}

const SINGLE_KH = /^KH\d{4}$/;
const PAIR_KH = /^(KH\d{4})\s*[-–]\s*(KH\d{4})$/;
const INLINE_KH = /\b(KH\d{4})\b/g;
const COMPARE_HREF = /\/khipu\/compare\?a=(KH\d{4})&b=(KH\d{4})/;
const SINGLE_HREF = /\/khipu\/(KH\d{4})(?:$|[?#])/;

function makeChip(id: string): HTMLAnchorElement {
	const a = document.createElement("a");
	a.className = "kh-ref";
	a.href = `/khipu/${id}`;
	a.dataset.kh = id;
	a.textContent = id;
	return a;
}

function upgradeArticleCodes(root: HTMLElement): void {
	const codes = Array.from(root.querySelectorAll("code"));
	for (const code of codes) {
		if (code.closest("pre, a, svg")) continue;
		const text = (code.textContent ?? "").trim();
		if (SINGLE_KH.test(text)) {
			code.replaceWith(makeChip(text));
			continue;
		}
		const pair = PAIR_KH.exec(text);
		if (pair) {
			const frag = document.createDocumentFragment();
			frag.append(
				makeChip(pair[1]),
				document.createTextNode("–"),
				makeChip(pair[2]),
			);
			code.replaceWith(frag);
		}
	}

	const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
		acceptNode(node) {
			const parent = node.parentElement;
			if (!parent) return NodeFilter.FILTER_REJECT;
			if (parent.closest("a, code, pre, svg, script, style, .term")) {
				return NodeFilter.FILTER_REJECT;
			}
			const val = node.nodeValue ?? "";
			return val.includes("KH") && /\bKH\d{4}\b/.test(val)
				? NodeFilter.FILTER_ACCEPT
				: NodeFilter.FILTER_REJECT;
		},
	});
	const textNodes: Text[] = [];
	for (let n = walker.nextNode(); n != null; n = walker.nextNode()) {
		textNodes.push(n as Text);
	}
	for (const node of textNodes) {
		const text = node.nodeValue ?? "";
		INLINE_KH.lastIndex = 0;
		const frag = document.createDocumentFragment();
		let cursor = 0;
		for (
			let match = INLINE_KH.exec(text);
			match != null;
			match = INLINE_KH.exec(text)
		) {
			if (match.index > cursor) {
				frag.append(document.createTextNode(text.slice(cursor, match.index)));
			}
			frag.append(makeChip(match[1]));
			cursor = match.index + match[0].length;
		}
		if (cursor < text.length) {
			frag.append(document.createTextNode(text.slice(cursor)));
		}
		node.replaceWith(frag);
	}

	const links = Array.from(root.querySelectorAll<HTMLAnchorElement>("a[href]"));
	for (const link of links) {
		if (link.dataset.kh || link.dataset.khPair) continue;
		const href = link.getAttribute("href") ?? "";
		const pair = COMPARE_HREF.exec(href);
		if (pair) {
			link.dataset.khPair = `${pair[1]},${pair[2]}`;
			continue;
		}
		const single = SINGLE_HREF.exec(href);
		if (single) {
			link.dataset.kh = single[1];
		}
	}
}

function buildSpecimenBlock(
	id: string,
	bundle: PreviewBundle,
	compact: boolean,
): HTMLElement {
	const block = document.createElement("div");
	block.className = "kh-preview-specimen";

	const entry = bundle.index.get(id);
	const head = document.createElement("div");
	head.className = "kh-preview-head";

	const left = document.createElement("span");
	left.className = "kh-preview-id";
	left.textContent = entry?.inv ? `${id} · ${entry.inv}` : id;
	head.appendChild(left);

	const right = document.createElement("span");
	right.className = "kh-preview-cta";
	right.textContent = compact
		? entry
			? `${entry.n} cords`
			: ""
		: "Open in Atlas ↗";
	head.appendChild(right);
	block.appendChild(head);

	const stage = document.createElement("div");
	stage.className = "kh-preview-stage";
	const rawThumb = bundle.thumbs.get(id);
	const decoded = rawThumb ? decodeThumb(rawThumb) : null;
	stage.appendChild(
		renderThumbSvg(decoded, bundle.palette, {
			width: 268,
			height: compact ? 50 : 66,
			variant: "card",
		}),
	);
	block.appendChild(stage);

	if (entry) {
		const meta = document.createElement("div");
		meta.className = "kh-preview-meta";

		const place = document.createElement("span");
		place.className = "kh-preview-place";
		const knownProv =
			entry.prov && entry.prov.toLowerCase() !== "unknown" ? entry.prov : "";
		place.textContent = knownProv || entry.museum || "Provenance unrecorded";
		meta.appendChild(place);

		const stats = document.createElement("span");
		stats.className = "kh-preview-stats";
		const parts: string[] = [`${entry.n} cords`, `${entry.nk} knots`];
		if (entry.plen != null) parts.push(`${entry.plen.toFixed(1)} cm`);
		if (entry.disc > 0) parts.push(`Δ ${entry.disc}`);
		if (entry.links > 0) parts.push(`⇄ ${entry.links}`);
		stats.textContent = parts.join(" · ");
		meta.appendChild(stats);

		block.appendChild(meta);
	}

	return block;
}

function positionCard(card: HTMLElement, anchor: HTMLElement): void {
	const rect = anchor.getBoundingClientRect();
	const cardRect = card.getBoundingClientRect();
	const margin = 12;
	const gap = 10;

	let top = rect.top - cardRect.height - gap;
	if (top < margin) {
		top = rect.bottom + gap;
	}
	if (top + cardRect.height > window.innerHeight - margin) {
		top = Math.max(margin, window.innerHeight - cardRect.height - margin);
	}

	let left = rect.left + rect.width / 2 - cardRect.width / 2;
	left = Math.max(
		margin,
		Math.min(left, window.innerWidth - cardRect.width - margin),
	);

	card.style.top = `${Math.round(top)}px`;
	card.style.left = `${Math.round(left)}px`;
}

export function initKhipuRefPreviews(root: HTMLElement): void {
	if (root.dataset.khPreviewInit === "true") return;
	root.dataset.khPreviewInit = "true";

	upgradeArticleCodes(root);

	const triggers = root.querySelectorAll<HTMLElement>(
		"[data-kh], [data-kh-pair]",
	);
	if (triggers.length === 0) return;

	const card = document.createElement("div");
	card.className = "kh-preview-card";
	card.setAttribute("role", "tooltip");
	card.hidden = true;
	document.body.appendChild(card);

	let activeAnchor: HTMLElement | null = null;
	let hideTimer: number | null = null;
	let renderToken = 0;

	const cancelHide = () => {
		if (hideTimer != null) {
			window.clearTimeout(hideTimer);
			hideTimer = null;
		}
	};

	const hide = () => {
		cancelHide();
		activeAnchor = null;
		card.dataset.open = "false";
		card.hidden = true;
	};

	const scheduleHide = () => {
		cancelHide();
		hideTimer = window.setTimeout(hide, 120);
	};

	const show = async (anchor: HTMLElement) => {
		cancelHide();
		activeAnchor = anchor;
		const token = ++renderToken;

		const pairAttr = anchor.dataset.khPair;
		const singleAttr = anchor.dataset.kh;
		const ids = pairAttr
			? pairAttr.split(",").filter((id) => isValidKhipuId(id))
			: singleAttr && isValidKhipuId(singleAttr)
				? [singleAttr]
				: [];
		if (ids.length === 0) return;

		try {
			const bundle = await loadBundle();
			if (token !== renderToken || activeAnchor !== anchor) return;

			while (card.firstChild) card.removeChild(card.firstChild);
			const isPair = ids.length === 2;
			for (const id of ids) {
				card.appendChild(buildSpecimenBlock(id, bundle, isPair));
			}
			if (isPair) {
				const foot = document.createElement("div");
				foot.className = "kh-preview-pair-foot";
				foot.textContent = "Click to open side-by-side comparison ↗";
				card.appendChild(foot);
			}
			card.hidden = false;
			positionCard(card, anchor);
			card.dataset.open = "true";
		} catch {
			hide();
		}
	};

	for (const el of triggers) {
		el.addEventListener("pointerenter", () => void show(el));
		el.addEventListener("pointerleave", scheduleHide);
		el.addEventListener("focus", () => void show(el));
		el.addEventListener("blur", scheduleHide);
	}

	card.addEventListener("pointerenter", cancelHide);
	card.addEventListener("pointerleave", scheduleHide);
	document.addEventListener("keydown", (event) => {
		if (event.key === "Escape" && !card.hidden) hide();
	});
	window.addEventListener(
		"scroll",
		() => {
			if (activeAnchor && !card.hidden) positionCard(card, activeAnchor);
		},
		{ passive: true },
	);
}
