import {
	type DiscRow,
	type FlagRow,
	formatCm,
	formatInt,
	type Khipu,
	knotGlyphKind,
	parseDisc,
	parseFlags,
} from "./data";
import type { CordGeom, DiagramModel, KnotGeom } from "./diagram";
import { clamp, clear, el, setText, svgEl } from "./dom";
import {
	type DiffClass,
	initialOverlayState,
	type OverlayData,
	type OverlayState,
} from "./overlays";
import {
	type ColorBand,
	colorGradientX,
	onThemeChange,
	parseColorCode,
	themeColors,
} from "./palette";

export interface DiagramOptions {
	khipu: Khipu;
	overlays: OverlayData;
	palette: Record<string, string>;
	layoutMs?: number;
}

export interface DiagramHandle {
	setOverlayState(state: OverlayState): void;
	fit(): void;
	destroy(): void;
	readonly engine: "svg" | "canvas";
}

interface Transform {
	scale: number;
	cx: number;
	cy: number;
}

const GRID_CM = 6;

function distanceToSegment(
	px: number,
	py: number,
	x1: number,
	y1: number,
	x2: number,
	y2: number,
): number {
	const dx = x2 - x1;
	const dy = y2 - y1;
	const lengthSq = dx * dx + dy * dy;
	if (lengthSq === 0) return Math.hypot(px - x1, py - y1);
	let t = ((px - x1) * dx + (py - y1) * dy) / lengthSq;
	t = Math.max(0, Math.min(1, t));
	return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function bandSegments(bands: ColorBand[]): ColorBand[] {
	if (bands.length === 1) return bands;
	return [...bands, ...bands];
}

function formatValue(value: number | null | undefined): string {
	if (value == null) return "-";
	return Number.isInteger(value) ? formatInt(value) : String(value);
}

function buildGrid(model: DiagramModel): Map<string, number[]> {
	const grid = new Map<string, number[]>();
	const insert = (key: string, index: number) => {
		const bucket = grid.get(key);
		if (bucket) {
			if (bucket[bucket.length - 1] !== index) bucket.push(index);
		} else {
			grid.set(key, [index]);
		}
	};
	model.cords.forEach((cord, index) => {
		const length = Math.hypot(cord.x1 - cord.x0, cord.y1 - cord.y0);
		const steps = Math.max(2, Math.min(24, Math.ceil(length / 2)));
		for (let step = 0; step <= steps; step++) {
			const t = step / steps;
			const x = cord.x0 + (cord.x1 - cord.x0) * t;
			const y = cord.y0 + (cord.y1 - cord.y0) * t;
			insert(`${Math.floor(x / GRID_CM)}:${Math.floor(y / GRID_CM)}`, index);
		}
	});
	return grid;
}

function hitTest(
	model: DiagramModel,
	grid: Map<string, number[]>,
	x: number,
	y: number,
	tolerance: number,
): number | null {
	const gx = Math.floor(x / GRID_CM);
	const gy = Math.floor(y / GRID_CM);
	let best: number | null = null;
	let bestDistance = tolerance;
	for (let ix = gx - 1; ix <= gx + 1; ix++) {
		for (let iy = gy - 1; iy <= gy + 1; iy++) {
			const bucket = grid.get(`${ix}:${iy}`);
			if (!bucket) continue;
			for (const index of bucket) {
				const cord = model.cords[index];
				const distance = distanceToSegment(
					x,
					y,
					cord.x0,
					cord.y0,
					cord.x1,
					cord.y1,
				);
				if (distance < bestDistance) {
					bestDistance = distance;
					best = index;
				}
			}
		}
	}
	return best;
}

interface DiffStyles {
	differ: string;
	register_shift: string;
	single: string;
}

function diffStyle(
	cls: DiffClass,
	colors: DiffStyles,
): { color: string; dash: boolean } {
	if (cls === "differ") return { color: colors.differ, dash: false };
	if (cls === "register_shift")
		return { color: colors.register_shift, dash: false };
	return { color: colors.single, dash: true };
}

function cordBands(
	cord: CordGeom,
	palette: Record<string, string>,
): ColorBand[] {
	const okr = cord.cord.col_okr;
	const kfg = cord.cord.col_kfg;
	if (okr == null && kfg == null) return cord.bands;
	if (okr == null || kfg == null || okr === kfg) {
		return parseColorCode(okr ?? kfg, palette);
	}
	return parseColorCode(`${okr}/${kfg}`, palette);
}

export function mountDiagram(
	frame: HTMLElement,
	model: DiagramModel,
	options: DiagramOptions,
): DiagramHandle {
	const hostNode = frame.querySelector<HTMLElement>("[data-canvas]");
	const tooltipNode = frame.querySelector<HTMLElement>("[data-tooltip]");
	const status = frame.querySelector<HTMLElement>("[data-status]");
	const renderMeta = frame.querySelector<HTMLElement>("[data-render-meta]");
	if (!hostNode || !tooltipNode)
		throw new Error("Diagram frame is missing its canvas or tooltip");
	const host = hostNode;
	const tooltip = tooltipNode;

	const engine: "svg" | "canvas" = model.cords.length > 400 ? "canvas" : "svg";
	const overlayState: OverlayState = initialOverlayState();
	const grid = buildGrid(model);
	const discByCid = new Map<string, DiscRow[]>();
	for (const disc of parseDisc(options.khipu)) {
		const list = discByCid.get(disc[0]) ?? [];
		list.push(disc);
		discByCid.set(disc[0], list);
	}
	const flagsByEntity = new Map<string, FlagRow[]>();
	for (const flag of parseFlags(options.khipu)) {
		const list = flagsByEntity.get(flag[0]) ?? [];
		list.push(flag);
		flagsByEntity.set(flag[0], list);
	}

	let width = Math.max(1, host.clientWidth);
	let height = Math.max(1, host.clientHeight);
	let transform: Transform = {
		scale: 1,
		cx: model.width / 2,
		cy: model.height / 2,
	};
	let fitScale = 1;
	let userZoomed = false;
	let hoverIndex: number | null = null;
	let selectedIndex: number | null = null;
	let pinned = false;
	let lastPointer = { x: 0, y: 0 };
	let destroyed = false;
	let dragging = false;
	let dragged = false;
	let dragStart = { x: 0, y: 0 };

	const colors = themeColors();
	const diffStyles: DiffStyles = {
		differ: colors.diff,
		register_shift: colors.shift,
		single: colors.single,
	};

	const canvas =
		engine === "canvas"
			? el("canvas", { class: "diagram-canvas-el", "aria-hidden": "true" })
			: null;
	const ctx = canvas?.getContext("2d", { alpha: true }) ?? null;
	const svg =
		engine === "svg"
			? svgEl("svg", {
					class: "diagram-svg",
					role: "img",
					"aria-label": `${model.cordCount} cords`,
				})
			: null;
	const svgGroup = svg ? svgEl("g") : null;
	if (svg && svgGroup) {
		svg.append(svgGroup);
		host.append(svg);
	}
	if (canvas) host.append(canvas);

	const orderedIndices = [...model.cords.keys()].sort((a, b) => {
		const ca = model.cords[a];
		const cb = model.cords[b];
		return ca.x0 - cb.x0 || ca.y0 - cb.y0;
	});

	function toScreen(x: number, y: number): { x: number; y: number } {
		return {
			x: width / 2 + (x - transform.cx) * transform.scale,
			y: height / 2 + (y - transform.cy) * transform.scale,
		};
	}

	function toModel(x: number, y: number): { x: number; y: number } {
		return {
			x: transform.cx + (x - width / 2) / transform.scale,
			y: transform.cy + (y - height / 2) / transform.scale,
		};
	}

	function fit() {
		width = Math.max(1, host.clientWidth);
		height = Math.max(1, host.clientHeight);
		fitScale = Math.min(width / model.width, height / model.height);
		fitScale = Math.max(0.4, Math.min(48, fitScale));
		transform = { scale: fitScale, cx: model.width / 2, cy: model.height / 2 };
		userZoomed = false;
		draw();
	}

	function clampTransform() {
		const minScale = fitScale * 0.35;
		const maxScale = Math.max(fitScale * 40, 60);
		transform.scale = clamp(transform.scale, minScale, maxScale);
		const marginX = model.width * 0.23;
		const marginY = model.height * 0.23;
		transform.cx = clamp(transform.cx, -marginX, model.width + marginX);
		transform.cy = clamp(transform.cy, -marginY, model.height + marginY);
	}

	function zoomAt(factor: number, px: number, py: number) {
		const before = toModel(px, py);
		transform.scale *= factor;
		clampTransform();
		transform.cx = before.x - (px - width / 2) / transform.scale;
		transform.cy = before.y - (py - height / 2) / transform.scale;
		userZoomed = true;
		clampTransform();
		draw();
	}

	function resize() {
		const nextWidth = Math.max(1, host.clientWidth);
		const nextHeight = Math.max(1, host.clientHeight);
		if (nextWidth === width && nextHeight === height) return;
		width = nextWidth;
		height = nextHeight;
		if (!userZoomed) fit();
		else {
			clampTransform();
			draw();
		}
	}

	function drawPrimary(kind: "svg" | "canvas") {
		const primary = model.primary;
		const bands = bandSegments(primary.bands);
		const widthPx = Math.max(1.2, 0.16 * transform.scale);
		const backingPx = widthPx + 1.4;
		if (kind === "svg" && svgGroup) {
			svgGroup.append(
				svgEl("line", {
					x1: primary.x0,
					y1: primary.y,
					x2: primary.x1,
					y2: primary.y,
					stroke: colors.text,
					"stroke-width": backingPx / transform.scale,
					"stroke-linecap": "butt",
					opacity: 0.16,
				}),
			);
		} else if (ctx) {
			ctx.globalAlpha = 0.16;
			ctx.strokeStyle = colors.text;
			ctx.lineWidth = backingPx / transform.scale;
			ctx.beginPath();
			ctx.moveTo(primary.x0, primary.y);
			ctx.lineTo(primary.x1, primary.y);
			ctx.stroke();
			ctx.globalAlpha = 1;
		}
		const segmentWidth = (primary.x1 - primary.x0) / bands.length;
		bands.forEach((band, index) => {
			const x0 = primary.x0 + segmentWidth * index;
			const x1 = x0 + segmentWidth;
			if (kind === "svg" && svgGroup) {
				svgGroup.append(
					svgEl("line", {
						x1: x0,
						y1: primary.y,
						x2: x1,
						y2: primary.y,
						stroke: band.hex,
						"stroke-width": widthPx / transform.scale,
						"stroke-linecap": "butt",
					}),
				);
			} else if (ctx) {
				ctx.strokeStyle = band.hex;
				ctx.lineWidth = widthPx / transform.scale;
				ctx.beginPath();
				ctx.moveTo(x0, primary.y);
				ctx.lineTo(x1, primary.y);
				ctx.stroke();
			}
		});
	}

	function cordSegments(
		cord: CordGeom,
	): { x0: number; y0: number; x1: number; y1: number; color: string }[] {
		const bands = cordBands(cord, options.palette);
		const segments = bands.length;
		const out: {
			x0: number;
			y0: number;
			x1: number;
			y1: number;
			color: string;
		}[] = [];
		const solid = cord.missingLength ? 0.85 : 1;
		for (let index = 0; index < segments; index++) {
			const start = (index / segments) * solid;
			const end = ((index + 1) / segments) * solid;
			out.push({
				x0: cord.x0 + (cord.x1 - cord.x0) * start,
				y0: cord.y0 + (cord.y1 - cord.y0) * start,
				x1: cord.x0 + (cord.x1 - cord.x0) * end,
				y1: cord.y0 + (cord.y1 - cord.y0) * end,
				color: bands[index % bands.length].hex,
			});
		}
		return out;
	}

	function drawCord(cordIndex: number, kind: "svg" | "canvas") {
		const cord = model.cords[cordIndex];
		const baseWidthPx = Math.max(0.9, Math.min(3.2, 0.14 * transform.scale));
		const backingPx = baseWidthPx + 1.3;
		const backingAlpha = colors.dark ? 0.14 : 0.22;
		if (kind === "svg" && svgGroup) {
			svgGroup.append(
				svgEl("line", {
					x1: cord.x0,
					y1: cord.y0,
					x2: cord.x1,
					y2: cord.y1,
					stroke: colors.text,
					"stroke-width": backingPx / transform.scale,
					"stroke-linecap": "round",
					opacity: backingAlpha,
				}),
			);
		} else if (ctx) {
			ctx.globalAlpha = backingAlpha;
			ctx.strokeStyle = colors.text;
			ctx.lineWidth = backingPx / transform.scale;
			ctx.beginPath();
			ctx.moveTo(cord.x0, cord.y0);
			ctx.lineTo(cord.x1, cord.y1);
			ctx.stroke();
			ctx.globalAlpha = 1;
		}
		const selected = cordIndex === selectedIndex;
		const hovered = cordIndex === hoverIndex;
		if (selected || hovered) {
			const widthPx = baseWidthPx + (selected ? 4 : 2.4);
			const color = selected ? colors.accent : colors.mutedStrong;
			if (kind === "svg" && svgGroup) {
				svgGroup.append(
					svgEl("line", {
						x1: cord.x0,
						y1: cord.y0,
						x2: cord.x1,
						y2: cord.y1,
						stroke: color,
						"stroke-width": widthPx / transform.scale,
						"stroke-linecap": "round",
						opacity: selected ? 0.85 : 0.4,
					}),
				);
			} else if (ctx) {
				ctx.globalAlpha = selected ? 0.85 : 0.4;
				ctx.strokeStyle = color;
				ctx.lineWidth = widthPx / transform.scale;
				ctx.beginPath();
				ctx.moveTo(cord.x0, cord.y0);
				ctx.lineTo(cord.x1, cord.y1);
				ctx.stroke();
				ctx.globalAlpha = 1;
			}
		}
		for (const segment of cordSegments(cord)) {
			if (kind === "svg" && svgGroup) {
				svgGroup.append(
					svgEl("line", {
						x1: segment.x0,
						y1: segment.y0,
						x2: segment.x1,
						y2: segment.y1,
						stroke: segment.color,
						"stroke-width": baseWidthPx / transform.scale,
						"stroke-linecap": "round",
					}),
				);
			} else if (ctx) {
				ctx.strokeStyle = segment.color;
				ctx.lineWidth = baseWidthPx / transform.scale;
				ctx.beginPath();
				ctx.moveTo(segment.x0, segment.y0);
				ctx.lineTo(segment.x1, segment.y1);
				ctx.stroke();
			}
		}
		if (cord.missingLength) {
			const start = 0.85;
			const x0 = cord.x0 + (cord.x1 - cord.x0) * start;
			const y0 = cord.y0 + (cord.y1 - cord.y0) * start;
			const dash = 2.2 / transform.scale;
			if (kind === "svg" && svgGroup) {
				svgGroup.append(
					svgEl("line", {
						x1: x0,
						y1: y0,
						x2: cord.x1,
						y2: cord.y1,
						stroke: colors.muted,
						"stroke-width": baseWidthPx / transform.scale,
						"stroke-dasharray": `${dash} ${dash}`,
						"stroke-linecap": "round",
					}),
				);
			} else if (ctx) {
				ctx.strokeStyle = colors.muted;
				ctx.lineWidth = baseWidthPx / transform.scale;
				ctx.setLineDash([dash, dash]);
				ctx.beginPath();
				ctx.moveTo(x0, y0);
				ctx.lineTo(cord.x1, cord.y1);
				ctx.stroke();
				ctx.setLineDash([]);
			}
		}
	}

	function drawDiffOverlay(kind: "svg" | "canvas") {
		if (!overlayState.diffs) return;
		for (let index = 0; index < model.cords.length; index++) {
			const cord = model.cords[index];
			const cls = options.overlays.diffByCid.get(cord.cord.cid);
			if (!cls) continue;
			const style = diffStyle(cls, diffStyles);
			const widthPx = Math.max(2.6, Math.min(9, 0.34 * transform.scale));
			if (kind === "svg" && svgGroup) {
				svgGroup.append(
					svgEl("line", {
						x1: cord.x0,
						y1: cord.y0,
						x2: cord.x1,
						y2: cord.y1,
						stroke: style.color,
						"stroke-width": widthPx / transform.scale,
						"stroke-linecap": "round",
						opacity: cls === "single" ? 0.35 : 0.32,
						"stroke-dasharray": style.dash
							? `${2.4 / transform.scale} ${2 / transform.scale}`
							: null,
					}),
				);
			} else if (ctx) {
				ctx.globalAlpha = cls === "single" ? 0.35 : 0.32;
				ctx.strokeStyle = style.color;
				ctx.lineWidth = widthPx / transform.scale;
				if (style.dash)
					ctx.setLineDash([2.4 / transform.scale, 2 / transform.scale]);
				ctx.beginPath();
				ctx.moveTo(cord.x0, cord.y0);
				ctx.lineTo(cord.x1, cord.y1);
				ctx.stroke();
				ctx.setLineDash([]);
				ctx.globalAlpha = 1;
			}
		}
	}

	function drawK8Ticks(kind: "svg" | "canvas") {
		if (!overlayState.k8) return;
		for (const boundary of model.boundaries) {
			const tickHeight = Math.max(
				1.4,
				boundary.gap * (boundary.topq ? 1.4 : 0.7),
			);
			const y0 = model.primary.y - tickHeight / 2;
			const y1 = model.primary.y + tickHeight / 2;
			const color = boundary.topq ? colors.accent : colors.muted;
			const widthPx = boundary.topq ? 2 : 1;
			const dash = `${1.6 / transform.scale} ${1.6 / transform.scale}`;
			if (kind === "svg" && svgGroup) {
				svgGroup.append(
					svgEl("line", {
						x1: boundary.x,
						y1: y0,
						x2: boundary.x,
						y2: y1,
						stroke: color,
						"stroke-width": widthPx / transform.scale,
						"stroke-dasharray": dash,
						opacity: boundary.topq ? 0.9 : 0.5,
					}),
				);
			} else if (ctx) {
				ctx.strokeStyle = color;
				ctx.lineWidth = widthPx / transform.scale;
				ctx.setLineDash([1.6 / transform.scale, 1.6 / transform.scale]);
				ctx.globalAlpha = boundary.topq ? 0.9 : 0.5;
				ctx.beginPath();
				ctx.moveTo(boundary.x, y0);
				ctx.lineTo(boundary.x, y1);
				ctx.stroke();
				ctx.setLineDash([]);
				ctx.globalAlpha = 1;
			}
			if (boundary.topq) {
				const markerR = 2 / transform.scale;
				if (kind === "svg" && svgGroup) {
					svgGroup.append(
						svgEl("circle", {
							cx: boundary.x,
							cy: model.primary.y,
							r: markerR,
							fill: colors.accent,
							opacity: 0.9,
						}),
					);
				} else if (ctx) {
					ctx.fillStyle = colors.accent;
					ctx.globalAlpha = 0.9;
					ctx.beginPath();
					ctx.arc(boundary.x, model.primary.y, markerR, 0, Math.PI * 2);
					ctx.fill();
					ctx.globalAlpha = 1;
				}
			}
		}
	}

	function drawK10(kind: "svg" | "canvas") {
		if (!overlayState.k10) return;
		for (let index = 0; index < model.cords.length; index++) {
			const cord = model.cords[index];
			const match = options.overlays.k10ByCid.get(cord.cord.cid);
			if (!match) continue;
			const widthPx = Math.max(2, Math.min(7, 0.26 * transform.scale));
			if (kind === "svg" && svgGroup) {
				svgGroup.append(
					svgEl("line", {
						x1: cord.x0,
						y1: cord.y0,
						x2: cord.x1,
						y2: cord.y1,
						stroke: colors.accent,
						"stroke-width": widthPx / transform.scale,
						"stroke-linecap": "round",
						opacity: 0.45,
					}),
				);
				svgGroup.append(
					svgEl("circle", {
						cx: cord.x0,
						cy: cord.y0 + 0.9,
						r:
							Math.max(2, Math.min(5, 0.3 * transform.scale)) / transform.scale,
						fill: colors.accent,
						opacity: 0.9,
					}),
				);
			} else if (ctx) {
				ctx.strokeStyle = colors.accent;
				ctx.lineWidth = widthPx / transform.scale;
				ctx.globalAlpha = 0.45;
				ctx.beginPath();
				ctx.moveTo(cord.x0, cord.y0);
				ctx.lineTo(cord.x1, cord.y1);
				ctx.stroke();
				ctx.globalAlpha = 0.9;
				ctx.fillStyle = colors.accent;
				ctx.beginPath();
				ctx.arc(
					cord.x0,
					cord.y0 + 0.9,
					Math.max(2, Math.min(5, 0.3 * transform.scale)) / transform.scale,
					0,
					Math.PI * 2,
				);
				ctx.fill();
				ctx.globalAlpha = 1;
			}
		}
	}

	function drawKnot(knot: KnotGeom, index: number, kind: "svg" | "canvas") {
		const cord = model.cords[knot.cordIndex];
		const bands = cordBands(cord, options.palette);
		const fill = bands[0].hex;
		const scale = transform.scale;
		const stroke = colors.text;
		const glyph = knotGlyphKind(knot.knot.type);
		if (glyph === "bar") {
			const rectWidthPx = Math.max(2.4, Math.min(12, 0.4 * scale));
			const rectHeightPx = Math.max(
				2.2,
				Math.max(1, knot.knot.turns ?? 1) * Math.max(1.2, 0.16 * scale),
			);
			const w = rectWidthPx / scale;
			const h = rectHeightPx / scale;
			if (kind === "svg" && svgGroup) {
				svgGroup.append(
					svgEl("rect", {
						x: knot.x - w / 2,
						y: knot.y - h / 2,
						width: w,
						height: h,
						rx: Math.min(w, h) / 2,
						fill,
						stroke,
						"stroke-width": 0.6 / scale,
						"stroke-opacity": 0.65,
					}),
				);
			} else if (ctx) {
				ctx.fillStyle = fill;
				ctx.strokeStyle = stroke;
				ctx.globalAlpha = 0.5;
				ctx.lineWidth = 0.6 / scale;
				ctx.beginPath();
				ctx.roundRect(knot.x - w / 2, knot.y - h / 2, w, h, Math.min(w, h) / 2);
				ctx.fill();
				ctx.stroke();
				ctx.globalAlpha = 1;
			}
			return;
		}
		const radiusPx = Math.max(
			glyph === "ring" ? 1.8 : 1.3,
			knot.radiusCm * scale,
		);
		const r = radiusPx / scale;
		if (kind === "svg" && svgGroup) {
			if (glyph === "ring") {
				svgGroup.append(
					svgEl("circle", {
						cx: knot.x,
						cy: knot.y,
						r,
						fill: "none",
						stroke: stroke,
						"stroke-opacity": 0.55,
						"stroke-width": Math.max(2.4, radiusPx / 2) / scale,
					}),
				);
			}
			svgGroup.append(
				svgEl("circle", {
					cx: knot.x,
					cy: knot.y,
					r,
					fill: glyph === "ring" ? "none" : fill,
					stroke: glyph === "ring" ? fill : stroke,
					"stroke-width": Math.max(1, radiusPx / 3) / scale,
					"stroke-opacity": glyph === "ring" ? 1 : 0.65,
					"data-knot": index,
				}),
			);
		} else if (ctx) {
			ctx.beginPath();
			ctx.arc(knot.x, knot.y, r, 0, Math.PI * 2);
			if (glyph === "ring") {
				ctx.strokeStyle = stroke;
				ctx.globalAlpha = 0.55;
				ctx.lineWidth = Math.max(2.4, radiusPx / 2) / scale;
				ctx.stroke();
				ctx.globalAlpha = 1;
				ctx.strokeStyle = fill;
				ctx.lineWidth = Math.max(1, radiusPx / 3) / scale;
				ctx.stroke();
			} else {
				ctx.fillStyle = fill;
				ctx.fill();
				ctx.globalAlpha = 0.5;
				ctx.strokeStyle = stroke;
				ctx.lineWidth = 0.6 / scale;
				ctx.stroke();
				ctx.globalAlpha = 1;
			}
		}
	}

	function drawSvg() {
		if (!svgGroup) return;
		clear(svgGroup);
		drawDiffOverlay("svg");
		drawPrimary("svg");
		for (let index = 0; index < model.cords.length; index++)
			drawCord(index, "svg");
		drawK10("svg");
		model.knots.forEach((knot, index) => {
			drawKnot(knot, index, "svg");
		});
		drawK8Ticks("svg");
		svgGroup.setAttribute(
			"transform",
			`translate(${width / 2 - transform.cx * transform.scale} ${height / 2 - transform.cy * transform.scale}) scale(${transform.scale})`,
		);
	}

	function drawCanvas() {
		if (!canvas || !ctx) return;
		const dpr = Math.min(window.devicePixelRatio || 1, 3);
		const pixelWidth = Math.max(1, Math.round(width * dpr));
		const pixelHeight = Math.max(1, Math.round(height * dpr));
		if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
			canvas.width = pixelWidth;
			canvas.height = pixelHeight;
		}
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.clearRect(0, 0, pixelWidth, pixelHeight);
		ctx.setTransform(
			dpr * transform.scale,
			0,
			0,
			dpr * transform.scale,
			dpr * (width / 2 - transform.cx * transform.scale),
			dpr * (height / 2 - transform.cy * transform.scale),
		);
		ctx.lineCap = "round";
		drawDiffOverlay("canvas");
		drawPrimary("canvas");
		for (let index = 0; index < model.cords.length; index++)
			drawCord(index, "canvas");
		drawK10("canvas");
		model.knots.forEach((knot, index) => {
			drawKnot(knot, index, "canvas");
		});
		drawK8Ticks("canvas");
	}

	function draw() {
		if (destroyed) return;
		if (engine === "svg") drawSvg();
		else drawCanvas();
	}

	function valueForTooltip(cord: CordGeom): number | null {
		return cord.cord.v ?? cord.cord.v_okr ?? cord.cord.v_kfg;
	}

	function showTooltip(index: number, px: number, py: number) {
		const cord = model.cords[index];
		const cid = cord.cord.cid;
		clear(tooltip);
		const bands = cordBands(cord, options.palette);
		const header = el("div", { class: "tip-head" }, [
			el("span", { class: "tip-cid", text: cid }),
			el("span", {
				class: "tip-swatch",
				"aria-hidden": "true",
				title: cord.cord.col_okr ?? cord.cord.col_kfg ?? "unrecorded",
			}),
			el("span", { class: "tip-path", text: cord.cord.path }),
		]);
		const swatch = header.querySelector<HTMLElement>(".tip-swatch");
		if (swatch) swatch.style.background = colorGradientX(bands);

		const knots = model.perCordKnots.get(index) ?? [];
		const knotCounts = new Map<string, number>();
		for (const knot of knots) {
			const key = knot.knot.type ?? "?";
			knotCounts.set(key, (knotCounts.get(key) ?? 0) + 1);
		}
		const knotSummary = knots.length
			? `${knots.length} (${[...knotCounts]
					.map(([type, count]) => `${count}${type}`)
					.join(" · ")})`
			: "None";
		const list = el("dl", { class: "tip-grid" });
		const add = (label: string, value: string) => {
			list.append(el("dt", { text: label }), el("dd", { text: value }));
		};
		add("Value", formatValue(valueForTooltip(cord)));
		add("OKR value", formatValue(cord.cord.v_okr));
		add("KFG value", formatValue(cord.cord.v_kfg));
		const okrColor = cord.cord.col_okr;
		const kfgColor = cord.cord.col_kfg;
		add(
			"Color",
			okrColor == null && kfgColor == null
				? "unrecorded"
				: okrColor == null
					? `${kfgColor} (KFG only)`
					: kfgColor == null
						? `${okrColor} (OKR only)`
						: okrColor === kfgColor
							? okrColor
							: `${okrColor} / ${kfgColor}`,
		);
		add(
			"Length",
			cord.missingLength
				? `${formatCm(cord.cord.len)} (inferred)`
				: formatCm(cord.cord.len),
		);
		add("Attachment", cord.cord.att ?? "-");
		add("Position", formatCm(cord.cord.pos));
		add("Twist", cord.cord.twist ?? "-");
		add("Knots", knotSummary);
		add("Group", cord.cord.g ?? "-");
		const discs = discByCid.get(cid) ?? [];
		if (discs.length > 0) {
			add(
				"Discrepancy",
				discs
					.map(
						(disc) =>
							`${disc[1]}: ${String(disc[2] ?? "-")} → ${String(disc[3] ?? "-")} (${disc[4]})`,
					)
					.join("; "),
			);
		}
		const flags = flagsByEntity.get(cid) ?? [];
		if (flags.length > 0)
			add("Flags", flags.map((flag) => `${flag[1]} (${flag[2]})`).join(", "));
		const match = options.overlays.k10ByCid.get(cid);
		tooltip.append(header, list);
		if (match) {
			const compare = el("a", {
				class: "tip-link",
				href: `/atlas/compare?a=${encodeURIComponent(options.khipu.id)}&b=${encodeURIComponent(match.otherId)}`,
				text: `Matched with ${match.otherCid} in ${match.otherId} →`,
			});
			tooltip.append(compare);
		}
		tooltip.hidden = false;
		tooltip.dataset.pinned = pinned ? "true" : "false";
		const rect = tooltip.getBoundingClientRect();
		const hostRect = host.getBoundingClientRect();
		let left = px + 14;
		let top = py + 14;
		if (left + rect.width > hostRect.width - 8) left = px - rect.width - 14;
		if (top + rect.height > hostRect.height - 8) top = py - rect.height - 14;
		tooltip.style.left = `${clamp(left, 8, Math.max(8, hostRect.width - rect.width - 8))}px`;
		tooltip.style.top = `${clamp(top, 8, Math.max(8, hostRect.height - rect.height - 8))}px`;
	}

	function hideTooltip() {
		tooltip.hidden = true;
		tooltip.dataset.pinned = "false";
	}

	const localPoint = (event: PointerEvent | WheelEvent) => {
		const rect = host.getBoundingClientRect();
		return { x: event.clientX - rect.left, y: event.clientY - rect.top };
	};

	function announce(index: number | null) {
		if (!status) return;
		if (index == null) {
			setText(status, "No cord selected");
			return;
		}
		const cord = model.cords[index];
		setText(
			status,
			`${cord.cord.cid}, ${formatValue(valueForTooltip(cord))}, ${formatCm(cord.cord.len)}, group ${cord.cord.g ?? "-"}`,
		);
	}

	function updateHover(index: number | null, event?: PointerEvent) {
		const changed = index !== hoverIndex;
		hoverIndex = index;
		if (changed) draw();
		if (index == null) {
			if (!pinned) hideTooltip();
			return;
		}
		if (event) lastPointer = localPoint(event);
		if (pinned && selectedIndex != null) return;
		showTooltip(index, lastPointer.x, lastPointer.y);
	}

	function select(index: number | null) {
		selectedIndex = index;
		pinned = index != null;
		if (index == null) hideTooltip();
		else {
			const cord = model.cords[index];
			const point = toScreen(cord.x0, cord.y0);
			lastPointer = { x: point.x, y: point.y };
			showTooltip(index, point.x, point.y);
		}
		announce(index);
		draw();
	}

	function focusCord(index: number) {
		const cord = model.cords[index];
		const targetScale = Math.max(transform.scale, fitScale * 5);
		transform.scale = targetScale;
		transform.cx = (cord.x0 + cord.x1) / 2;
		transform.cy = (cord.y0 + cord.y1) / 2;
		clampTransform();
		draw();
	}

	const onPointerDown = (event: PointerEvent) => {
		if (event.button !== 0) return;
		dragging = true;
		dragged = false;
		dragStart = { x: event.clientX, y: event.clientY };
		host.setPointerCapture(event.pointerId);
		host.classList.add("is-dragging");
	};

	const onPointerMove = (event: PointerEvent) => {
		if (dragging) {
			if (
				Math.hypot(event.clientX - dragStart.x, event.clientY - dragStart.y) > 3
			)
				dragged = true;
			if (dragged) {
				transform.cx -= (event.clientX - dragStart.x) / transform.scale;
				transform.cy -= (event.clientY - dragStart.y) / transform.scale;
				dragStart = { x: event.clientX, y: event.clientY };
				clampTransform();
				draw();
				return;
			}
		}
		const local = localPoint(event);
		const point = toModel(local.x, local.y);
		const index = hitTest(model, grid, point.x, point.y, 10 / transform.scale);
		lastPointer = local;
		updateHover(index, event);
	};

	const onPointerUp = (event: PointerEvent) => {
		if (!dragging) return;
		dragging = false;
		host.classList.remove("is-dragging");
		if (host.hasPointerCapture(event.pointerId))
			host.releasePointerCapture(event.pointerId);
		if (dragged) return;
		const local = localPoint(event);
		const point = toModel(local.x, local.y);
		const index = hitTest(model, grid, point.x, point.y, 12 / transform.scale);
		select(index);
		if (index != null) showTooltip(index, local.x, local.y);
	};

	const onPointerLeave = () => {
		hoverIndex = null;
		if (!pinned) hideTooltip();
		draw();
	};

	const onWheel = (event: WheelEvent) => {
		event.preventDefault();
		const factor = Math.exp(-event.deltaY * 0.0016);
		const local = localPoint(event);
		zoomAt(factor, local.x, local.y);
	};

	const onDoubleClick = () => fit();

	const onKeyDown = (event: KeyboardEvent) => {
		if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
			event.preventDefault();
			const current =
				selectedIndex == null ? -1 : orderedIndices.indexOf(selectedIndex);
			const nextIndex =
				event.key === "ArrowRight"
					? Math.min(orderedIndices.length - 1, current + 1)
					: Math.max(0, current - 1);
			const next = orderedIndices[nextIndex];
			if (next == null) return;
			select(next);
			focusCord(next);
			const point = toScreen(model.cords[next].x0, model.cords[next].y0);
			showTooltip(next, point.x, point.y);
			return;
		}
		if (event.key === "ArrowUp" || event.key === "ArrowDown") {
			event.preventDefault();
			const cord = selectedIndex != null ? model.cords[selectedIndex] : null;
			const groupIndex = cord
				? model.groups.findIndex((group) => group.gid === cord.cord.g)
				: -1;
			const nextGroup = clamp(
				groupIndex + (event.key === "ArrowDown" ? 1 : -1),
				0,
				model.groups.length - 1,
			);
			const group = model.groups[nextGroup];
			if (!group) return;
			const member = orderedIndices.find(
				(index) => model.cords[index].cord.g === group.gid,
			);
			if (member == null) return;
			select(member);
			focusCord(member);
			const point = toScreen(model.cords[member].x0, model.cords[member].y0);
			showTooltip(member, point.x, point.y);
			return;
		}
		if (event.key === "Home" || event.key === "End") {
			event.preventDefault();
			const index =
				orderedIndices[event.key === "Home" ? 0 : orderedIndices.length - 1];
			if (index == null) return;
			select(index);
			focusCord(index);
			const point = toScreen(model.cords[index].x0, model.cords[index].y0);
			showTooltip(index, point.x, point.y);
			return;
		}
		if (event.key === "Escape") {
			select(null);
			hoverIndex = null;
			hideTooltip();
			draw();
			return;
		}
		if (event.key === "+" || event.key === "=") {
			event.preventDefault();
			zoomAt(1.35, width / 2, height / 2);
			return;
		}
		if (event.key === "-" || event.key === "_") {
			event.preventDefault();
			zoomAt(1 / 1.35, width / 2, height / 2);
			return;
		}
		if (event.key === "0") {
			event.preventDefault();
			fit();
		}
	};

	const zoomButtons = frame.querySelectorAll<HTMLButtonElement>("[data-zoom]");
	const onZoomClick = (event: Event) => {
		const button = (event.target as HTMLElement).closest<HTMLButtonElement>(
			"[data-zoom]",
		);
		if (!button) return;
		const action = button.dataset.zoom;
		if (action === "in") zoomAt(1.35, width / 2, height / 2);
		else if (action === "out") zoomAt(1 / 1.35, width / 2, height / 2);
		else fit();
	};
	zoomButtons.forEach((button) => {
		button.addEventListener("click", onZoomClick);
	});

	host.addEventListener("pointerdown", onPointerDown);
	host.addEventListener("pointermove", onPointerMove);
	host.addEventListener("pointerup", onPointerUp);
	host.addEventListener("pointerleave", onPointerLeave);
	host.addEventListener("wheel", onWheel, { passive: false });
	host.addEventListener("dblclick", onDoubleClick);
	host.addEventListener("keydown", onKeyDown);
	host.addEventListener("pointerenter", () => {
		if (selectedIndex == null) announce(null);
	});

	const resizeObserver = new ResizeObserver(() => resize());
	resizeObserver.observe(host);
	const stopTheme = onThemeChange(() => {
		const next = themeColors();
		diffStyles.differ = next.diff;
		diffStyles.register_shift = next.shift;
		diffStyles.single = next.single;
		draw();
	});

	const start = performance.now();
	fit();
	const renderMs = performance.now() - start;
	frame.dataset.engine = engine;
	frame.dataset.cords = String(model.cordCount);
	frame.dataset.knots = String(model.knotCount);
	const layoutMs = options.layoutMs ?? 0;
	frame.dataset.renderMs = renderMs.toFixed(1);
	frame.dataset.layoutMs = layoutMs.toFixed(1);
	frame.dataset.totalMs = (renderMs + layoutMs).toFixed(1);
	if (renderMeta) {
		setText(
			renderMeta,
			`${engine === "canvas" ? "Canvas" : "SVG"} · ${formatInt(model.cordCount)} cords · ${(renderMs + layoutMs).toFixed(1)} ms`,
		);
	}
	host.setAttribute(
		"aria-label",
		`Khipu diagram, ${model.cordCount} cords and ${model.knotCount} knots. Use arrow keys to move between cords.`,
	);

	const handle: DiagramHandle = {
		engine,
		setOverlayState(state: OverlayState) {
			Object.assign(overlayState, state);
			draw();
		},
		fit,
		destroy() {
			destroyed = true;
			resizeObserver.disconnect();
			stopTheme();
			host.removeEventListener("pointerdown", onPointerDown);
			host.removeEventListener("pointermove", onPointerMove);
			host.removeEventListener("pointerup", onPointerUp);
			host.removeEventListener("pointerleave", onPointerLeave);
			host.removeEventListener("wheel", onWheel);
			host.removeEventListener("dblclick", onDoubleClick);
			host.removeEventListener("keydown", onKeyDown);
			zoomButtons.forEach((button) => {
				button.removeEventListener("click", onZoomClick);
			});
			clear(host);
			hideTooltip();
		},
	};
	return handle;
}
