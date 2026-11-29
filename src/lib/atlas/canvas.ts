import {
	type CordGeom,
	type DiagramModel,
	type KnotGeom,
	pointAt,
} from "./diagram";
import {
	type DiffClass,
	defaultOverlays,
	type LinkMark,
	OVERLAY_NAMES,
	type OverlayState,
	type SpacingRow,
} from "./overlays";
import { type ColorBand, type ThemeColors, themeColors } from "./palette";

const NS = "http://www.w3.org/2000/svg";
const SVG_ENGINE_LIMIT = 400;
const MAX_ZOOM = 200;

export interface DiagramViewport {
	x: number;
	y: number;
	zoom: number;
}

export interface DiagramRenderOptions {
	overlays?: Partial<OverlayState>;
	selected?: string | null;
	compact?: boolean;
	interactive?: boolean;
	onSelect?: (cid: string | null) => void;
	diffByCid?: Map<string, DiffClass>;
	linkByCid?: Map<string, LinkMark>;
	spacings?: SpacingRow[];
}

export interface DiagramHandle {
	readonly engine: "svg" | "canvas";
	readonly container: HTMLElement;
	setModel(model: DiagramModel): void;
	setOverlays(overlays: OverlayState): void;
	setSelected(cid: string | null): void;
	setAuxiliary(data: {
		diffByCid?: Map<string, DiffClass>;
		linkByCid?: Map<string, LinkMark>;
		spacings?: SpacingRow[];
	}): void;
	setViewport(viewport: DiagramViewport): void;
	viewport(): DiagramViewport;
	fit(): DiagramViewport;
	zoomBy(factor: number, at?: { x: number; y: number }): DiagramViewport;
	pointOf(cid: string): { x: number; y: number } | null;
	toScreen(point: { x: number; y: number }): { x: number; y: number };
	toCanvas(clientX: number, clientY: number): { x: number; y: number };
	bounds(): { left: number; top: number; right: number; bottom: number };
	size(): { width: number; height: number };
	destroy(): void;
}

interface Auxiliary {
	diffByCid: Map<string, DiffClass>;
	linkByCid: Map<string, LinkMark>;
	spacings: SpacingRow[];
}

function el<K extends keyof SVGElementTagNameMap>(
	tag: K,
	attrs: Record<string, string | number | undefined>,
): SVGElementTagNameMap[K] {
	const node = document.createElementNS(NS, tag);
	for (const [name, value] of Object.entries(attrs)) {
		if (value == null) continue;
		node.setAttribute(name, String(value));
	}
	return node;
}

function round(value: number): string {
	return String(Math.round(value * 1000) / 1000);
}

function pathOf(pts: readonly [number, number][]): string {
	const parts: string[] = [];
	pts.forEach((point, index) => {
		parts.push(
			`${index === 0 ? "M" : "L"}${round(point[0])} ${round(point[1])}`,
		);
	});
	return parts.join(" ");
}

function polylineLength(pts: readonly [number, number][]): number {
	let total = 0;
	for (let i = 1; i < pts.length; i++) {
		total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
	}
	return total;
}

export function slicePolyline(
	pts: readonly [number, number][],
	start: number,
	end: number,
): [number, number][] {
	const copy = pts.map((point): [number, number] => [point[0], point[1]]);
	if (pts.length < 2) return copy;
	const total = polylineLength(pts);
	if (total <= 0) return copy;
	const from = Math.max(0, Math.min(1, start)) * total;
	const to = Math.max(0, Math.min(1, end)) * total;
	const out: [number, number][] = [];
	let walked = 0;
	for (let i = 1; i < pts.length; i++) {
		const segment = Math.hypot(
			pts[i][0] - pts[i - 1][0],
			pts[i][1] - pts[i - 1][1],
		);
		const segmentStart = walked;
		const segmentEnd = walked + segment;
		if (segment > 0 && segmentEnd >= from && segmentStart <= to) {
			const t0 = Math.max(0, (from - segmentStart) / segment);
			const t1 = Math.min(1, (to - segmentStart) / segment);
			const at = (t: number): [number, number] => [
				pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t,
				pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t,
			];
			if (out.length === 0) out.push(at(t0));
			out.push(at(t1));
		}
		walked = segmentEnd;
	}
	if (out.length >= 2) return out;
	return out.length === 1 ? [out[0], out[0]] : [];
}

function knotScreenSize(knot: KnotGeom): { radius: number; barWidth: number } {
	if (knot.kind === "ring") return { radius: 3.2, barWidth: 0 };
	if (knot.kind === "bar") {
		const turns = Math.min(4, Math.max(1, knot.turns ?? 1));
		return { radius: 0, barWidth: Math.min(4.2, 2.2 + turns * 0.5) };
	}
	return { radius: 2.2, barWidth: 0 };
}

