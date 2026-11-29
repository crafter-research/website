import {
	type Cord,
	type GroupRow,
	type Khipu,
	type Knot,
	knotGlyphKind,
	parseCords,
	parseGroups,
	parseK8,
	parseKnots,
} from "./data";
import { type ColorBand, parseColorCode } from "./palette";

export interface LayoutOptions {
	cordGap?: number;
	groupGap?: number;
	subsidiaryAngle?: number;
	fallbackLength?: number;
	padding?: number;
}

export interface CordGeom {
	cord: Cord;
	x0: number;
	y0: number;
	x1: number;
	y1: number;
	bands: ColorBand[];
	missingLength: boolean;
	top: boolean;
	element: "pendant" | "subsidiary" | "top";
}

export interface KnotGeom {
	cordIndex: number;
	knot: Knot;
	x: number;
	y: number;
	clamped: boolean;
	radiusCm: number;
}

export interface GroupGeom {
	gid: string;
	index: number;
	x0: number;
	x1: number;
}

export interface BoundaryGeom {
	gid: string;
	x: number;
	gap: number;
	r: number;
	topq: boolean;
}

export interface DiagramModel {
	width: number;
	height: number;
	primary: { x0: number; x1: number; y: number; bands: ColorBand[] };
	cords: CordGeom[];
	knots: KnotGeom[];
	boundaries: BoundaryGeom[];
	groups: GroupGeom[];
	schematic: boolean;
	missingLengths: number;
	physicalAttach: boolean;
	maxLength: number;
	minLength: number;
	cordCount: number;
	knotCount: number;
	perCordKnots: Map<number, KnotGeom[]>;
	byCid: Map<string, CordGeom>;
	empty: boolean;
}

const DEFAULTS: Required<LayoutOptions> = {
	cordGap: 0.5,
	groupGap: 1.5,
	subsidiaryAngle: 25,
	fallbackLength: 20,
	padding: 2.4,
};

function median(values: number[]): number | null {
	if (values.length === 0) return null;
	const sorted = [...values].sort((a, b) => a - b);
	const middle = Math.floor(sorted.length / 2);
	if (sorted.length % 2 === 1) return sorted[middle];
	return (sorted[middle - 1] + sorted[middle]) / 2;
}

function isTopCord(cord: Cord): boolean {
	return cord.level <= 0 || cord.att === "top" || /^t/i.test(cord.path);
}

function isPendant(cord: Cord): boolean {
	if (isTopCord(cord)) return false;
	if (cord.level >= 2) return false;
	if (cord.level === 1) return true;
	return cord.parent == null || cord.parent === "P";
}

export function knotRadiusCm(knot: Knot): number {
	const kind = knotGlyphKind(knot.type);
	if (kind === "ring") return 0.34;
	if (kind === "bar") {
		return Math.max(0.16, Math.min(0.34, (knot.turns ?? 1) * 0.05));
	}
	return 0.21;
}

function normalizeGroups(groups: GroupRow[]): Map<string, GroupRow> {
	const map = new Map<string, GroupRow>();
	for (const group of groups) {
		if (!map.has(group[0])) map.set(group[0], group);
	}
	return map;
}

