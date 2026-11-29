import {
	type Cord,
	formatInt,
	formatP,
	formatScore,
	type Khipu,
	type KhipuLink,
	linkKindLabel,
	parseCords,
} from "./data";
import { clear, el, svgEl } from "./dom";
import { type ColorBand, parseColorCode } from "./palette";

export interface AlignedColumn {
	index: number;
	cidA: string;
	cidB: string;
	valA: number | null;
	valB: number | null;
	colorA: string;
	colorB: string;
	lenA: number | null;
	lenB: number | null;
	deltaLen: number | null;
	type: string;
	match: boolean;
}

export interface AlignedView {
	columns: AlignedColumn[];
	link: KhipuLink;
	mirrored: boolean;
	a: Khipu;
	b: Khipu;
	matched: number;
	declared: number;
}

function value(cord: Cord | undefined): number | null {
	if (!cord) return null;
	return cord.v ?? cord.v_okr ?? cord.v_kfg;
}

function formatValue(input: number | null): string {
	if (input == null) return "-";
	return Number.isInteger(input) ? formatInt(input) : String(input);
}

function colorLabel(cord: Cord): string {
	const okr = cord.col_okr;
	const kfg = cord.col_kfg;
	if (okr == null && kfg == null) return "unrecorded";
	if (okr == null) return kfg ?? "unrecorded";
	if (kfg == null) return okr;
	return okr === kfg ? okr : `${okr}/${kfg}`;
}

export function buildAlignedView(
	khipuA: Khipu,
	khipuB: Khipu,
	link: KhipuLink,
): AlignedView {
	const cordsA = new Map(parseCords(khipuA).map((cord) => [cord.cid, cord]));
	const cordsB = new Map(parseCords(khipuB).map((cord) => [cord.cid, cord]));
	const columns: AlignedColumn[] = [];
	const swapped = khipuA.id === link.b && khipuB.id === link.a;
	for (const [left, right, type] of link.pairs) {
		const cidA = swapped ? right : left;
		const cidB = swapped ? left : right;
		const cordA = cordsA.get(cidA);
		const cordB = cordsB.get(cidB);
		if (!cordA || !cordB) continue;
		const lenA = cordA.len;
		const lenB = cordB.len;
		columns.push({
			index: columns.length,
			cidA,
			cidB,
			valA: value(cordA),
			valB: value(cordB),
			colorA: colorLabel(cordA),
			colorB: colorLabel(cordB),
			lenA,
			lenB,
			deltaLen: lenA != null && lenB != null ? lenB - lenA : null,
			type,
			match: value(cordA) != null && value(cordA) === value(cordB),
		});
	}
	const visualOrder = (cord: Cord | undefined): number => {
		if (!cord) return 0;
		const parent = cord.parent ? cordsA.get(cord.parent) : undefined;
		if (parent) return (parent.pos ?? parent.seq) + 0.001 * (cord.seq + 1);
		return cord.pos ?? cord.seq;
	};
	columns.sort(
		(a, b) => visualOrder(cordsA.get(a.cidA)) - visualOrder(cordsA.get(b.cidA)),
	);
	return {
		columns,
		link,
		mirrored: link.orient === "reverse",
		a: khipuA,
		b: khipuB,
		matched: columns.length,
		declared: link.pairs.length,
	};
}

function drawSwatch(
	parent: SVGElement,
	bands: ColorBand[],
	x: number,
	y: number,
	width: number,
	height: number,
) {
	if (bands.length === 1) {
		parent.append(
			svgEl("rect", {
				x,
				y,
				width,
				height,
				rx: 1,
				fill: bands[0].hex,
				stroke: "currentColor",
				"stroke-opacity": 0.25,
				"stroke-width": 0.5,
			}),
		);
		return;
	}
	const slice = width / bands.length;
	bands.forEach((band, index) => {
		parent.append(
			svgEl("rect", {
				x: x + slice * index,
				y,
				width: slice,
				height,
				fill: band.hex,
			}),
		);
	});
}