function cordWidth(geom: CordGeom): number {
	if (geom.kind === "top") return 1.2;
	if (geom.depth >= 3) return 0.7;
	return 1;
}

function clampZoom(zoom: number): number {
	return Math.min(MAX_ZOOM, Math.max(0.05, zoom));
}

const VALUE_LABEL_LIMIT = 120;

interface ValueLabel {
	text: string;
	x: number;
	y: number;
	dir: -1 | 1;
}

function valueLabels(model: DiagramModel): ValueLabel[] {
	const labels: ValueLabel[] = [];
	for (const geom of model.cords) {
		if (geom.depth !== 1 || geom.value == null) continue;
		if (geom.kind !== "pendant" && geom.kind !== "top") continue;
		const end = geom.pts[geom.pts.length - 1];
		labels.push({
			text: Number.isInteger(geom.value)
				? String(geom.value)
				: geom.value.toFixed(1),
			x: end[0],
			y: end[1],
			dir: geom.dir,
		});
	}
	return labels.sort((a, b) => a.x - b.x);
}

function showsValueLabels(model: DiagramModel, zoom: number): boolean {
	if (model.cords.length > VALUE_LABEL_LIMIT) return false;
	return model.mode === "schematic" || zoom >= 1.6;
}

function mergeOverlays(
	overlays: Partial<OverlayState> | undefined,
): OverlayState {
	const state = defaultOverlays();
	if (overlays == null) return state;
	for (const name of OVERLAY_NAMES) {
		const value = overlays[name];
		if (typeof value === "boolean") state[name] = value;
	}
	return state;
}

function distanceToSegment(
	geom: CordGeom,
	point: { x: number; y: number },
): number {
	let best = Number.POSITIVE_INFINITY;
	for (let i = 1; i < geom.pts.length; i++) {
		const [x1, y1] = geom.pts[i - 1];
		const [x2, y2] = geom.pts[i];
		const dx = x2 - x1;
		const dy = y2 - y1;
		const lengthSquared = dx * dx + dy * dy;
		const t =
			lengthSquared === 0
				? 0
				: Math.max(
						0,
						Math.min(
							1,
							((point.x - x1) * dx + (point.y - y1) * dy) / lengthSquared,
						),
					);
		const distance = Math.hypot(
			point.x - (x1 + t * dx),
			point.y - (y1 + t * dy),
		);
		if (distance < best) best = distance;
	}
	return best;
}

function bandsAlong(
	bands: ColorBand[],
	x0: number,
	x1: number,
): { x0: number; x1: number; hex: string }[] {
	if (bands.length <= 1) return [];
	const span = x1 - x0;
	return bands.map((band, index) => ({
		x0: x0 + (span * index) / bands.length,
		x1: x0 + (span * (index + 1)) / bands.length,
		hex: band.hex,
	}));
}

function subscribeTheme(callback: () => void): () => void {
	if (typeof MutationObserver === "undefined") return () => {};
	const observer = new MutationObserver((records) => {
		for (const record of records) {
			if (record.attributeName === "data-theme") {
				callback();
				return;
			}
		}
	});
	observer.observe(document.documentElement, {
		attributes: true,
		attributeFilter: ["data-theme"],
	});
	return () => observer.disconnect();
}

abstract class BaseEngine implements DiagramHandle {
	abstract readonly engine: "svg" | "canvas";
	readonly container: HTMLElement;
	protected host: HTMLElement;
	protected model: DiagramModel;
	protected options: DiagramRenderOptions;
	protected overlays: OverlayState;
	protected aux: Auxiliary;
	protected selected: string | null;
	protected view: DiagramViewport = { x: 0, y: 0, zoom: 1 };
	protected colors: ThemeColors = themeColors();
	protected observer: ResizeObserver | null = null;
	protected themeOff: (() => void) | null = null;
	protected destroyed = false;
	protected onSelect?: (cid: string | null) => void;

	constructor(
		host: HTMLElement,
		model: DiagramModel,
		options: DiagramRenderOptions,
	) {
		this.host = host;
		this.model = model;
		this.options = options;
		this.overlays = mergeOverlays(options.overlays);
		this.selected = options.selected ?? null;
		this.aux = {
			diffByCid: options.diffByCid ?? new Map(),
			linkByCid: options.linkByCid ?? new Map(),
			spacings: options.spacings ?? [],
		};
		this.onSelect = options.onSelect;
		this.container = document.createElement("div");
		this.container.dataset.overlays = OVERLAY_NAMES.filter(
			(name) => this.overlays[name],
		).join(" ");
		Object.assign(this.container.style, {
			position: "relative",
			width: "100%",
			height: "100%",
			overflow: "hidden",
			touchAction: "none",
			cursor: options.interactive === false ? "default" : "grab",
		});
		host.appendChild(this.container);
	}

