import { type DiagramHandle, mountDiagram } from "./canvas";
import {
	type DiagramModel,
	defaultMode,
	type KhipuSource,
	layoutKhipu,
} from "./diagram";
import { themeColors } from "./palette";

export interface CompareSide {
	id: string;
	source: KhipuSource;
	title?: string;
	provenance?: string | null;
}

export interface CompareLinkInput {
	label?: string | null;
	test?: string | null;
	z?: number | null;
	pFwer?: number | null;
	note?: string | null;
	pairs?: readonly (readonly string[])[];
}

export interface AlignedPair {
	index: number;
	aCid: string;
	bCid: string;
	aLabel: string;
	bLabel: string;
	note: string;
}

export interface AlignedRow {
	index: number;
	a: string;
	b: string;
	label: string;
	test: string;
	z: number | null;
	pFwer: number | null;
	note: string;
}

export interface AlignedView {
	a: { side: CompareSide; model: DiagramModel };
	b: { side: CompareSide; model: DiagramModel };
	pairs: AlignedPair[];
	rows: AlignedRow[];
	coverage: number;
	aligned: boolean;
}

export function expandCid(id: string, cid: string): string {
	if (cid.includes(":")) return cid;
	return `${id}:${cid}`;
}

function shortCid(cid: string): string {
	const index = cid.indexOf(":");
	return index < 0 ? cid : cid.slice(index + 1);
}

export function buildAlignedView(
	a: CompareSide,
	b: CompareSide,
	link: CompareLinkInput | null,
	palette: Record<string, string> = {},
): AlignedView {
	const modelA = layoutKhipu(a.source, palette, defaultMode(a.source));
	const modelB = layoutKhipu(b.source, palette, defaultMode(b.source));
	const pairs: AlignedPair[] = [];
	const seen = new Set<string>();
	for (const pair of link?.pairs ?? []) {
		if (pair.length < 2) continue;
		const aCid = expandCid(a.id, pair[0]);
		const bCid = expandCid(b.id, pair[1]);
		if (!modelA.byCid.has(aCid) || !modelB.byCid.has(bCid)) continue;
		const key = `${aCid}|${bCid}`;
		if (seen.has(key)) continue;
		seen.add(key);
		pairs.push({
			index: pairs.length,
			aCid,
			bCid,
			aLabel: shortCid(aCid),
			bLabel: shortCid(bCid),
			note: typeof pair[2] === "string" ? pair[2] : "",
		});
	}
	const rows: AlignedRow[] = pairs.map((pair) => ({
		index: pair.index,
		a: pair.aLabel,
		b: pair.bLabel,
		label: link?.label ?? "candidate",
		test: link?.test ?? "-",
		z: typeof link?.z === "number" ? link.z : null,
		pFwer: typeof link?.pFwer === "number" ? link.pFwer : null,
		note: link?.note ?? pair.note,
	}));
	const attachedA = modelA.attached.length;
	return {
		a: { side: a, model: modelA },
		b: { side: b, model: modelB },
		pairs,
		rows,
		coverage: attachedA > 0 ? pairs.length / attachedA : 0,
		aligned: pairs.length > 0,
	};
}

export interface AlignmentHandle {
	redraw(): void;
	destroy(): void;
	element: HTMLElement;
}

function label(text: string, className: string): HTMLElement {
	const node = document.createElement("span");
	node.className = className;
	node.textContent = text;
	return node;
}