export function renderAlignedDiagram(
	host: HTMLElement,
	view: AlignedView,
	palette: Record<string, string>,
): void {
	clear(host);
	const columns = view.columns;
	if (columns.length === 0) {
		host.append(
			el("p", {
				class: "compare-empty",
				text: "This link has no cord pairs recorded, so there is nothing to align.",
			}),
		);
		return;
	}
	const columnsPerRow = Math.max(1, columns.length);
	const columnWidth = 78;
	const labelWidth = 96;
	const chartWidth = labelWidth + columnsPerRow * columnWidth + 24;
	const topPad = 52;
	const khipuHeight = 236;
	const bandGap = 104;
	const bottomPad = 44;
	const chartHeight = topPad + khipuHeight * 2 + bandGap + bottomPad;
	const maxLength = Math.max(
		...columns.map((column) => Math.max(column.lenA ?? 0, column.lenB ?? 0)),
		1,
	);
	const lengthScale = (value: number | null) =>
		value == null
			? khipuHeight * 0.62
			: Math.max(26, (value / maxLength) * khipuHeight * 0.78);

	const svg = svgEl("svg", {
		class: "align-svg",
		viewBox: `0 0 ${chartWidth} ${chartHeight}`,
		role: "img",
		"aria-label": `Aligned cords between ${view.a.id} and ${view.b.id}`,
	});
	const style = svgEl("style");
	style.textContent = `
		.align-svg { color: var(--color-muted); font-family: var(--font-mono); }
		.align-svg text { fill: var(--color-muted-strong); font-size: 10px; }
		.align-svg .align-id { fill: var(--color-text); font-size: 11px; font-weight: 600; }
		.align-svg .align-caption { fill: var(--color-muted); font-size: 9px; letter-spacing: 0.08em; text-transform: uppercase; }
		.align-svg .align-value { fill: var(--color-text); font-size: 10px; }
		.align-svg .align-link { fill: var(--color-accent); font-size: 9px; }
		.align-svg .align-band { fill: color-mix(in srgb, var(--color-accent) 9%, transparent); }
		.align-svg .align-band-line { stroke: color-mix(in srgb, var(--color-accent) 55%, transparent); stroke-dasharray: 2 3; }
		.align-svg .align-primary { stroke: var(--color-muted-strong); }
		.align-svg .align-cord { stroke-width: 2.4; }
		.align-svg .align-missing { stroke-dasharray: 3 3; }
		.align-svg .align-mirror { fill: var(--color-accent); }
	`;
	svg.append(style);

	const yA = topPad + 26;
	const yB = yA + khipuHeight + bandGap;
	const center = (index: number) =>
		labelWidth + index * columnWidth + columnWidth / 2;

	svg.append(
		svgEl("text", { x: 8, y: 18, class: "align-caption", text: "Cord A" }),
		svgEl("text", { x: 8, y: 34, class: "align-id", text: view.a.id }),
		svgEl("text", { x: 8, y: yB + 18, class: "align-caption", text: "Cord B" }),
		svgEl("text", { x: 8, y: yB + 34, class: "align-id", text: view.b.id }),
	);
	if (view.mirrored) {
		const mirrorLabel = svgEl("text", {
			x: chartWidth - 12,
			y: 18,
			"text-anchor": "end",
			class: "align-mirror",
			text: "B mirrored · reverse orientation",
		});
		svg.append(mirrorLabel);
	}

	svg.append(
		svgEl("line", {
			x1: labelWidth,
			y1: yA,
			x2: chartWidth - 12,
			y2: yA,
			class: "align-primary",
			"stroke-width": 1.4,
		}),
		svgEl("line", {
			x1: labelWidth,
			y1: yB,
			x2: chartWidth - 12,
			y2: yB,
			class: "align-primary",
			"stroke-width": 1.4,
		}),
	);

	columns.forEach((column, index) => {
		const x = center(index);
		const bandsA = parseColorCode(column.colorA, palette);
		const bandsB = parseColorCode(column.colorB, palette);
		const heightA = lengthScale(column.lenA);
		const heightB = lengthScale(column.lenB);
		const endA = yA + heightA;
		const endB = yB + heightB;

		const group = svgEl("g");
		const bandTop = endA + 24;
		const bandBottom = yB - 30;
		const connector = svgEl("path", {
			d: `M ${x - 4} ${bandTop} C ${x - 4} ${bandTop + 18}, ${x - 4} ${bandBottom - 18}, ${x - 4} ${bandBottom} L ${x + 4} ${bandBottom} C ${x + 4} ${bandBottom - 18}, ${x + 4} ${bandTop + 18}, ${x + 4} ${bandTop} Z`,
			class: "align-band",
		});
		group.append(connector);
		group.append(
			svgEl("line", {
				x1: x,
				y1: bandTop,
				x2: x,
				y2: bandBottom,
				class: "align-band-line",
			}),
		);

		const cordLine = (
			x0: number,
			y0: number,
			x1: number,
			y1: number,
			bands: ColorBand[],
			missing: boolean,
		) => {
			const slice = (y1 - y0) / Math.max(1, bands.length);
			bands.forEach((band, bandIndex) => {
				if (y1 !== y0) {
					group.append(
						svgEl("line", {
							x1: x0,
							y1: y0 + slice * bandIndex,
							x2: x1,
							y2: y0 + slice * (bandIndex + 1),
							stroke: band.hex,
							class: missing ? "align-cord align-missing" : "align-cord",
						}),
					);
				} else {
					group.append(
						svgEl("rect", {
							x: x0,
							y: y0,
							width: 2.4,
							height: Math.max(12, bands.length),
							fill: band.hex,
						}),
					);
				}
			});
			group.append(
				svgEl("circle", {
					cx: x1,
					cy: y1,
					r: 2.2,
					fill: bands[0].hex,
					stroke: "currentColor",
					"stroke-opacity": 0.4,
					"stroke-width": 0.6,
				}),
			);
			group.append(
				svgEl("title", {
					text: `${view.a.id} ${column.cidA} ↔ ${view.b.id} ${column.cidB} · ${column.type}`,
				}),
			);
		};

		cordLine(x, yA, x, endA, bandsA, column.lenA == null);
		cordLine(x, yB, x, endB, bandsB, column.lenB == null);

		group.append(
			svgEl("text", {
				x,
				y: yA - 8,
				"text-anchor": "middle",
				class: "align-caption",
				text: column.cidA,
			}),
			svgEl("text", {
				x,
				y: endA + 16,
				"text-anchor": "middle",
				class: "align-value",
				text: formatValue(column.valA),
			}),
			svgEl("text", {
				x,
				y: yB - 10,
				"text-anchor": "middle",
				class: "align-caption",
				text: column.cidB,
			}),
			svgEl("text", {
				x,
				y: endB + 16,
				"text-anchor": "middle",
				class: "align-value",
				text: formatValue(column.valB),
			}),
		);
		drawSwatch(group, bandsA, x - 12, yA + 10, 4, 10);
		drawSwatch(group, bandsB, x - 12, yB + 10, 4, 10);
		svg.append(group);
	});

	host.append(svg);
}