	abstract render(): void;
	abstract pointOf(cid: string): { x: number; y: number } | null;
	protected abstract observeSize(): void;

	size(): { width: number; height: number } {
		const width = this.host.clientWidth || this.container.clientWidth || 720;
		const height = this.host.clientHeight || this.container.clientHeight || 420;
		return { width: Math.max(120, width), height: Math.max(120, height) };
	}

	bounds(): { left: number; top: number; right: number; bottom: number } {
		const model = this.model;
		const padX = model.empty ? 1 : Math.max(0.6, model.width * 0.04);
		const padY = this.options.compact
			? 0.6
			: Math.max(0.8, model.height * 0.08);
		return {
			left: model.bbox.left - padX,
			top: model.bbox.top - padY,
			right: model.bbox.right + padX,
			bottom: model.bbox.bottom + padY,
		};
	}

	setModel(model: DiagramModel): void {
		this.model = model;
		this.render();
	}

	setOverlays(overlays: OverlayState): void {
		this.overlays = overlays;
		this.container.dataset.overlays = OVERLAY_NAMES.filter(
			(name) => overlays[name],
		).join(" ");
		this.render();
	}

	setSelected(cid: string | null): void {
		this.selected = cid;
		this.render();
	}

	setAuxiliary(data: {
		diffByCid?: Map<string, DiffClass>;
		linkByCid?: Map<string, LinkMark>;
		spacings?: SpacingRow[];
	}): void {
		this.aux = {
			diffByCid: data.diffByCid ?? this.aux.diffByCid,
			linkByCid: data.linkByCid ?? this.aux.linkByCid,
			spacings: data.spacings ?? this.aux.spacings,
		};
		this.render();
	}

	viewport(): DiagramViewport {
		return { ...this.view };
	}

	setViewport(viewport: DiagramViewport): void {
		this.view = {
			x: viewport.x,
			y: viewport.y,
			zoom: clampZoom(viewport.zoom),
		};
		this.render();
	}

	toScreen(point: { x: number; y: number }): { x: number; y: number } {
		return {
			x: (point.x - this.model.minX) * this.view.zoom + this.view.x,
			y: (point.y - this.model.minY) * this.view.zoom + this.view.y,
		};
	}

	toCanvas(clientX: number, clientY: number): { x: number; y: number } {
		const box = this.container.getBoundingClientRect();
		return {
			x: (clientX - box.left - this.view.x) / this.view.zoom + this.model.minX,
			y: (clientY - box.top - this.view.y) / this.view.zoom + this.model.minY,
		};
	}

	fit(): DiagramViewport {
		const box = this.bounds();
		const { width, height } = this.size();
		const boxWidth = Math.max(0.001, box.right - box.left);
		const boxHeight = Math.max(0.001, box.bottom - box.top);
		const zoom = clampZoom(
			Math.min(40, Math.min(width / boxWidth, height / boxHeight) * 0.94),
		);
		this.view = {
			zoom,
			x: width / 2 - (box.left + boxWidth / 2 - this.model.minX) * zoom,
			y: height / 2 - (box.top + boxHeight / 2 - this.model.minY) * zoom,
		};
		this.render();
		return { ...this.view };
	}

	zoomBy(factor: number, at?: { x: number; y: number }): DiagramViewport {
		const { width, height } = this.size();
		const anchor = at ?? { x: width / 2, y: height / 2 };
		const zoom = clampZoom(this.view.zoom * factor);
		const scale = zoom / this.view.zoom;
		this.view = {
			zoom,
			x: anchor.x - (anchor.x - this.view.x) * scale,
			y: anchor.y - (anchor.y - this.view.y) * scale,
		};
		this.render();
		return { ...this.view };
	}

	protected refreshColors(): void {
		this.colors = themeColors();
	}

	protected pick(
		point: { x: number; y: number },
		tolerance: number,
	): string | null {
		let best: { cid: string; distance: number } | null = null;
		for (const geom of this.model.cords) {
			const distance = distanceToSegment(geom, point);
			if (distance <= tolerance && (best == null || distance < best.distance)) {
				best = { cid: geom.cid, distance };
			}
		}
		return best?.cid ?? null;
	}

	protected placeValueLabels(): { x: number; y: number; text: string }[] {
		if (!showsValueLabels(this.model, this.view.zoom)) return [];
		const placed: { x: number; y: number }[] = [];
		const out: { x: number; y: number; text: string }[] = [];
		for (const label of valueLabels(this.model)) {
			const screen = this.toScreen({ x: label.x, y: label.y });
			let y = screen.y + (label.dir === 1 ? 10 : -4);
			let guard = 0;
			while (
				guard < 4 &&
				placed.some(
					(point) =>
						Math.abs(point.x - screen.x) < 15 && Math.abs(point.y - y) < 8,
				)
			) {
				y += label.dir * 9;
				guard += 1;
			}
			placed.push({ x: screen.x, y });
			out.push({ x: screen.x + 2.5, y, text: label.text });
		}
		return out;
	}