export function renderAlignment(
	host: HTMLElement,
	view: AlignedView,
): AlignmentHandle {
	host.textContent = "";
	const colors = themeColors();
	const wrap = document.createElement("div");
	wrap.className = "atl-align";
	Object.assign(wrap.style, {
		position: "relative",
		display: "grid",
		gridTemplateColumns: "1fr 120px 1fr",
		gap: "0",
		alignItems: "stretch",
	});

	const panelA = document.createElement("div");
	panelA.style.position = "relative";
	panelA.style.minHeight = "320px";
	const panelB = document.createElement("div");
	panelB.style.position = "relative";
	panelB.style.minHeight = "320px";
	const middle = document.createElement("div");
	middle.setAttribute("aria-hidden", "true");

	const headA = label(view.a.side.title ?? view.a.side.id, "atl-align__title");
	const headB = label(view.b.side.title ?? view.b.side.id, "atl-align__title");
	headA.style.position = "absolute";
	headA.style.inset = "0 auto auto 0";
	headA.style.zIndex = "2";
	headB.style.position = "absolute";
	headB.style.inset = "0 auto auto 0";
	headB.style.zIndex = "2";
	panelA.appendChild(headA);
	panelB.appendChild(headB);

	wrap.append(panelA, middle, panelB);
	host.appendChild(wrap);

	const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
	svg.setAttribute("aria-hidden", "true");
	Object.assign(svg.style, {
		position: "absolute",
		inset: "0",
		width: "100%",
		height: "100%",
		pointerEvents: "none",
		zIndex: "3",
	});
	wrap.appendChild(svg);

	const handleA: DiagramHandle = mountDiagram(panelA, view.a.model, {
		interactive: false,
		compact: true,
	});
	const handleB: DiagramHandle = mountDiagram(panelB, view.b.model, {
		interactive: false,
		compact: true,
	});

	const draw = () => {
		const box = wrap.getBoundingClientRect();
		svg.setAttribute("viewBox", `0 0 ${box.width} ${box.height}`);
		svg.textContent = "";
		const boxA = panelA.getBoundingClientRect();
		const boxB = panelB.getBoundingClientRect();
		for (const pair of view.pairs) {
			const geomA = view.a.model.byCid.get(pair.aCid);
			const geomB = view.b.model.byCid.get(pair.bCid);
			if (!geomA || !geomB) continue;
			const from = handleA.toScreen({
				x: (geomA.anchor.left + geomA.anchor.right) / 2,
				y: (geomA.anchor.top + geomA.anchor.bottom) / 2,
			});
			const to = handleB.toScreen({
				x: (geomB.anchor.left + geomB.anchor.right) / 2,
				y: (geomB.anchor.top + geomB.anchor.bottom) / 2,
			});
			const x1 = from.x + (boxA.left - box.left);
			const y1 = from.y + (boxA.top - box.top);
			const x2 = to.x + (boxB.left - box.left);
			const y2 = to.y + (boxB.top - box.top);
			const path = document.createElementNS(
				"http://www.w3.org/2000/svg",
				"path",
			);
			const mid = (x1 + x2) / 2;
			path.setAttribute(
				"d",
				`M${x1} ${y1} C${mid} ${y1} ${mid} ${y2} ${x2} ${y2}`,
			);
			path.setAttribute("fill", "none");
			path.setAttribute("stroke", colors.link);
			path.setAttribute("stroke-width", "1");
			path.setAttribute("stroke-opacity", "0.55");
			path.setAttribute("vector-effect", "non-scaling-stroke");
			path.dataset.pair = String(pair.index);
			svg.appendChild(path);
		}
	};

	const frame = requestAnimationFrame(draw);
	const observer = new ResizeObserver(() => draw());
	observer.observe(wrap);

	return {
		element: wrap,
		redraw: draw,
		destroy: () => {
			cancelAnimationFrame(frame);
			observer.disconnect();
			handleA.destroy();
			handleB.destroy();
			wrap.remove();
		},
	};
}

function cell(text: string, className?: string): HTMLTableCellElement {
	const node = document.createElement("td");
	if (className) node.className = className;
	node.textContent = text;
	return node;
}

export function renderPairTable(host: HTMLElement, view: AlignedView): void {
	host.textContent = "";
	const table = document.createElement("table");
	table.className = "atl-pairs";
	const head = document.createElement("thead");
	const headRow = document.createElement("tr");
	for (const name of [
		view.a.side.id,
		view.b.side.id,
		"Label",
		"Test",
		"z",
		"p FWER",
		"Note",
	]) {
		const th = document.createElement("th");
		th.scope = "col";
		th.textContent = name;
		headRow.appendChild(th);
	}
	head.appendChild(headRow);
	const body = document.createElement("tbody");
	if (view.rows.length === 0) {
		const row = document.createElement("tr");
		const td = cell(
			"No cord pairs recorded for this link.",
			"atl-pairs__empty",
		);
		td.colSpan = 7;
		row.appendChild(td);
		body.appendChild(row);
	}
	for (const row of view.rows) {
		const tr = document.createElement("tr");
		tr.appendChild(cell(row.a, "atl-pairs__cid"));
		tr.appendChild(cell(row.b, "atl-pairs__cid"));
		tr.appendChild(cell(row.label));
		tr.appendChild(cell(row.test));
		tr.appendChild(cell(row.z == null ? "-" : row.z.toFixed(2)));
		tr.appendChild(cell(row.pFwer == null ? "-" : row.pFwer.toFixed(4)));
		tr.appendChild(cell(row.note || "-", "atl-pairs__note"));
		body.appendChild(tr);
	}
	table.append(head, body);
	host.appendChild(table);
}

export function renderLinkSummary(host: HTMLElement, view: AlignedView): void {
	host.textContent = "";
	const list = document.createElement("dl");
	list.className = "atl-link-summary";
	const entries: [string, string][] = [
		["Pair", `${view.a.side.id} ⇄ ${view.b.side.id}`],
		[
			"Aligned cords",
			`${view.pairs.length} of ${view.a.model.attached.length} attached`,
		],
		["Coverage", `${Math.round(view.coverage * 100)}%`],
	];
	for (const [term, value] of entries) {
		const dt = document.createElement("dt");
		dt.textContent = term;
		const dd = document.createElement("dd");
		dd.textContent = value;
		list.append(dt, dd);
	}
	host.appendChild(list);
}

export function renderAlignedDiagram(
	host: HTMLElement,
	view: AlignedView,
): AlignmentHandle {
	return renderAlignment(host, view);
}