export function layoutKhipu(
	khipu: Khipu,
	palette: Record<string, string>,
	options: LayoutOptions = {},
): DiagramModel {
	const opts = { ...DEFAULTS, ...options };
	const cords = parseCords(khipu);
	const groups = parseGroups(khipu);
	const groupByGid = normalizeGroups(groups);
	const knots = parseKnots(khipu);
	const k8 = parseK8(khipu);

	const byCid = new Map<string, CordGeom>();
	const pendants = cords.filter(isPendant);
	const tops = cords.filter(isTopCord);
	const subsidiaries = cords.filter(
		(cord) => !isTopCord(cord) && !isPendant(cord),
	);

	const knownLengths = pendants
		.map((cord) => cord.len)
		.filter((value): value is number => value != null && value > 0);
	const allKnown = cords
		.map((cord) => cord.len)
		.filter((value): value is number => value != null && value > 0);
	const fallbackLength =
		median(knownLengths) ?? median(allKnown) ?? opts.fallbackLength;

	const positionCount = pendants.filter((cord) => cord.pos != null).length;
	const physicalAttach =
		pendants.length > 0 && positionCount / pendants.length >= 0.9;

	const ordered = [...pendants].sort(
		(a, b) => a.seq - b.seq || a.gord - b.gord,
	);
	const xByCid = new Map<string, number>();
	let schematicCursor = 0;
	let previousGroup: string | null = null;
	let previousX = 0;
	for (const cord of ordered) {
		if (physicalAttach) {
			const x = cord.pos ?? previousX + opts.cordGap;
			xByCid.set(cord.cid, Math.max(0, x));
			previousX = Math.max(0, x);
			continue;
		}
		const group = cord.g != null ? groupByGid.get(cord.g) : undefined;
		const gap =
			group && group[5] != null && group[5] > 0 ? group[5] : opts.groupGap;
		if (previousGroup != null && cord.g !== previousGroup) {
			schematicCursor += gap;
		}
		xByCid.set(cord.cid, schematicCursor);
		schematicCursor += opts.cordGap;
		previousGroup = cord.g;
	}

	const positionMax = ordered.reduce(
		(max, cord) => Math.max(max, cord.pos ?? 0),
		0,
	);
	const schematicWidth = schematicCursor + opts.cordGap;
	const declaredWidth = khipu.primary.length_cm ?? 0;
	const width = Math.max(
		1.5,
		physicalAttach
			? Math.max(declaredWidth, positionMax + 1.5)
			: schematicWidth,
	);

	const geom: CordGeom[] = [];
	const missingLengths = { count: 0 };
	const angle = (opts.subsidiaryAngle * Math.PI) / 180;

	const makeGeom = (
		cord: Cord,
		x0: number,
		y0: number,
		x1: number,
		y1: number,
		element: CordGeom["element"],
		missing: boolean,
	) => {
		const geomCord: CordGeom = {
			cord,
			x0,
			y0,
			x1,
			y1,
			bands: parseColorCode(cord.col_okr ?? cord.col_kfg, palette),
			missingLength: missing,
			top: element === "top",
			element,
		};
		geom.push(geomCord);
		byCid.set(cord.cid, geomCord);
		return geomCord;
	};

	for (const cord of ordered) {
		const x = xByCid.get(cord.cid) ?? 0;
		const missing = cord.len == null;
		if (missing) missingLengths.count += 1;
		const length = Math.max(1, cord.len ?? fallbackLength);
		makeGeom(cord, x, 0, x, length, "pendant", missing);
	}

	tops.forEach((cord, index) => {
		const missing = cord.len == null;
		if (missing) missingLengths.count += 1;
		const length = Math.max(1, cord.len ?? fallbackLength * 0.4);
		const fallbackX = (width * (index + 1)) / (tops.length + 1);
		const x = Math.min(width - 0.5, Math.max(0, cord.pos ?? fallbackX));
		makeGeom(cord, x, 0, x, -length, "top", missing);
	});

	const pending = [...subsidiaries].sort(
		(a, b) => a.level - b.level || a.seq - b.seq,
	);
	for (const cord of pending) {
		const parent = cord.parent ? byCid.get(cord.parent) : undefined;
		const parentLength = parent ? Math.abs(parent.y1 - parent.y0) : 0;
		const siblings = subsidiaries.filter(
			(entry) => entry.parent === cord.parent,
		);
		const siblingIndex = siblings.indexOf(cord);
		const baseX = parent?.x0 ?? cord.pos ?? 0;
		const baseY = parent?.y0 ?? 0;
		const along =
			cord.pos != null
				? cord.pos
				: parentLength > 0
					? (parentLength * (siblingIndex + 1)) / (siblings.length + 1)
					: 0;
		const clampedAlong = Math.max(0, Math.min(parentLength, along));
		const parentDir = parent?.top ? -1 : 1;
		const attachX = parent
			? parent.x0 +
				(parent.x1 - parent.x0) *
					(parentLength ? clampedAlong / parentLength : 0)
			: baseX;
		const attachY = baseY + clampedAlong * parentDir;
		const length = Math.max(1, cord.len ?? fallbackLength * 0.45);
		if (cord.len == null) missingLengths.count += 1;
		const side = siblingIndex % 2 === 0 ? 1 : -1;
		const dx = Math.sin(angle) * length * side;
		const dy = Math.cos(angle) * length * parentDir;
		makeGeom(
			cord,
			attachX,
			attachY,
			attachX + dx,
			attachY + dy,
			"subsidiary",
			cord.len == null,
		);
	}

	const perCordKnots = new Map<number, KnotGeom[]>();
	const knotGeoms: KnotGeom[] = [];
	const knotsByCid = new Map<string, Knot[]>();
	for (const knot of knots) {
		const list = knotsByCid.get(knot.cid) ?? [];
		list.push(knot);
		knotsByCid.set(knot.cid, list);
	}
	for (let index = 0; index < geom.length; index++) {
		const cordGeom = geom[index];
		const list = knotsByCid.get(cordGeom.cord.cid);
		if (!list || list.length === 0) continue;
		const length = Math.abs(cordGeom.y1 - cordGeom.y0);
		const sorted = [...list].sort((a, b) => (a.pos_cm ?? 0) - (b.pos_cm ?? 0));
		const placed: KnotGeom[] = [];
		sorted.forEach((knot, knotIndex) => {
			const rawPosition =
				knot.pos_cm ??
				length * (0.3 + (0.55 * (knotIndex + 1)) / (sorted.length + 1));
			const clamped = rawPosition > length;
			const position = Math.max(0, Math.min(length, rawPosition));
			const t = length <= 0 ? 0 : position / length;
			placed.push({
				cordIndex: index,
				knot,
				x: cordGeom.x0 + (cordGeom.x1 - cordGeom.x0) * t,
				y: cordGeom.y0 + (cordGeom.y1 - cordGeom.y0) * t,
				clamped,
				radiusCm: knotRadiusCm(knot),
			});
		});
		perCordKnots.set(index, placed);
		knotGeoms.push(...placed);
	}

	const groupGeom: GroupGeom[] = groups.map((group, index) => {
		const members = geom.filter(
			(entry) => entry.element === "pendant" && entry.cord.g === group[0],
		);
		const xs = members.map((entry) => entry.x0);
		const start = group[3];
		const end = group[4];
		return {
			gid: group[0],
			index,
			x0: xs.length ? Math.min(...xs) : (start ?? 0),
			x1: xs.length ? Math.max(...xs) : (end ?? start ?? 0),
		};
	});

	const boundaries: BoundaryGeom[] = [];
	if (k8) {
		for (const [gid, gap, r, topq] of k8.boundaries) {
			const index = groupGeom.findIndex((group) => group.gid === gid);
			if (index < 0) continue;
			const current = groupGeom[index];
			const next = groupGeom[index + 1];
			const x = next
				? (current.x1 + next.x0) / 2
				: Math.min(width, current.x1 + Math.max(1, gap) / 2);
			boundaries.push({
				gid,
				x,
				gap,
				r,
				topq: topq === 1 || (topq as unknown) === true,
			});
		}
	}

	let minX = 0;
	let maxX = width;
	let minY = 0;
	let maxY = fallbackLength;
	for (const entry of geom) {
		minX = Math.min(minX, entry.x0, entry.x1);
		maxX = Math.max(maxX, entry.x0, entry.x1);
		minY = Math.min(minY, entry.y0, entry.y1);
		maxY = Math.max(maxY, entry.y0, entry.y1);
	}
	for (const knot of knotGeoms) {
		minX = Math.min(minX, knot.x - knot.radiusCm);
		maxX = Math.max(maxX, knot.x + knot.radiusCm);
		minY = Math.min(minY, knot.y - knot.radiusCm);
		maxY = Math.max(maxY, knot.y + knot.radiusCm);
	}
	if (geom.length === 0) {
		minY = -2;
		maxY = 2;
	}

	const shiftX = -minX + opts.padding;
	const shiftY = -minY + opts.padding;
	for (const entry of geom) {
		entry.x0 += shiftX;
		entry.x1 += shiftX;
		entry.y0 += shiftY;
		entry.y1 += shiftY;
	}
	for (const knot of knotGeoms) {
		knot.x += shiftX;
		knot.y += shiftY;
	}
	for (const boundary of boundaries) boundary.x += shiftX;
	for (const group of groupGeom) {
		group.x0 += shiftX;
		group.x1 += shiftX;
	}

	const lengths = geom.map((entry) => Math.abs(entry.y1 - entry.y0));
	return {
		width: maxX - minX + opts.padding * 2,
		height: maxY - minY + opts.padding * 2,
		primary: {
			x0: 0 + shiftX,
			x1: width + shiftX,
			y: 0 + shiftY,
			bands: parseColorCode(khipu.primary.color, palette),
		},
		cords: geom,
		knots: knotGeoms,
		boundaries,
		groups: groupGeom,
		schematic: !physicalAttach,
		missingLengths: missingLengths.count,
		physicalAttach,
		maxLength: lengths.length ? Math.max(...lengths) : 0,
		minLength: lengths.length ? Math.min(...lengths) : 0,
		cordCount: geom.length,
		knotCount: knotGeoms.length,
		perCordKnots,
		byCid,
		empty: geom.length === 0,
	};
}

export function groupOfCord(
	model: DiagramModel,
	cordGeom: CordGeom,
): GroupGeom | undefined {
	if (cordGeom.cord.g == null) return undefined;
	return model.groups.find((group) => group.gid === cordGeom.cord.g);
}