	destroy(): void {
		if (this.destroyed) return;
		this.destroyed = true;
		this.observer?.disconnect();
		this.themeOff?.();
		this.container.remove();
	}
}

class SvgEngine extends BaseEngine {
	readonly engine = "svg" as const;

	private svg: SVGSVGElement;
	private world: SVGGElement;
	private overlayLayer: SVGGElement;
	private gridPattern: SVGPatternElement;
	private dragging: { x: number; y: number; vx: number; vy: number } | null =
		null;

	constructor(
		host: HTMLElement,
		model: DiagramModel,
		options: DiagramRenderOptions,
	) {
		super(host, model, options);
		this.container.dataset.engine = "svg";
		this.svg = el("svg", {
			width: "100%",
			height: "100%",
			"aria-hidden": "true",
			focusable: "false",
			style: "display:block;position:absolute;inset:0;width:100%;height:100%",
		});
		const defs = el("defs", {});
		this.gridPattern = el("pattern", {
			id: `atl-grid-${(Math.random() * 1e9).toFixed(0)}`,
			width: 8,
			height: 8,
			patternUnits: "userSpaceOnUse",
		});
		this.gridPattern.appendChild(
			el("circle", { cx: 1, cy: 1, r: 0.7, fill: "currentColor" }),
		);
		defs.appendChild(this.gridPattern);
		this.svg.appendChild(defs);
		this.world = el("g", {});
		this.overlayLayer = el("g", {});
		this.svg.append(this.world, this.overlayLayer);
		this.container.appendChild(this.svg);
		this.observeSize();
		this.bindInput();
		this.themeOff = subscribeTheme(() => {
			this.refreshColors();
			this.render();
		});
	}

	protected observeSize(): void {
		this.observer = new ResizeObserver(() => this.render());
		this.observer.observe(this.host);
	}

	private bindInput(): void {
		if (this.options.interactive === false) return;
		this.svg.addEventListener("pointerdown", (event) => {
			if (event.button !== 0) return;
			this.dragging = {
				x: event.clientX,
				y: event.clientY,
				vx: this.view.x,
				vy: this.view.y,
			};
			this.svg.setPointerCapture(event.pointerId);
		});
		this.svg.addEventListener("pointermove", (event) => {
			if (this.dragging == null) return;
			this.view = {
				zoom: this.view.zoom,
				x: this.dragging.vx + (event.clientX - this.dragging.x),
				y: this.dragging.vy + (event.clientY - this.dragging.y),
			};
			this.render();
		});
		const end = (event: PointerEvent) => {
			this.dragging = null;
			if (this.svg.hasPointerCapture(event.pointerId)) {
				this.svg.releasePointerCapture(event.pointerId);
			}
		};
		this.svg.addEventListener("pointerup", end);
		this.svg.addEventListener("pointercancel", end);
		this.svg.addEventListener("click", (event) => {
			const point = this.toCanvas(event.clientX, event.clientY);
			this.onSelect?.(this.pick(point, 0.9 / this.view.zoom + 0.15));
		});
	}

	pointOf(cid: string): { x: number; y: number } | null {
		const geom = this.model.byCid.get(cid);
		if (!geom) return null;
		const end = geom.pts[geom.pts.length - 1];
		return { x: end[0], y: end[1] };
	}

	render(): void {
		if (this.destroyed) return;
		const { width, height } = this.size();
		const colors = this.colors;
		const model = this.model;
		this.svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
		this.gridPattern.setAttribute("color", colors.grid);
		this.world.setAttribute(
			"transform",
			`translate(${round(this.view.x - model.minX * this.view.zoom)} ${round(this.view.y - model.minY * this.view.zoom)}) scale(${round(this.view.zoom)})`,
		);
		while (this.world.firstChild) this.world.removeChild(this.world.firstChild);
		while (this.overlayLayer.firstChild) {
			this.overlayLayer.removeChild(this.overlayLayer.firstChild);
		}

		if (this.overlays.ruler) {
			this.world.appendChild(
				el("rect", {
					x: model.minX - 500,
					y: model.minY - 500,
					width: model.width + 1000,
					height: model.height + 1000,
					fill: `url(#${this.gridPattern.id})`,
				}),
			);
		}

		this.world.appendChild(
			el("line", {
				x1: model.primary.x0,
				x2: model.primary.x1,
				y1: model.primary.y,
				y2: model.primary.y,
				stroke: colors.hair,
				"stroke-width": 1.4,
				"stroke-linecap": "round",
				"vector-effect": "non-scaling-stroke",
				"data-role": "primary",
			}),
		);

		for (const band of bandsAlong(
			model.primary.bands,
			model.primary.x0,
			model.primary.x1,
		)) {
			this.world.appendChild(
				el("line", {
					x1: band.x0,
					x2: band.x1,
					y1: model.primary.y,
					y2: model.primary.y,
					stroke: band.hex,
					"stroke-width": 2.4,
					"vector-effect": "non-scaling-stroke",
				}),
			);
		}

		if (this.overlays.spacing) this.drawSpacing();
		if (this.overlays.diffs) this.drawDiffHalos();

		const ordered = [...model.cords].sort((a, b) => a.depth - b.depth);
		for (const geom of ordered) this.drawCord(geom);
		this.drawKnots();
		if (this.overlays.links) this.drawLinks();
		this.drawSelection();
		this.drawValueLabels();
	}

