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
const SVG_ENGINE_LIMIT = 180;
const MAX_ZOOM = 200;
const MONO = "ui-monospace, SFMono-Regular, Menlo, monospace";
const EXPORT_WIDTH = 900;
const EXPORT_FOOTER = 40;
const BAND_ROWS = 3;
const BAND_ROW_H = 9.5;
const BRACKET_LIFT = 34;

export interface DiagramViewport {
	x: number;
	y: number;
	zoom: number;
}

export interface DiagramExportOptions {
	scale?: number;
	width?: number;
}

export interface DiagramExportLabel {
	id: string;
	catalog: string;
}

export interface DiagramRenderOptions {
	overlays?: Partial<OverlayState>;
	selected?: string | null;
	compact?: boolean;
	interactive?: boolean;
	exportLabel?: DiagramExportLabel | null;
	onSelect?: (cid: string | null) => void;
	onHover?: (cid: string | null) => void;
	onViewportChange?: (viewport: DiagramViewport) => void;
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
	setHovered(cid: string | null): void;
	setAuxiliary(data: {
		diffByCid?: Map<string, DiffClass>;
		linkByCid?: Map<string, LinkMark>;
		spacings?: SpacingRow[];
	}): void;
	setExportLabel(label: DiagramExportLabel | null): void;
	setViewport(viewport: DiagramViewport): void;
	viewport(): DiagramViewport;
	fit(): DiagramViewport;
	zoomBy(factor: number, at?: { x: number; y: number }): DiagramViewport;
	pointOf(cid: string): { x: number; y: number } | null;
	toScreen(point: { x: number; y: number }): { x: number; y: number };
	toCanvas(clientX: number, clientY: number): { x: number; y: number };
	bounds(): { left: number; top: number; right: number; bottom: number };
	size(): { width: number; height: number };
	exportPng(options?: DiagramExportOptions): Promise<Blob>;
	destroy(): void;
}

interface Auxiliary {
	diffByCid: Map<string, DiffClass>;
	linkByCid: Map<string, LinkMark>;
	spacings: SpacingRow[];
}