export function renderCompareTable(host: HTMLElement, view: AlignedView): void {
	clear(host);
	if (view.columns.length === 0) {
		host.append(
			el("p", {
				class: "compare-empty",
				text: "No cord pairs recorded for this link.",
			}),
		);
		return;
	}
	const table = el("table", { class: "compare-table" });
	const thead = el("thead");
	const headRow = el("tr");
	for (const label of [
		"Cord A",
		"Cord B",
		"Value A",
		"Value B",
		"Δ length",
		"Color A / B",
		"Match",
	]) {
		headRow.append(el("th", { scope: "col", text: label }));
	}
	thead.append(headRow);
	const tbody = el("tbody");
	for (const column of view.columns) {
		const row = el("tr", column.match ? { class: "is-match" } : {});
		row.append(
			el("td", {}, [el("code", { text: column.cidA })]),
			el("td", {}, [el("code", { text: column.cidB })]),
			el("td", { class: "num", text: formatValue(column.valA) }),
			el("td", { class: "num", text: formatValue(column.valB) }),
			el("td", {
				class: "num",
				text:
					column.deltaLen == null
						? "-"
						: `${column.deltaLen > 0 ? "+" : ""}${column.deltaLen.toFixed(1)} cm`,
			}),
			el("td", {}, [
				el("span", {
					class: "color-pair",
					text: `${column.colorA} / ${column.colorB}`,
				}),
			]),
			el("td", { class: "match-cell" }, [
				el("span", {
					class: column.match ? "match-pill is-match" : "match-pill",
					text: column.match ? "equal" : column.type.replaceAll("_", " "),
				}),
			]),
		);
		tbody.append(row);
	}
	table.append(thead, tbody);
	host.append(table);
}

export function renderLinkSummary(host: HTMLElement, view: AlignedView): void {
	clear(host);
	const link = view.link;
	const dl = el("dl", { class: "link-facts" });
	const add = (label: string, text: string) => {
		dl.append(el("dt", { text: label }), el("dd", { text }));
	};
	add("Relation", `${linkKindLabel(link.kind)} · ${link.cls}`);
	add(
		"Orientation",
		view.mirrored
			? "B mirrored (reverse)"
			: link.orient === "undirected"
				? "Undirected"
				: "Forward",
	);
	add("Score", formatScore(link.score));
	add("p / q", `${formatP(link.p)} / ${formatP(link.q)}`);
	add("p (FWER)", formatP(link.p_fwer));
	add("Pairs", `${view.matched} of ${view.declared} resolved`);
	if (link.citation) add("Citation", link.citation);
	if (link.evidence) add("Evidence", link.evidence);
	host.append(dl);
}