	private drawValueLabels(): void {
		for (const label of this.placeValueLabels()) {
			const text = el("text", {
				x: round(label.x),
				y: round(label.y),
				"font-size": 9,
				"font-family": "var(--font-mono, ui-monospace, monospace)",
				"font-variant-numeric": "tabular-nums",
				fill: this.colors.muted,
				"text-anchor": "start",
				"data-role": "value",
			});
			text.textContent = label.text;
			this.overlayLayer.appendChild(text);
		}
	}

	private drawCord(geom: CordGeom): void {
		const colors = this.colors;
		const path = pathOf(geom.pts);
		const width = cordWidth(geom);
		const bands = geom.bands;
		this.world.appendChild(
			el("path", {
				d: path,
				fill: "none",
				stroke: colors.bg,
				"stroke-width": width + 2.4,
				"stroke-linecap": "round",
				"stroke-linejoin": "round",
				"vector-effect": "non-scaling-stroke",
				"data-role": "backing",
			}),
		);
		if (bands.length <= 1) {
			this.world.appendChild(
				el("path", {
					d: path,
					fill: "none",
					stroke: bands[0]?.hex ?? colors.single,
					"stroke-width": width,
					"stroke-linecap": "round",
					"stroke-linejoin": "round",
					"vector-effect": "non-scaling-stroke",
					"data-role": "cord",
					"data-cid": geom.cid,
				}),
			);
		} else {
			const run = 1 / bands.length;
			bands.forEach((band, index) => {
				const pts = slicePolyline(geom.pts, index * run, (index + 1) * run);
				if (pts.length < 2) return;
				this.world.appendChild(
					el("path", {
						d: pathOf(pts),
						fill: "none",
						stroke: band.hex,
						"stroke-width": width,
						"stroke-linejoin": "round",
						"vector-effect": "non-scaling-stroke",
						"data-role": "cord",
						"data-cid": geom.cid,
					}),
				);
			});
		}
		if (geom.missingLength) {
			const dashes = slicePolyline(geom.pts, 0.62, 1);
			this.world.appendChild(
				el("path", {
					d: pathOf(dashes),
					fill: "none",
					stroke: colors.single,
					"stroke-width": width,
					"stroke-dasharray": "1 2",
					"stroke-linecap": "round",
					"vector-effect": "non-scaling-stroke",
					"data-role": "missing",
				}),
			);
		}
		if (geom.kind === "top") {
			const tip = geom.pts[geom.pts.length - 1];
			this.world.appendChild(
				el("line", {
					x1: tip[0] - 0.3,
					x2: tip[0] + 0.3,
					y1: tip[1],
					y2: tip[1],
					stroke: colors.signal,
					"stroke-width": 2,
					"stroke-linecap": "round",
					"vector-effect": "non-scaling-stroke",
					"data-role": "top-cap",
				}),
			);
		}
		if (geom.detached) {
			this.world.appendChild(
				el("circle", {
					cx: geom.x,
					cy: 0,
					r: 0.16,
					fill: "none",
					stroke: colors.muted,
					"stroke-width": 1,
					"vector-effect": "non-scaling-stroke",
				}),
			);
		}
	}