interface PaintScene {
	model: DiagramModel;
	colors: ThemeColors;
	overlays: OverlayState;
	aux: Auxiliary;
	selected: string | null;
	hovered: string | null;
	view: DiagramViewport;
	width: number;
	height: number;
	compact: boolean;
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

function channelLuminance(channel: number): number {
	return channel <= 0.04045
		? channel / 12.92
		: ((channel + 0.055) / 1.055) ** 2.4;
}

export function parseHexLuminance(hex: string): number {
	const raw = hex.trim().replace(/^#/, "");
	const full =
		raw.length === 3
			? raw
					.split("")
					.map((char) => `${char}${char}`)
					.join("")
			: raw;
	if (!/^[0-9a-f]{6}$/i.test(full)) return 0.5;
	const red = channelLuminance(Number.parseInt(full.slice(0, 2), 16) / 255);
	const green = channelLuminance(Number.parseInt(full.slice(2, 4), 16) / 255);
	const blue = channelLuminance(Number.parseInt(full.slice(4, 6), 16) / 255);
	return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

export function casingFor(
	cordHex: string,
	bgHex: string,
): { stroke: string; extra: number } {
	const bgLuma = parseHexLuminance(bgHex);
	const cordLuma = parseHexLuminance(cordHex);
	if (bgLuma > 0.5 && cordLuma > 0.62) {
		return { stroke: "rgba(15, 28, 23, 0.36)", extra: 1.5 };
	}
	if (bgLuma <= 0.5 && cordLuma < 0.18) {
		return { stroke: "rgba(238, 244, 236, 0.28)", extra: 1.4 };
	}
	return { stroke: bgHex, extra: 2 };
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

function clamp(value: number, min: number, max: number): number {
	return Math.min(max, Math.max(min, value));
}

function primaryWidth(scene: PaintScene): number {
	return scene.model.mode === "schematic" && !scene.compact ? 4.5 : 2.4;
}

function cordWidth(geom: CordGeom, compact: boolean): number {
	if (compact) return geom.kind === "top" ? 1.1 : 0.9;
	if (geom.kind === "top") return 1.7;
	if (geom.depth >= 3) return 0.9;
	if (geom.depth === 2) return 1.2;
	return 1.35;
}

function knotTurns(knot: KnotGeom): number {
	return Math.min(9, Math.max(1, Math.round(knot.turns ?? 1)));
}

function screenOf(
	scene: PaintScene,
	x: number,
	y: number,
): { x: number; y: number } {
	return {
		x: (x - scene.model.minX) * scene.view.zoom + scene.view.x,
		y: (y - scene.model.minY) * scene.view.zoom + scene.view.y,
	};
}

function clampZoom(zoom: number): number {
	return Math.min(MAX_ZOOM, Math.max(0.05, zoom));
}

const VALUE_LABEL_LIMIT = 120;

type LabelTone = "muted" | "link";
type LabelPlacement = "above-cord" | "tip" | "elbow";

interface ValueLabel {
	cid: string;
	text: string;
	anchor: [number, number];
	placement: LabelPlacement;
	tone: LabelTone;
}

interface ValueLabelBox {
	x0: number;
	y0: number;
	x1: number;
	y1: number;
}

interface ValueLabelSlot {
	text: string;
	x: number;
	y: number;
	width: number;
	active: boolean;
	tone: LabelTone;
}

interface GroupBracket {
	x0: number;
	x1: number;
	y: number;
	label: string | null;
	labelX: number;
	labelWidth: number;
}

function labelWidth(text: string): number {
	return Math.max(14, text.length * 6.2 + 6);
}

function boxesOverlap(a: ValueLabelBox, b: ValueLabelBox): boolean {
	return a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
}

function valueText(value: number): string {
	return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function valueLabels(model: DiagramModel): ValueLabel[] {
	const labels: ValueLabel[] = [];
	for (const geom of model.cords) {
		if (geom.value == null || geom.pts.length === 0) continue;
		const text = valueText(geom.value);
		if (geom.depth === 1) {
			if (geom.kind !== "pendant" && geom.kind !== "top") continue;
			const top = geom.kind === "top";
			labels.push({
				cid: geom.cid,
				text,
				anchor: top ? geom.pts[geom.pts.length - 1] : [geom.x, 0],
				placement: top ? "tip" : "above-cord",
				tone: "muted",
			});
			continue;
		}
		if (geom.kind !== "subsidiary") continue;
		const elbow =
			geom.pts.length >= 3 ? geom.pts[geom.pts.length - 2] : geom.pts[0];
		labels.push({
			cid: geom.cid,
			text,
			anchor: elbow,
			placement: "elbow",
			tone: "link",
		});
	}
	return labels.sort((a, b) => a.anchor[0] - b.anchor[0]);
}

function showsValueLabels(model: DiagramModel, zoom: number): boolean {
	if (model.empty) return false;
	if (model.mode === "schematic") return true;
	if (model.cords.length > VALUE_LABEL_LIMIT) return false;
	return zoom >= 1.6;
}

function layoutValueLabels(scene: PaintScene): ValueLabelSlot[] {
	if (!showsValueLabels(scene.model, scene.view.zoom)) return [];
	const active = new Set<string>();
	if (scene.selected != null) active.add(scene.selected);
	if (scene.hovered != null) active.add(scene.hovered);
	const labels = valueLabels(scene.model);
	const ordered = [
		...labels.filter((label) => active.has(label.cid)),
		...labels.filter((label) => !active.has(label.cid)),
	];
	const cordY = screenOf(scene, 0, scene.model.primary.y).y;
	const boxes: ValueLabelBox[] = [];
	const out: ValueLabelSlot[] = [];
	for (const label of ordered) {
		const isActive = active.has(label.cid);
		const width = labelWidth(label.text);
		const point = screenOf(scene, label.anchor[0], label.anchor[1]);
		const left = point.x - width / 2 + 3;
		const candidates: { x: number; y: number }[] = [];
		if (label.placement === "elbow") {
			candidates.push(
				{ x: point.x + 7, y: point.y - 3 },
				{ x: point.x + 7, y: point.y + 8 },
				{ x: point.x - width - 4, y: point.y - 3 },
			);
		} else if (label.placement === "tip") {
			candidates.push(
				{ x: left, y: point.y - 7 },
				{ x: left, y: point.y - 7 - BAND_ROW_H },
			);
		} else {
			for (let row = 0; row < BAND_ROWS; row++) {
				candidates.push({ x: left, y: cordY - 6 - row * BAND_ROW_H });
			}
		}
		const pad = isActive ? 4 : 0;
		const boxAt = (slot: { x: number; y: number }): ValueLabelBox => ({
			x0: slot.x - 4 - pad,
			x1: slot.x + width - 2 + pad,
			y0: slot.y - 8 - pad,
			y1: slot.y + 3 + pad,
		});
		let chosen: { x: number; y: number } | null = null;
		for (const candidate of candidates) {
			if (
				isActive ||
				!boxes.some((other) => boxesOverlap(boxAt(candidate), other))
			) {
				chosen = candidate;
				break;
			}
		}
		if (chosen == null) continue;
		boxes.push(boxAt(chosen));
		out.push({
			text: label.text,
			x: chosen.x,
			y: chosen.y,
			width,
			active: isActive,
			tone: label.tone,
		});
	}
	return out;
}

function layoutGroupBrackets(scene: PaintScene): GroupBracket[] {
	const model = scene.model;
	if (scene.compact || model.mode !== "schematic") return [];
	if (model.groups.length === 0) return [];
	const cordY = screenOf(scene, 0, model.primary.y).y;
	const y = cordY - BRACKET_LIFT;
	if (y < 26) return [];
	const totals = new Map<
		string,
		{ count: number; tops: number; valued: number; sum: number }
	>();
	for (const geom of model.attached) {
		if (geom.group == null) continue;
		const entry = totals.get(geom.group) ?? {
			count: 0,
			tops: 0,
			valued: 0,
			sum: 0,
		};
		entry.count += 1;
		if (geom.kind === "top") entry.tops += 1;
		if (geom.value != null) {
			entry.valued += 1;
			entry.sum += geom.value;
		}
		totals.set(geom.group, entry);
	}
	const boxes: ValueLabelBox[] = [];
	const out: GroupBracket[] = [];
	for (const [index, group] of model.groups.entries()) {
		const entry = totals.get(group.gid);
		if (entry == null || entry.count === 0) continue;
		if (entry.count <= 1 && entry.tops === entry.count && entry.valued === 0) {
			continue;
		}
		const x0 = screenOf(scene, group.x0, 0).x;
		const x1 = screenOf(scene, group.x1, 0).x;
		if (x1 - x0 < 20) continue;
		if (x1 < -40 || x0 > scene.width + 40) continue;
		const name = `G${group.index > 0 ? group.index : index + 1}`;
		const text =
			entry.valued > 0
				? `${name} · n=${entry.count} · Σ ${Math.round(entry.sum)}`
				: `${name} · ${entry.count}`;
		const width = labelWidth(text);
		const labelX = (x0 + x1) / 2 - width / 2 + 3;
		const box = { x0: labelX - 4, x1: labelX + width, y0: y - 16, y1: y - 2 };
		const collide = boxes.some((other) => boxesOverlap(box, other));
		if (!collide) boxes.push(box);
		out.push({
			x0,
			x1,
			y,
			label: collide ? null : text,
			labelX,
			labelWidth: width,
		});
	}
	return out;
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

function sameOverlays(a: OverlayState, b: OverlayState): boolean {
	return OVERLAY_NAMES.every((name) => a[name] === b[name]);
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

function segment(
	ctx: CanvasRenderingContext2D,
	from: { x: number; y: number },
	to: { x: number; y: number },
): void {
	ctx.beginPath();
	ctx.moveTo(from.x, from.y);
	ctx.lineTo(to.x, to.y);
	ctx.stroke();
}

function line(
	ctx: CanvasRenderingContext2D,
	x0: number,
	y0: number,
	x1: number,
	y1: number,
): void {
	ctx.beginPath();
	ctx.moveTo(x0, y0);
	ctx.lineTo(x1, y1);
	ctx.stroke();
}

function roundRect(
	ctx: CanvasRenderingContext2D,
	x: number,
	y: number,
	width: number,
	height: number,
	radius: number,
): void {
	ctx.beginPath();
	ctx.roundRect(x, y, width, height, radius);
}

function circle(
	ctx: CanvasRenderingContext2D,
	x: number,
	y: number,
	radius: number,
): void {
	ctx.beginPath();
	ctx.arc(x, y, radius, 0, Math.PI * 2);
}

function paintBackdrop(ctx: CanvasRenderingContext2D, scene: PaintScene): void {
	const { colors, model, overlays, width, height } = scene;
	ctx.fillStyle = colors.bg;
	ctx.fillRect(0, 0, width, height);
	if (!overlays.ruler) return;
	ctx.fillStyle = colors.grid;
	const step = Math.max(model.width, 1) / 40;
	for (let x = model.minX; x <= model.maxX; x += step) {
		for (let y = model.minY; y <= model.maxY; y += step) {
			const point = screenOf(scene, x, y);
			ctx.fillRect(point.x, point.y, 1, 1);
		}
	}
}

function paintPrimary(ctx: CanvasRenderingContext2D, scene: PaintScene): void {
	const { colors, model } = scene;
	const width = primaryWidth(scene);
	const from = screenOf(scene, model.primary.x0, model.primary.y);
	const to = screenOf(scene, model.primary.x1, model.primary.y);
	const bands = model.primary.bands;
	const primaryHex = bands[0]?.hex ?? colors.single;
	const casing = casingFor(primaryHex, colors.bg);
	ctx.save();
	ctx.lineCap = "round";
	ctx.strokeStyle = casing.stroke;
	ctx.lineWidth = width + casing.extra;
	segment(ctx, from, to);
	if (bands.length <= 1) {
		ctx.strokeStyle = primaryHex;
		ctx.lineWidth = width;
		segment(ctx, from, to);
		ctx.restore();
		return;
	}
	const dash = 4.6;
	const total = dash * bands.length;
	for (const [index, band] of bands.entries()) {
		ctx.strokeStyle = band.hex;
		ctx.lineWidth = width;
		ctx.setLineDash([dash, total - dash]);
		ctx.lineDashOffset = (total - dash * index) % total;
		segment(ctx, from, to);
	}
	ctx.setLineDash([]);
	ctx.lineDashOffset = 0;
	ctx.setLineDash([]);
	ctx.lineDashOffset = 0;
	ctx.restore();
}

function paintHitches(ctx: CanvasRenderingContext2D, scene: PaintScene): void {
	if (scene.view.zoom < 12) return;
	const cordY = screenOf(scene, 0, scene.model.primary.y).y;
	ctx.lineCap = "round";
	for (const geom of scene.model.attached) {
		if (!geom.attached) continue;
		if (geom.kind !== "pendant" && geom.kind !== "top") continue;
		const x = screenOf(scene, geom.x, 0).x;
		if (x < -12 || x > scene.width + 12) continue;
		const band = geom.bands[0]?.hex ?? scene.colors.single;
		ctx.strokeStyle = casingFor(band, scene.colors.bg).stroke;
		ctx.lineWidth = 2.4;
		line(ctx, x - 2.8, cordY, x + 2.8, cordY);
		ctx.strokeStyle = band;
		ctx.lineWidth = 1;
		line(ctx, x - 2.2, cordY - 0.9, x + 2.2, cordY - 0.9);
	}
}

function strokePoints(
	ctx: CanvasRenderingContext2D,
	pts: readonly [number, number][],
): void {
	if (pts.length < 2) return;
	ctx.beginPath();
	pts.forEach((point, index) => {
		if (index === 0) ctx.moveTo(point[0], point[1]);
		else ctx.lineTo(point[0], point[1]);
	});
	ctx.stroke();
}

function paintCord(
	ctx: CanvasRenderingContext2D,
	scene: PaintScene,
	geom: CordGeom,
): void {
	const { colors, view } = scene;
	const zoom = view.zoom;
	const width = cordWidth(geom, scene.compact);
	const bands: ColorBand[] =
		geom.bands.length > 0 ? geom.bands : [{ code: "", hex: colors.single }];
	const run = 1 / bands.length;
	const slices = bands.map((band, index) => ({
		hex: band.hex,
		pts:
			bands.length === 1
				? geom.pts
				: slicePolyline(geom.pts, index * run, (index + 1) * run),
	}));
	ctx.lineCap = "round";
	ctx.lineJoin = "round";
	for (const slice of slices) {
		if (slice.pts.length < 2) continue;
		const casing = casingFor(slice.hex, colors.bg);
		ctx.strokeStyle = casing.stroke;
		ctx.lineWidth = (width + casing.extra) / zoom;
		strokePoints(ctx, slice.pts);
	}
	for (const slice of slices) {
		if (slice.pts.length < 2) continue;
		ctx.strokeStyle = slice.hex;
		ctx.lineWidth = width / zoom;
		strokePoints(ctx, slice.pts);
	}
	if (geom.missingLength) {
		const dashes = slicePolyline(geom.pts, 0.62, 1);
		if (dashes.length >= 2) {
			ctx.setLineDash([2 / zoom, 2 / zoom]);
			ctx.strokeStyle = colors.single;
			ctx.lineWidth = width / zoom;
			strokePoints(ctx, dashes);
			ctx.setLineDash([]);
		}
	}
	if (geom.kind === "top") {
		const tip = geom.pts[geom.pts.length - 1];
		ctx.strokeStyle = colors.signal;
		ctx.lineWidth = 2 / zoom;
		line(ctx, tip[0] - 0.3, tip[1], tip[0] + 0.3, tip[1]);
	}
	if (geom.detached) {
		ctx.strokeStyle = colors.muted;
		ctx.lineWidth = 1 / zoom;
		circle(ctx, geom.x, 0, 0.16);
		ctx.stroke();
	}
	if (scene.overlays.diffs) {
		const cls = scene.aux.diffByCid.get(geom.cid);
		if (cls != null) {
			ctx.strokeStyle = cls === "differ" ? colors.disc : colors.shift;
			ctx.globalAlpha = 0.16;
			ctx.lineWidth = 7 / zoom;
			strokePoints(ctx, geom.pts);
			ctx.globalAlpha = 1;
		}
	}
	if (scene.hovered === geom.cid) {
		ctx.strokeStyle = colors.signal;
		ctx.globalAlpha = 0.22;
		ctx.lineWidth = 4.5 / zoom;
		strokePoints(ctx, geom.pts);
		ctx.globalAlpha = 1;
	}
	if (scene.selected === geom.cid) {
		ctx.strokeStyle = colors.signal;
		ctx.globalAlpha = 0.24;
		ctx.lineWidth = 5 / zoom;
		strokePoints(ctx, geom.pts);
		ctx.globalAlpha = 1;
	}
}

function paintWraps(
	ctx: CanvasRenderingContext2D,
	colors: ThemeColors,
	x: number,
	y: number,
): void {
	ctx.save();
	ctx.translate(x, y);
	ctx.rotate((-24 * Math.PI) / 180);
	ctx.fillStyle = colors.bg;
	roundRect(ctx, -3.2, -1.45, 6.4, 2.9, 1.45);
	ctx.fill();
	ctx.fillStyle = colors.text;
	roundRect(ctx, -2.5, -0.9, 5, 1.8, 0.9);
	ctx.fill();
	ctx.restore();
}

function paintKnots(ctx: CanvasRenderingContext2D, scene: PaintScene): void {
	const { colors, view } = scene;
	const zoom = view.zoom;
	for (const knot of scene.model.knots) {
		const point = screenOf(scene, knot.x, knot.y);
		if (point.x < -24 || point.x > scene.width + 24) continue;
		if (point.y < -24 || point.y > scene.height + 24) continue;
		const turns = knotTurns(knot);
		if (knot.kind === "bar") {
			const width = 4.2;
			const height = clamp(4.4 + turns * 1.4, 5, 11);
			ctx.fillStyle = colors.bg;
			roundRect(
				ctx,
				point.x - width / 2 - 0.8,
				point.y - height / 2 - 0.6,
				width + 1.6,
				height + 1.2,
				2,
			);
			ctx.fill();
			ctx.fillStyle = colors.text;
			roundRect(
				ctx,
				point.x - width / 2,
				point.y - height / 2,
				width,
				height,
				1.6,
			);
			ctx.fill();
			if (zoom >= 18) {
				ctx.strokeStyle = colors.bg;
				ctx.lineWidth = 0.7;
				line(
					ctx,
					point.x - 1.2,
					point.y + height / 2 - 1.4,
					point.x + 1.2,
					point.y - height / 2 + 1.4,
				);
			}
			continue;
		}
		if (knot.kind === "ring") {
			const radii = zoom >= 14 ? 1.9 : 2.3;
			const offsets = zoom >= 14 ? [-1.7, 1.7] : [0];
			ctx.strokeStyle = colors.bg;
			ctx.lineWidth = zoom >= 14 ? 3 : 2.6;
			for (const dy of offsets) {
				circle(ctx, point.x, point.y + dy, radii);
				ctx.stroke();
			}
			ctx.strokeStyle = colors.text;
			ctx.lineWidth = zoom >= 14 ? 1.15 : 1.1;
			for (const dy of offsets) {
				circle(ctx, point.x, point.y + dy, radii);
				ctx.stroke();
			}
			continue;
		}
		const wraps = zoom >= 18 ? turns : 1;
		const gap = 2.4;
		const start = point.y - ((wraps - 1) * gap) / 2;
		for (let index = 0; index < wraps; index++) {
			paintWraps(ctx, colors, point.x, start + index * gap);
		}
	}
}

function paintLinks(ctx: CanvasRenderingContext2D, scene: PaintScene): void {
	ctx.strokeStyle = scene.colors.link;
	ctx.lineWidth = 1.4;
	for (const [cid] of scene.aux.linkByCid) {
		const geom = scene.model.byCid.get(cid);
		if (!geom) continue;
		const point = pointAt(geom, 0.5);
		const screen = screenOf(scene, point[0], point[1]);
		circle(ctx, screen.x, screen.y, 3.2);
		ctx.stroke();
	}
}

function paintSpacing(ctx: CanvasRenderingContext2D, scene: PaintScene): void {
	if (scene.aux.spacings.length === 0) return;
	ctx.strokeStyle = scene.colors.muted;
	ctx.fillStyle = scene.colors.muted;
	ctx.lineWidth = 1;
	ctx.font = `10px ${MONO}`;
	ctx.textAlign = "center";
	ctx.textBaseline = "alphabetic";
	for (const row of scene.aux.spacings) {
		if (row.next == null) continue;
		const from = screenOf(scene, row.x0 + 0.12, 0);
		const to = screenOf(scene, row.x1 - 0.12, 0);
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
				from.y + 14,
			);
		}
	}
	ctx.textAlign = "left";
}

function paintValueLabels(
	ctx: CanvasRenderingContext2D,
	scene: PaintScene,
): void {
	const labels = layoutValueLabels(scene);
	if (labels.length === 0) return;
	ctx.font = `9px ${MONO}`;
	ctx.textAlign = "left";
	ctx.textBaseline = "middle";
	for (const label of labels) {
		if (label.active) {
			ctx.fillStyle = scene.colors.panel;
			ctx.strokeStyle = scene.colors.signal;
			ctx.lineWidth = 1;
			roundRect(ctx, label.x - 5, label.y - 10, label.width + 9, 13, 3.5);
			ctx.fill();
			ctx.stroke();
		}
		ctx.fillStyle = label.active
			? scene.colors.text
			: label.tone === "link"
				? scene.colors.link
				: scene.colors.muted;
		ctx.fillText(label.text, label.x, label.y - 3);
	}
	ctx.textAlign = "left";
}

function paintGroupBrackets(
	ctx: CanvasRenderingContext2D,
	scene: PaintScene,
): void {
	const brackets = layoutGroupBrackets(scene);
	if (brackets.length === 0) return;
	ctx.strokeStyle = scene.colors.muted;
	ctx.globalAlpha = 0.55;
	ctx.lineWidth = 1;
	for (const bracket of brackets) {
		ctx.beginPath();
		ctx.moveTo(bracket.x0, bracket.y + 4);
		ctx.lineTo(bracket.x0, bracket.y);
		ctx.lineTo(bracket.x1, bracket.y);
		ctx.lineTo(bracket.x1, bracket.y + 4);
		ctx.stroke();
	}
	ctx.globalAlpha = 1;
	ctx.font = `9px ${MONO}`;
	ctx.fillStyle = scene.colors.muted;
	ctx.textAlign = "left";
	ctx.textBaseline = "alphabetic";
	for (const bracket of brackets) {
		if (bracket.label == null) continue;
		ctx.fillText(bracket.label, bracket.labelX, bracket.y - 4);
	}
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
	protected hovered: string | null = null;
	protected exportLabel: DiagramExportLabel | null = null;
	protected view: DiagramViewport = { x: 0, y: 0, zoom: 1 };
	protected colors: ThemeColors = themeColors();
	protected observer: ResizeObserver | null = null;
	protected themeOff: (() => void) | null = null;
	protected destroyed = false;
	protected onSelect?: (cid: string | null) => void;
	protected onHover?: (cid: string | null) => void;
	protected onViewportChange?: (viewport: DiagramViewport) => void;
	protected drag: {
		x: number;
		y: number;
		vx: number;
		vy: number;
		moved: boolean;
	} | null = null;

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
		this.exportLabel = options.exportLabel ?? null;
		this.aux = {
			diffByCid: options.diffByCid ?? new Map(),
			linkByCid: options.linkByCid ?? new Map(),
			spacings: options.spacings ?? [],
		};
		this.onSelect = options.onSelect;
		this.onHover = options.onHover;
		this.onViewportChange = options.onViewportChange;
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
			userSelect: "none",
			cursor: options.interactive === false ? "default" : "grab",
		});
		this.container.style.setProperty("-webkit-user-select", "none");
		host.appendChild(this.container);
	}

	abstract render(): void;
	abstract pointOf(cid: string): { x: number; y: number } | null;
	protected abstract observeSize(): void;
	protected abstract inputElement(): HTMLElement | SVGElement;

	protected requestRender(): void {
		this.render();
	}

	protected invalidateWorld(): void {}

	protected invalidateHalos(): void {}

	protected scene(
		view: DiagramViewport = this.view,
		size: { width: number; height: number } = this.size(),
	): PaintScene {
		return {
			model: this.model,
			colors: this.colors,
			overlays: this.overlays,
			aux: this.aux,
			selected: this.selected,
			hovered: this.hovered,
			view,
			width: size.width,
			height: size.height,
			compact: this.options.compact === true,
		};
	}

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
		this.invalidateWorld();
		this.invalidateHalos();
		this.requestRender();
	}

	setOverlays(overlays: OverlayState): void {
		if (sameOverlays(this.overlays, overlays)) return;
		this.overlays = overlays;
		this.container.dataset.overlays = OVERLAY_NAMES.filter(
			(name) => overlays[name],
		).join(" ");
		this.invalidateWorld();
		this.requestRender();
	}

	setSelected(cid: string | null): void {
		if (cid === this.selected) return;
		this.selected = cid;
		this.invalidateHalos();
		this.requestRender();
	}

	setHovered(cid: string | null): void {
		if (cid === this.hovered) return;
		this.hovered = cid;
		this.invalidateHalos();
		this.requestRender();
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
		this.invalidateWorld();
		this.invalidateHalos();
		this.requestRender();
	}

	setExportLabel(label: DiagramExportLabel | null): void {
		this.exportLabel = label;
	}

	viewport(): DiagramViewport {
		return { ...this.view };
	}

	setViewport(viewport: DiagramViewport): void {
		const zoom = clampZoom(viewport.zoom);
		const unchanged =
			Math.abs(zoom - this.view.zoom) < 1e-4 &&
			Math.abs(viewport.x - this.view.x) < 0.05 &&
			Math.abs(viewport.y - this.view.y) < 0.05;
		this.view = { x: viewport.x, y: viewport.y, zoom };
		if (unchanged) return;
		this.requestRender();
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
		this.requestRender();
		this.onViewportChange?.({ ...this.view });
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
		this.requestRender();
		this.onViewportChange?.({ ...this.view });
		return { ...this.view };
	}

	async exportPng(options: DiagramExportOptions = {}): Promise<Blob> {
		const scale = clamp(options.scale ?? 2, 1, 3);
		const width = Math.round(clamp(options.width ?? EXPORT_WIDTH, 480, 2400));
		const box = this.bounds();
		const boxWidth = Math.max(0.001, box.right - box.left);
		const boxHeight = Math.max(0.001, box.bottom - box.top);
		const height = Math.round(width / clamp(boxWidth / boxHeight, 1.35, 2.1));
		const canvas = document.createElement("canvas");
		canvas.width = Math.round(width * scale);
		canvas.height = Math.round(height * scale);
		const ctx = canvas.getContext("2d");
		if (ctx == null) throw new Error("Canvas 2D is unavailable.");
		const colors = themeColors();
		ctx.setTransform(scale, 0, 0, scale, 0, 0);
		const padding = 26;
		const plot = {
			x: padding,
			y: padding,
			width: width - padding * 2,
			height: height - EXPORT_FOOTER - padding * 2,
		};
		const zoom = clamp(
			Math.min(plot.width / boxWidth, plot.height / boxHeight),
			0.01,
			40,
		);
		const view: DiagramViewport = {
			zoom,
			x:
				plot.x +
				plot.width / 2 -
				(box.left + boxWidth / 2 - this.model.minX) * zoom,
			y:
				plot.y +
				plot.height / 2 -
				(box.top + boxHeight / 2 - this.model.minY) * zoom,
		};
		const scene = this.scene(view, { width, height });
		scene.colors = colors;
		scene.selected = null;
		scene.hovered = null;
		scene.compact = false;

		ctx.fillStyle = colors.bg;
		ctx.fillRect(0, 0, width, height);
		ctx.fillStyle = colors.grid;
		for (let x = 8; x < width; x += 16) {
			for (let y = 8; y < height; y += 16) ctx.fillRect(x, y, 1, 1);
		}
		ctx.strokeStyle = colors.hair;
		ctx.lineWidth = 1;
		ctx.strokeRect(13.5, 13.5, width - 27, height - EXPORT_FOOTER - 20);

		ctx.save();
		ctx.beginPath();
		ctx.rect(plot.x, plot.y, plot.width, plot.height);
		ctx.clip();
		ctx.save();
		ctx.translate(
			view.x - this.model.minX * zoom,
			view.y - this.model.minY * zoom,
		);
		ctx.scale(zoom, zoom);
		const ordered = [...this.model.cords].sort((a, b) => a.depth - b.depth);
		for (const geom of ordered) paintCord(ctx, scene, geom);
		ctx.restore();
		paintPrimary(ctx, scene);
		paintHitches(ctx, scene);
		paintKnots(ctx, scene);
		if (this.overlays.links) paintLinks(ctx, scene);
		paintSpacing(ctx, scene);
		paintValueLabels(ctx, scene);
		paintGroupBrackets(ctx, scene);
		ctx.restore();

		const footerY = height - EXPORT_FOOTER;
		ctx.strokeStyle = colors.hair;
		ctx.lineWidth = 1;
		line(ctx, padding, footerY + 0.5, width - padding, footerY + 0.5);
		ctx.font = `600 11px ${MONO}`;
		ctx.textBaseline = "middle";
		ctx.textAlign = "left";
		ctx.fillStyle = colors.text;
		ctx.fillText(this.footerLeft(), padding, footerY + EXPORT_FOOTER / 2 + 4);
		ctx.textAlign = "right";
		ctx.fillStyle = colors.muted;
		ctx.fillText(
			this.footerRight(),
			width - padding,
			footerY + EXPORT_FOOTER / 2 + 4,
		);

		return await new Promise<Blob>((resolve, reject) => {
			canvas.toBlob((blob) => {
				if (blob) resolve(blob);
				else reject(new Error("Could not encode the diagram as PNG."));
			}, "image/png");
		});
	}

	private footerLeft(): string {
		const bits = [
			this.exportLabel?.id ?? "",
			this.exportLabel?.catalog ?? "",
			`${this.model.stats.cords} cords`,
			`${this.model.stats.knots} knots`,
		];
		return bits.filter((bit) => bit !== "").join(" · ");
	}

	private footerRight(): string {
		return `crafter.ing/khipu/${this.exportLabel?.id ?? "atlas"}`;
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

	protected placeValueLabels(): ValueLabelSlot[] {
		return layoutValueLabels(this.scene());
	}

	protected groupBrackets(): GroupBracket[] {
		return layoutGroupBrackets(this.scene());
	}

	protected hitTolerance(): number {
		return 0.9 / this.view.zoom + 0.15;
	}

	protected hoverAt(clientX: number, clientY: number): void {
		if (this.options.interactive === false) return;
		const cid = this.pick(this.toCanvas(clientX, clientY), this.hitTolerance());
		this.container.style.cursor = cid != null ? "pointer" : "grab";
		if (cid === this.hovered) return;
		this.hovered = cid;
		this.invalidateHalos();
		this.requestRender();
		this.onHover?.(cid);
	}

	protected clearHover(): void {
		if (this.hovered == null) return;
		this.hovered = null;
		this.invalidateHalos();
		this.requestRender();
		this.onHover?.(null);
	}

	protected applyView(next: DiagramViewport): void {
		this.view = { x: next.x, y: next.y, zoom: clampZoom(next.zoom) };
		this.requestRender();
		this.onViewportChange?.({ ...this.view });
	}

	protected bindInput(): void {
		if (this.options.interactive === false) return;
		const target = this.inputElement();
		const listen = <K extends keyof HTMLElementEventMap>(
			type: K,
			handler: (event: HTMLElementEventMap[K]) => void,
		): void => {
			target.addEventListener(type, handler as EventListener);
		};
		const finish = (event: PointerEvent, select: boolean) => {
			const drag = this.drag;
			this.drag = null;
			if (target.hasPointerCapture(event.pointerId)) {
				target.releasePointerCapture(event.pointerId);
			}
			this.container.style.cursor = "grab";
			if (!select || drag == null || drag.moved) return;
			const cid = this.pick(
				this.toCanvas(event.clientX, event.clientY),
				this.hitTolerance(),
			);
			this.hovered = cid;
			this.invalidateHalos();
			this.requestRender();
			this.onHover?.(cid);
			this.onSelect?.(cid);
		};
		listen("pointerdown", (event) => {
			if (event.button !== 0) return;
			event.preventDefault();
			this.host.closest<HTMLElement>("[tabindex]")?.focus({
				preventScroll: true,
			});

			this.drag = {
				x: event.clientX,
				y: event.clientY,
				vx: this.view.x,
				vy: this.view.y,
				moved: false,
			};
			this.container.style.cursor = "grabbing";
			target.setPointerCapture(event.pointerId);
		});
		listen("pointermove", (event) => {
			const drag = this.drag;
			if (drag == null) {
				this.hoverAt(event.clientX, event.clientY);
				return;
			}
			const dx = event.clientX - drag.x;
			const dy = event.clientY - drag.y;
			if (!drag.moved && Math.hypot(dx, dy) > 4) drag.moved = true;
			if (!drag.moved) return;
			this.applyView({
				x: drag.vx + dx,
				y: drag.vy + dy,
				zoom: this.view.zoom,
			});
		});
		listen("pointerleave", () => {
			if (this.drag != null) return;
			this.container.style.cursor = "grab";
			this.clearHover();
		});
		listen("pointerup", (event) => {
			finish(event, true);
		});
		listen("pointercancel", (event) => {
			finish(event, false);
		});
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
	private haloLayer: SVGGElement;
	private overlayLayer: SVGGElement;
	private gridPattern: SVGPatternElement;
	private worldDirty = true;
	private haloDirty = true;
	private frame = 0;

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
			style:
				"display:block;position:absolute;inset:0;width:100%;height:100%;user-select:none;-webkit-user-select:none",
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
		this.haloLayer = el("g", {});
		this.overlayLayer = el("g", {
			style: "user-select:none;-webkit-user-select:none;pointer-events:none",
		});
		this.world.appendChild(this.haloLayer);
		this.svg.append(this.world, this.overlayLayer);
		this.container.appendChild(this.svg);
		this.observeSize();
		this.bindInput();
		this.themeOff = subscribeTheme(() => {
			this.refreshColors();
			this.invalidateWorld();
			this.invalidateHalos();
			this.requestRender();
		});
	}

	protected observeSize(): void {
		this.observer = new ResizeObserver(() => this.requestRender());
		this.observer.observe(this.host);
	}

	protected inputElement(): SVGSVGElement {
		return this.svg;
	}

	protected requestRender(): void {
		this.schedule();
	}

	protected invalidateWorld(): void {
		this.worldDirty = true;
	}

	protected invalidateHalos(): void {
		this.haloDirty = true;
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
		const { width, height } = this.size();
		const model = this.model;
		this.svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
		this.gridPattern.setAttribute("color", this.colors.grid);
		this.world.setAttribute(
			"transform",
			`translate(${round(this.view.x - model.minX * this.view.zoom)} ${round(this.view.y - model.minY * this.view.zoom)}) scale(${round(this.view.zoom)})`,
		);
		while (this.overlayLayer.firstChild) {
			this.overlayLayer.removeChild(this.overlayLayer.firstChild);
		}
		if (this.worldDirty) {
			this.buildWorld();
			this.worldDirty = false;
			this.haloDirty = true;
		}
		if (this.haloDirty) {
			this.buildHalos();
			this.haloDirty = false;
		}
		this.buildOverlay();
	}

	private buildWorld(): void {
		const model = this.model;
		while (this.world.firstChild) this.world.removeChild(this.world.firstChild);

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

		if (this.overlays.spacing) this.drawSpacing();
		if (this.overlays.diffs) this.drawDiffHalos();

		const ordered = [...model.cords].sort((a, b) => a.depth - b.depth);
		for (const geom of ordered) this.drawCord(geom);
		if (this.overlays.links) this.drawLinks();
		this.world.appendChild(this.haloLayer);
	}

	private buildHalos(): void {
		while (this.haloLayer.firstChild) {
			this.haloLayer.removeChild(this.haloLayer.firstChild);
		}
		this.drawHover();
		this.drawSelection();
	}

	private buildOverlay(): void {
		this.drawPrimary();
		this.drawHitches();
		this.drawKnots();
		if (this.overlays.spacing) this.drawSpacingLabels();
		this.drawValueLabels();
		this.drawGroupBrackets();
	}

	private drawPrimary(): void {
		const model = this.model;
		const width = primaryWidth(this.scene());
		const from = this.toScreen({ x: model.primary.x0, y: model.primary.y });
		const to = this.toScreen({ x: model.primary.x1, y: model.primary.y });
		const bands = model.primary.bands;
		const primaryHex = bands[0]?.hex ?? this.colors.single;
		const casing = casingFor(primaryHex, this.colors.bg);
		const push = (
			stroke: string,
			strokeWidth: number,
			extra: Record<string, string | number> = {},
		): void => {
			this.overlayLayer.appendChild(
				el("line", {
					x1: round(from.x),
					y1: round(from.y),
					x2: round(to.x),
					y2: round(to.y),
					stroke,
					"stroke-width": round(strokeWidth),
					"stroke-linecap": "round",
					...extra,
				}),
			);
		};
		push(casing.stroke, width + casing.extra, {
			"data-role": "primary-casing",
		});
		if (bands.length <= 1) {
			push(primaryHex, width, { "data-role": "primary-band" });
			return;
		}
		const dash = 4.6;
		const total = dash * bands.length;
		bands.forEach((band, index) => {
			push(band.hex, width, {
				"data-role": "primary-band",
				"data-code": band.code,
				"stroke-dasharray": `${round(dash)} ${round(total - dash)}`,
				"stroke-dashoffset": round((total - dash * index) % total),
			});
		});
	}

	private drawHitches(): void {
		if (this.view.zoom < 12) return;
		const cordY = this.toScreen({ x: 0, y: this.model.primary.y }).y;
		for (const geom of this.model.attached) {
			if (!geom.attached) continue;
			if (geom.kind !== "pendant" && geom.kind !== "top") continue;
			const x = this.toScreen({ x: geom.x, y: 0 }).x;
			if (x < -12 || x > this.size().width + 12) continue;
			const band = geom.bands[0]?.hex ?? this.colors.single;
			this.overlayLayer.appendChild(
				el("line", {
					x1: round(x - 2.8),
					x2: round(x + 2.8),
					y1: round(cordY),
					y2: round(cordY),
					stroke: casingFor(band, this.colors.bg).stroke,
					"stroke-width": 2.4,
					"stroke-linecap": "round",
					"data-role": "hitch",
				}),
			);
			this.overlayLayer.appendChild(
				el("line", {
					x1: round(x - 2.2),
					x2: round(x + 2.2),
					y1: round(cordY - 0.9),
					y2: round(cordY - 0.9),
					stroke: band,
					"stroke-width": 1,
					"stroke-linecap": "round",
				}),
			);
		}
	}

	private drawValueLabels(): void {
		for (const label of this.placeValueLabels()) {
			if (label.active) {
				this.overlayLayer.appendChild(
					el("rect", {
						x: round(label.x - 5),
						y: round(label.y - 10),
						width: round(label.width + 9),
						height: 13,
						rx: 3.5,
						fill: this.colors.panel,
						stroke: this.colors.signal,
						"stroke-width": 1,
						"data-role": "value-pill",
					}),
				);
			}
			const text = el("text", {
				x: round(label.x),
				y: round(label.y),
				"font-size": 9,
				"font-family": "var(--font-mono, ui-monospace, monospace)",
				"font-variant-numeric": "tabular-nums",
				fill: label.active
					? this.colors.text
					: label.tone === "link"
						? this.colors.link
						: this.colors.muted,
				"font-weight": label.active ? 600 : undefined,
				"text-anchor": "start",
				"pointer-events": "none",
				style: "user-select:none;-webkit-user-select:none",
				"data-role": "value",
			});
			text.textContent = label.text;
			this.overlayLayer.appendChild(text);
		}
	}

	private drawGroupBrackets(): void {
		const colors = this.colors;
		for (const bracket of this.groupBrackets()) {
			this.overlayLayer.appendChild(
				el("path", {
					d: `M${round(bracket.x0)} ${round(bracket.y + 4)} L${round(bracket.x0)} ${round(bracket.y)} L${round(bracket.x1)} ${round(bracket.y)} L${round(bracket.x1)} ${round(bracket.y + 4)}`,
					fill: "none",
					stroke: colors.muted,
					"stroke-width": 1,
					opacity: 0.55,
					"data-role": "group-bracket",
				}),
			);
			if (bracket.label == null) continue;
			const text = el("text", {
				x: round(bracket.labelX),
				y: round(bracket.y - 4),
				"font-size": 9,
				"font-family": "var(--font-mono, ui-monospace, monospace)",
				"font-variant-numeric": "tabular-nums",
				fill: colors.muted,
				"text-anchor": "start",
				"pointer-events": "none",
				style: "user-select:none;-webkit-user-select:none",
				"data-role": "group-label",
			});
			text.textContent = bracket.label;
			this.overlayLayer.appendChild(text);
		}
	}

	private drawCord(geom: CordGeom): void {
		const colors = this.colors;
		const width = cordWidth(geom, this.options.compact === true);
		const bands: ColorBand[] =
			geom.bands.length > 0 ? geom.bands : [{ code: "", hex: colors.single }];
		const run = 1 / bands.length;
		const slices = bands.map((band, index) => ({
			hex: band.hex,
			pts:
				bands.length === 1
					? geom.pts
					: slicePolyline(geom.pts, index * run, (index + 1) * run),
		}));
		for (const slice of slices) {
			if (slice.pts.length < 2) continue;
			const casing = casingFor(slice.hex, colors.bg);
			this.world.appendChild(
				el("path", {
					d: pathOf(slice.pts),
					fill: "none",
					stroke: casing.stroke,
					"stroke-width": width + casing.extra,
					"stroke-linecap": "round",
					"stroke-linejoin": "round",
					"vector-effect": "non-scaling-stroke",
					"data-role": "backing",
				}),
			);
		}
		for (const slice of slices) {
			if (slice.pts.length < 2) continue;
			this.world.appendChild(
				el("path", {
					d: pathOf(slice.pts),
					fill: "none",
					stroke: slice.hex,
					"stroke-width": width,
					"stroke-linecap": "round",
					"stroke-linejoin": "round",
					"vector-effect": "non-scaling-stroke",
					"data-role": "cord",
					"data-cid": geom.cid,
				}),
			);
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
		const zoom = this.view.zoom;
		for (const knot of this.model.knots) {
			const point = this.toScreen({ x: knot.x, y: knot.y });
			if (point.x < -24 || point.x > this.size().width + 24) continue;
			const turns = knotTurns(knot);
			if (knot.kind === "bar") {
				const width = 4.2;
				const height = clamp(4.4 + turns * 1.4, 5, 11);
				this.overlayLayer.appendChild(
					el("rect", {
						x: round(point.x - width / 2 - 0.8),
						y: round(point.y - height / 2 - 0.6),
						width: round(width + 1.6),
						height: round(height + 1.2),
						rx: 2,
						fill: colors.bg,
					}),
				);
				this.overlayLayer.appendChild(
					el("rect", {
						x: round(point.x - width / 2),
						y: round(point.y - height / 2),
						width: round(width),
						height: round(height),
						rx: 1.6,
						fill: colors.text,
						"data-role": "knot",
						"data-glyph": "L",
					}),
				);
				if (zoom >= 18) {
					this.overlayLayer.appendChild(
						el("line", {
							x1: round(point.x - 1.2),
							y1: round(point.y + height / 2 - 1.4),
							x2: round(point.x + 1.2),
							y2: round(point.y - height / 2 + 1.4),
							stroke: colors.bg,
							"stroke-width": 0.7,
						}),
					);
				}
				continue;
			}
			if (knot.kind === "ring") {
				const radii = zoom >= 14 ? 1.9 : 2.3;
				const offsets = zoom >= 14 ? [-1.7, 1.7] : [0];
				for (const dy of offsets) {
					this.overlayLayer.appendChild(
						el("circle", {
							cx: round(point.x),
							cy: round(point.y + dy),
							r: radii,
							fill: "none",
							stroke: colors.bg,
							"stroke-width": zoom >= 14 ? 3 : 2.6,
						}),
					);
				}
				for (const dy of offsets) {
					this.overlayLayer.appendChild(
						el("circle", {
							cx: round(point.x),
							cy: round(point.y + dy),
							r: radii,
							fill: "none",
							stroke: colors.text,
							"stroke-width": zoom >= 14 ? 1.15 : 1.1,
							"data-role": "knot",
							"data-glyph": "E",
						}),
					);
				}
				continue;
			}
			const wraps = zoom >= 18 ? turns : 1;
			const gap = 2.4;
			const start = point.y - ((wraps - 1) * gap) / 2;
			for (let index = 0; index < wraps; index++) {
				this.overlayLayer.appendChild(
					this.wrapNode(point.x, start + index * gap),
				);
			}
		}
	}

	private wrapNode(x: number, y: number): SVGGElement {
		const group = el("g", {
			transform: `translate(${round(x)} ${round(y)}) rotate(-24)`,
		});
		group.appendChild(
			el("rect", {
				x: -3.2,
				y: -1.45,
				width: 6.4,
				height: 2.9,
				rx: 1.45,
				fill: this.colors.bg,
			}),
		);
		group.appendChild(
			el("rect", {
				x: -2.5,
				y: -0.9,
				width: 5,
				height: 1.8,
				rx: 0.9,
				fill: this.colors.text,
				"data-role": "knot",
				"data-glyph": "S",
			}),
		);
		return group;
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
		}
	}

	private drawSpacingLabels(): void {
		for (const row of this.aux.spacings) {
			if (row.next == null || row.gapCm == null) continue;
			const from = row.x0 + 0.12;
			const to = row.x1 - 0.12;
			if (to <= from) continue;
			const screen = this.toScreen({ x: (from + to) / 2, y: 0 });
			const text = el("text", {
				x: round(screen.x),
				y: round(screen.y + 14),
				"text-anchor": "middle",
				"font-size": 10,
				"font-family": "var(--font-mono, monospace)",
				fill: this.colors.muted,
				"pointer-events": "none",
				style: "user-select:none;-webkit-user-select:none",
			});
			text.textContent = `${row.gapCm.toFixed(1)} cm`;
			this.overlayLayer.appendChild(text);
		}
	}

	private drawHover(): void {
		if (this.hovered == null) return;
		const geom = this.model.byCid.get(this.hovered);
		if (!geom) return;
		this.haloLayer.appendChild(
			el("path", {
				d: pathOf(geom.pts),
				fill: "none",
				stroke: this.colors.signal,
				"stroke-width": 4.5,
				"stroke-linecap": "round",
				opacity: 0.22,
				"vector-effect": "non-scaling-stroke",
				"data-role": "hover",
			}),
		);
	}

	private drawSelection(): void {
		if (this.selected == null) return;
		const geom = this.model.byCid.get(this.selected);
		if (!geom) return;
		this.haloLayer.appendChild(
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
		this.haloLayer.appendChild(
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
			userSelect: "none",
		});
		this.canvas.style.setProperty("-webkit-user-select", "none");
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

	protected inputElement(): HTMLCanvasElement {
		return this.canvas;
	}

	protected requestRender(): void {
		this.schedule();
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
		const pixelWidth = Math.round(width * dpr);
		const pixelHeight = Math.round(height * dpr);
		if (
			this.canvas.width !== pixelWidth ||
			this.canvas.height !== pixelHeight
		) {
			this.canvas.width = pixelWidth;
			this.canvas.height = pixelHeight;
		}
		const scene = this.scene(this.view, { width, height });
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		ctx.clearRect(0, 0, width, height);
		paintBackdrop(ctx, scene);

		ctx.save();
		ctx.beginPath();
		ctx.rect(0, 0, width, height);
		ctx.clip();
		ctx.save();
		ctx.translate(
			this.view.x - this.model.minX * this.view.zoom,
			this.view.y - this.model.minY * this.view.zoom,
		);
		ctx.scale(this.view.zoom, this.view.zoom);
		const ordered = [...this.model.cords].sort((a, b) => a.depth - b.depth);
		for (const geom of ordered) paintCord(ctx, scene, geom);
		ctx.restore();

		paintPrimary(ctx, scene);
		paintHitches(ctx, scene);
		paintKnots(ctx, scene);
		if (this.overlays.links) paintLinks(ctx, scene);
		paintSpacing(ctx, scene);
		paintValueLabels(ctx, scene);
		paintGroupBrackets(ctx, scene);
		ctx.restore();
	}
}

export function engineFor(model: DiagramModel): "svg" | "canvas" {
	return model.cords.length > SVG_ENGINE_LIMIT ? "canvas" : "svg";
}

export function mountDiagram(
	host: HTMLElement,
	model: DiagramModel,
	options: DiagramRenderOptions = {},
): DiagramHandle {
	const handle: DiagramHandle =
		engineFor(model) === "canvas"
			? new CanvasEngine(host, model, options)
			: new SvgEngine(host, model, options);
	handle.fit();
	return handle;
}