	private drawKnots(): void {
		const colors = this.colors;
		for (const knot of this.model.knots) {
			const point = this.toScreen({ x: knot.x, y: knot.y });
			const size = knotScreenSize(knot);
			if (size.barWidth > 0) {
				const width = size.barWidth;
				const height = 1.8;
				this.overlayLayer.appendChild(
					el("rect", {
						x: round(point.x - width / 2 - 0.45),
						y: round(point.y - height / 2 - 0.45),
						width: round(width + 0.9),
						height: round(height + 0.9),
						rx: 2,
						fill: "none",
						stroke: colors.bg,
						"stroke-width": 0.9,
					}),
				);
				this.overlayLayer.appendChild(
					el("rect", {
						x: round(point.x - width / 2),
						y: round(point.y - height / 2),
						width: round(width),
						height,
						rx: 0.9,
						fill: colors.text,
						"data-role": "knot",
					}),
				);
				continue;
			}
			const radius = size.radius;
			this.overlayLayer.appendChild(
				el("circle", {
					cx: round(point.x),
					cy: round(point.y),
					r: radius + 0.45,
					fill: "none",
					stroke: colors.bg,
					"stroke-width": 0.9,
				}),
			);
			this.overlayLayer.appendChild(
				el("circle", {
					cx: round(point.x),
					cy: round(point.y),
					r: radius,
					fill: knot.kind === "ring" ? "none" : colors.text,
					stroke: knot.kind === "ring" ? colors.text : colors.bg,
					"stroke-width": knot.kind === "ring" ? 1 : 0.9,
					"data-role": "knot",
				}),
			);
		}
	}

	private drawDiffHalos(): void {
		for (const [cid, cls] of this.aux.diffByCid) {
			const geom = this.model.byCid.get(cid);
			if (!geom) continue;
			const color = cls === "differ" ? this.colors.disc : this.colors.shift;
			this.world.appendChild(
				el("path", {
					d: pathOf(geom.pts),
					fill: "none",
					stroke: color,
					"stroke-width": 7,
					"stroke-linecap": "round",
					opacity: 0.16,
					"vector-effect": "non-scaling-stroke",
					"data-role": "diff",
					"data-class": cls,
				}),
			);
		}
	}

	private drawLinks(): void {
		for (const [cid, mark] of this.aux.linkByCid) {
			const geom = this.model.byCid.get(cid);
			if (!geom) continue;
			const point = pointAt(geom, 0.5);
			this.world.appendChild(
				el("circle", {
					cx: point[0],
					cy: point[1],
					r: 0.22,
					fill: this.colors.bg,
					stroke: this.colors.link,
					"stroke-width": 1.4,
					"vector-effect": "non-scaling-stroke",
					"data-role": "link",
					"data-link": mark.linkId,
				}),
			);
		}
	}

	private drawSpacing(): void {
		for (const row of this.aux.spacings) {
			if (row.next == null) continue;
			const from = row.x0 + 0.12;
			const to = row.x1 - 0.12;
			if (to <= from) continue;
			this.world.appendChild(
				el("line", {
					x1: from,
					x2: to,
					y1: 0,
					y2: 0,
					stroke: this.colors.muted,
					"stroke-width": 1,
					opacity: 0.6,
					"vector-effect": "non-scaling-stroke",
					"data-role": "spacing",
				}),
			);
			for (const x of [from, to]) {
				this.world.appendChild(
					el("line", {
						x1: x,
						x2: x,
						y1: -0.28,
						y2: 0.28,
						stroke: this.colors.muted,
						"stroke-width": 1,
						opacity: 0.6,
						"vector-effect": "non-scaling-stroke",
					}),
				);
			}
			if (row.gapCm != null) {
				const screen = this.toScreen({ x: (from + to) / 2, y: 0 });
				const text = el("text", {
					x: round(screen.x),
					y: round(screen.y - 8),
					"text-anchor": "middle",
					"font-size": 10,
					"font-family": "var(--font-mono, monospace)",
					fill: this.colors.muted,
				});
				text.textContent = `${row.gapCm.toFixed(1)} cm`;
				this.overlayLayer.appendChild(text);
			}
		}
	}

	private drawSelection(): void {
		if (this.selected == null) return;
		const geom = this.model.byCid.get(this.selected);
		if (!geom) return;
		this.world.appendChild(
			el("path", {
				d: pathOf(geom.pts),
				fill: "none",
				stroke: this.colors.signal,
				"stroke-width": 5,
				"stroke-linecap": "round",
				opacity: 0.24,
				"vector-effect": "non-scaling-stroke",
				"data-role": "selection",
			}),
		);
		const anchor = geom.anchor;
		this.world.appendChild(
			el("circle", {
				cx: (anchor.left + anchor.right) / 2,
				cy: (anchor.top + anchor.bottom) / 2,
				r: 0.32,
				fill: "none",
				stroke: this.colors.signal,
				"stroke-width": 1.4,
				"vector-effect": "non-scaling-stroke",
			}),
		);
	}
}

class CanvasEngine extends BaseEngine {
	readonly engine = "canvas" as const;

	private canvas: HTMLCanvasElement;
	private ctx: CanvasRenderingContext2D | null;
	private frame = 0;

	constructor(
		host: HTMLElement,
		model: DiagramModel,
		options: DiagramRenderOptions,
	) {
		super(host, model, options);
		this.container.dataset.engine = "canvas";
		this.canvas = document.createElement("canvas");
		Object.assign(this.canvas.style, {
			position: "absolute",
			inset: "0",
			width: "100%",
			height: "100%",
		});
		this.container.appendChild(this.canvas);
		this.ctx = this.canvas.getContext("2d");
		this.observeSize();
		this.bindInput();
		this.themeOff = subscribeTheme(() => {
			this.refreshColors();
			this.schedule();
		});
	}

	protected observeSize(): void {
		this.observer = new ResizeObserver(() => this.schedule());
		this.observer.observe(this.host);
	}

	private bindInput(): void {
		if (this.options.interactive === false) return;
		this.canvas.addEventListener("click", (event) => {
			const point = this.toCanvas(event.clientX, event.clientY);
			this.onSelect?.(this.pick(point, 0.9 / this.view.zoom + 0.15));
		});
	}

	private schedule(): void {
		if (this.destroyed || this.frame !== 0) return;
		this.frame = requestAnimationFrame(() => {
			this.frame = 0;
			this.render();
		});
	}

	pointOf(cid: string): { x: number; y: number } | null {
		const geom = this.model.byCid.get(cid);
		if (!geom) return null;
		const end = geom.pts[geom.pts.length - 1];
		return { x: end[0], y: end[1] };
	}

	render(): void {
		if (this.destroyed) return;
		const ctx = this.ctx;
		if (ctx == null) return;
		const { width, height } = this.size();
		const dpr = Math.min(2, window.devicePixelRatio || 1);
		const colors = this.colors;
		const model = this.model;
		const pixelWidth = Math.round(width * dpr);
		const pixelHeight = Math.round(height * dpr);
		if (
			this.canvas.width !== pixelWidth ||
			this.canvas.height !== pixelHeight
		) {
			this.canvas.width = pixelWidth;
			this.canvas.height = pixelHeight;
		}
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		ctx.clearRect(0, 0, width, height);
		ctx.fillStyle = colors.bg;
		ctx.fillRect(0, 0, width, height);

		if (this.overlays.ruler) {
			ctx.fillStyle = colors.grid;
			const step = Math.max(model.width, 1) / 40;
			for (let x = model.minX; x <= model.maxX; x += step) {
				for (let y = model.minY; y <= model.maxY; y += step) {
					const screen = this.toScreen({ x, y });
					ctx.fillRect(screen.x, screen.y, 1, 1);
				}
			}
		}

		ctx.save();
		ctx.translate(
			this.view.x - model.minX * this.view.zoom,
			this.view.y - model.minY * this.view.zoom,
		);
		ctx.scale(this.view.zoom, this.view.zoom);
		ctx.lineCap = "round";
		ctx.lineJoin = "round";

		ctx.strokeStyle = colors.hair;
		ctx.lineWidth = 1.4 / this.view.zoom;
		ctx.beginPath();
		ctx.moveTo(model.primary.x0, model.primary.y);
		ctx.lineTo(model.primary.x1, model.primary.y);
		ctx.stroke();

		const ordered = [...model.cords].sort((a, b) => a.depth - b.depth);
		for (const geom of ordered) {
			ctx.strokeStyle = colors.bg;
			ctx.lineWidth = (cordWidth(geom) + 2.4) / this.view.zoom;
			this.strokeCord(ctx, geom);
			const bands = geom.bands;
			if (bands.length <= 1) {
				ctx.strokeStyle = bands[0]?.hex ?? colors.single;
				ctx.lineWidth = cordWidth(geom) / this.view.zoom;
				this.strokeCord(ctx, geom);
			} else {
				const run = 1 / bands.length;
				bands.forEach((band, index) => {
					ctx.strokeStyle = band.hex;
					ctx.lineWidth = cordWidth(geom) / this.view.zoom;
					this.strokeCord(ctx, geom, index * run, (index + 1) * run);
				});
			}
			if (this.overlays.diffs) {
				const cls = this.aux.diffByCid.get(geom.cid);
				if (cls != null) {
					ctx.strokeStyle = cls === "differ" ? colors.disc : colors.shift;
					ctx.globalAlpha = 0.16;
					ctx.lineWidth = 7 / this.view.zoom;
					this.strokeCord(ctx, geom);
					ctx.globalAlpha = 1;
				}
			}
			if (this.selected === geom.cid) {
				ctx.strokeStyle = colors.signal;
				ctx.globalAlpha = 0.24;
				ctx.lineWidth = 5 / this.view.zoom;
				this.strokeCord(ctx, geom);
				ctx.globalAlpha = 1;
			}
		}
		ctx.restore();

		this.drawKnots(ctx);
		if (this.overlays.links) this.drawLinks(ctx);
		this.drawSpacing(ctx);
		this.drawValueLabels(ctx);
	}

	private drawValueLabels(ctx: CanvasRenderingContext2D): void {
		const labels = this.placeValueLabels();
		if (labels.length === 0) return;
		ctx.fillStyle = this.colors.muted;
		ctx.font = "9px ui-monospace, SFMono-Regular, Menlo, monospace";
		ctx.textAlign = "left";
		ctx.textBaseline = "middle";
		for (const label of labels) ctx.fillText(label.text, label.x, label.y - 1);
		ctx.textAlign = "center";
	}

	private drawKnots(ctx: CanvasRenderingContext2D): void {
		const colors = this.colors;
		for (const knot of this.model.knots) {
			const point = this.toScreen({ x: knot.x, y: knot.y });
			const size = knotScreenSize(knot);
			if (size.barWidth > 0) {
				const width = size.barWidth;
				const height = 1.8;
				ctx.strokeStyle = colors.bg;
				ctx.lineWidth = 0.9;
				ctx.strokeRect(
					point.x - width / 2 - 0.45,
					point.y - height / 2 - 0.45,
					width + 0.9,
					height + 0.9,
				);
				ctx.fillStyle = colors.text;
				ctx.fillRect(point.x - width / 2, point.y - height / 2, width, height);
				continue;
			}
			ctx.strokeStyle = colors.bg;
			ctx.lineWidth = 0.9;
			ctx.beginPath();
			ctx.arc(point.x, point.y, size.radius + 0.45, 0, Math.PI * 2);
			ctx.stroke();
			ctx.beginPath();
			ctx.arc(point.x, point.y, size.radius, 0, Math.PI * 2);
			if (knot.kind === "ring") {
				ctx.strokeStyle = colors.text;
				ctx.lineWidth = 1;
				ctx.stroke();
			} else {
				ctx.fillStyle = colors.text;
				ctx.fill();
				ctx.strokeStyle = colors.bg;
				ctx.lineWidth = 0.9;
				ctx.stroke();
			}
		}
	}

	private drawLinks(ctx: CanvasRenderingContext2D): void {
		ctx.strokeStyle = this.colors.link;
		ctx.lineWidth = 1.4;
		for (const [cid] of this.aux.linkByCid) {
			const geom = this.model.byCid.get(cid);
			if (!geom) continue;
			const point = pointAt(geom, 0.5);
			const screen = this.toScreen({ x: point[0], y: point[1] });
			ctx.beginPath();
			ctx.arc(screen.x, screen.y, 3.2, 0, Math.PI * 2);
			ctx.stroke();
		}
	}

	private drawSpacing(ctx: CanvasRenderingContext2D): void {
		if (this.aux.spacings.length === 0) return;
		ctx.strokeStyle = this.colors.muted;
		ctx.fillStyle = this.colors.muted;
		ctx.lineWidth = 1;
		ctx.font = "10px var(--font-mono, monospace)";
		ctx.textAlign = "center";
		for (const row of this.aux.spacings) {
			if (row.next == null) continue;
			const from = this.toScreen({ x: row.x0 + 0.12, y: 0 });
			const to = this.toScreen({ x: row.x1 - 0.12, y: 0 });
			if (to.x <= from.x) continue;
			ctx.beginPath();
			ctx.moveTo(from.x, from.y);
			ctx.lineTo(to.x, to.y);
			ctx.moveTo(from.x, from.y - 4);
			ctx.lineTo(from.x, from.y + 4);
			ctx.moveTo(to.x, to.y - 4);
			ctx.lineTo(to.x, to.y + 4);
			ctx.stroke();
			if (row.gapCm != null) {
				ctx.fillText(
					`${row.gapCm.toFixed(1)} cm`,
					(from.x + to.x) / 2,
					from.y - 8,
				);
			}
		}
	}

	private strokeCord(
		ctx: CanvasRenderingContext2D,
		geom: CordGeom,
		start = 0,
		end = 1,
	): void {
		const pts =
			start === 0 && end === 1 ? geom.pts : slicePolyline(geom.pts, start, end);
		if (pts.length < 2) return;
		ctx.beginPath();
		pts.forEach((point, index) => {
			if (index === 0) ctx.moveTo(point[0], point[1]);
			else ctx.lineTo(point[0], point[1]);
		});
		ctx.stroke();
	}
}

export function mountDiagram(
	host: HTMLElement,
	model: DiagramModel,
	options: DiagramRenderOptions = {},
): DiagramHandle {
	const handle: DiagramHandle =
		model.cords.length > SVG_ENGINE_LIMIT
			? new CanvasEngine(host, model, options)
			: new SvgEngine(host, model, options);
	handle.fit();
	return handle;
}
