import { type ColorBand, parseColorCode } from "./palette";

export type DiagramMode = "physical" | "schematic";
export type CordKind = "pendant" | "top" | "subsidiary" | "marker" | "other";
export type KnotGlyph = "bar" | "ring" | "dot";

export interface KhipuSource {
	id?: string;
	primary?: { color?: string | null; length_cm?: number | null } | null;
	groups?: readonly unknown[] | null;
	cords?: readonly unknown[] | null;
	knots?: readonly unknown[] | null;
}

export interface SpatialRect {
	left: number;
	top: number;
	right: number;
	bottom: number;
}

export interface CordGeom {
	cid: string;
	path: string;
	parent: string | null;
	kind: CordKind;
	dir: -1 | 1;
	attached: boolean;
	detached: boolean;
	approxX: boolean;
	bands: ColorBand[];
	colorCode: string;
	len: number;
	lengthCm: number | null;
	value: number | null;
	missingLength: boolean;
	pos: number | null;
	group: string | null;
	gord: number;
	depth: number;
	subtreeSize: number;
	pts: [number, number][];
	anchor: SpatialRect;
	x: number;
}

export interface KnotGeom {
	cid: string;
	type: string | null;
	turns: number | null;
	posCm: number | null;
	kind: KnotGlyph;
	x: number;
	y: number;
	approx: boolean;
}

export interface GroupGeom {
	gid: string;
	index: number;
	count: number;
	x0: number;
	x1: number;
	start: number | null;
	end: number | null;
	gapCm: number | null;
}

export interface DiagramModel {
	mode: DiagramMode;
	unit: "cm" | "slot";
	primary: {
		x0: number;
		x1: number;
		y: number;
		bands: ColorBand[];
		lengthCm: number | null;
	};
	cords: CordGeom[];
	attached: CordGeom[];
	subsidiaries: CordGeom[];
	knots: KnotGeom[];
	groups: GroupGeom[];
	byCid: Map<string, CordGeom>;
	childrenOf: Map<string, CordGeom[]>;
	order: string[];
	bbox: { left: number; top: number; right: number; bottom: number };
	width: number;
	height: number;
	minX: number;
	maxX: number;
	minY: number;
	maxY: number;
	empty: boolean;
	stats: {
		cords: number;
		pendants: number;
		tops: number;
		subsidiaries: number;
		knots: number;
		missingLengths: number;
		approx: number;
		detached: number;
	};
}

export interface CordData {
	cid: string;
	path: string;
	parent: string | null;
	level: number;
	seq: number;
	g: string | null;
	gord: number;
	att: string | null;
	len: number | null;
	pos: number | null;
	value: number | null;
	valueOkr: number | null;
	valueKfg: number | null;
	colorCode: string;
	cstat: string;
	vstat: string;
	kind: CordKind;
	up: boolean;
	index: number;
}

interface GroupData {
	gid: string;
	index: number;
	n: number;
	start: number | null;
	end: number | null;
	gap: number | null;
}

interface KnotData {
	cid: string;
	type: string | null;
	turns: number | null;
	posCm: number | null;
}

const CORD_KEYS = [
	"cid",
	"path",
	"parent",
	"level",
	"seq",
	"g",
	"gord",
	"att",
	"twist",
	"len",
	"pos",
	"col_okr",
	"col_kfg",
	"cstat",
	"v",
	"v_okr",
	"v_kfg",
	"vstat",
	"kind",
	"up",
	"psrc",
] as const;

const GROUP_KEYS = ["gid", "index", "n", "start", "end", "gap"] as const;
const KNOT_KEYS = ["cid", "type", "turns", "pos_cm", "pos", "src"] as const;

function field(row: unknown, keys: readonly string[], name: string): unknown {
	if (Array.isArray(row)) {
		const index = keys.indexOf(name);
		return index < 0 ? undefined : row[index];
	}
	if (row != null && typeof row === "object") {
		return (row as Record<string, unknown>)[name];
	}
	return undefined;
}

function asString(row: unknown, keys: readonly string[], name: string): string {
	const value = field(row, keys, name);
	return typeof value === "string" ? value : "";
}

function asNumber(
	row: unknown,
	keys: readonly string[],
	name: string,
): number | null {
	const value = field(row, keys, name);
	return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function asBool(row: unknown, keys: readonly string[], name: string): boolean {
	const value = field(row, keys, name);
	if (typeof value === "boolean") return value;
	if (typeof value === "number") return value === 1;
	if (typeof value === "string") return value === "1" || value === "true";
	return false;
}

const SCHEMATIC_MIN_SLOTS = 2.2;
const SCHEMATIC_MAX_SLOTS = 6;
const SCHEMATIC_SLOTS_PER_CORD = 0.045;

const KINDS: readonly CordKind[] = [
	"pendant",
	"top",
	"subsidiary",
	"marker",
	"other",
];

function normalizeCord(row: unknown, index: number): CordData {
	const cid = asString(row, CORD_KEYS, "cid");
	const path = asString(row, CORD_KEYS, "path") || cid;
	const rawParent = asString(row, CORD_KEYS, "parent");
	const parent =
		rawParent === "" || rawParent === "P" || rawParent === "primary"
			? null
			: rawParent;
	const rawKind = asString(row, CORD_KEYS, "kind") as CordKind;
	const att = asString(row, CORD_KEYS, "att");
	const up = asBool(row, CORD_KEYS, "up");
	let kind: CordKind = KINDS.includes(rawKind) ? rawKind : "pendant";
	if (!KINDS.includes(rawKind)) {
		if (att.toLowerCase() === "top" || /^t\d*$/i.test(path)) kind = "top";
		else if (parent != null) kind = "subsidiary";
	}
	const level = asNumber(row, CORD_KEYS, "level") ?? (parent == null ? 1 : 2);
	const seq = asNumber(row, CORD_KEYS, "seq") ?? index;
	const gord = asNumber(row, CORD_KEYS, "gord") ?? 0;
	const lenRaw = asNumber(row, CORD_KEYS, "len");
	const posRaw = asNumber(row, CORD_KEYS, "pos");
	const g = asString(row, CORD_KEYS, "g") || null;
	const colOkr = asString(row, CORD_KEYS, "col_okr");
	const colKfg = asString(row, CORD_KEYS, "col_kfg");
	return {
		cid,
		path,
		parent,
		level,
		seq,
		g,
		gord,
		att: att || null,
		len: lenRaw != null && lenRaw > 0 ? lenRaw : null,
		pos: posRaw != null && posRaw >= 0 ? posRaw : null,
		value: asNumber(row, CORD_KEYS, "v"),
		valueOkr: asNumber(row, CORD_KEYS, "v_okr"),
		valueKfg: asNumber(row, CORD_KEYS, "v_kfg"),
		colorCode: colOkr || colKfg,
		cstat: asString(row, CORD_KEYS, "cstat"),
		vstat: asString(row, CORD_KEYS, "vstat"),
		kind,
		up,
		index,
	};
}

function normalizeGroup(row: unknown, index: number): GroupData {
	const gid = asString(row, GROUP_KEYS, "gid");
	const start = asNumber(row, GROUP_KEYS, "start");
	const end = asNumber(row, GROUP_KEYS, "end");
	return {
		gid: gid || `g${index}`,
		index: asNumber(row, GROUP_KEYS, "index") ?? index,
		n: asNumber(row, GROUP_KEYS, "n") ?? 0,
		start,
		end: end != null && start != null && end >= start ? end : null,
		gap: asNumber(row, GROUP_KEYS, "gap"),
	};
}

function normalizeKnot(row: unknown): KnotData {
	const posCm =
		asNumber(row, KNOT_KEYS, "pos_cm") ?? asNumber(row, KNOT_KEYS, "pos");
	return {
		cid: asString(row, KNOT_KEYS, "cid"),
		type: asString(row, KNOT_KEYS, "type") || null,
		turns: asNumber(row, KNOT_KEYS, "turns"),
		posCm,
	};
}

export function glyphOf(type: string | null | undefined): KnotGlyph {
	if (type == null) return "dot";
	const upper = type.toUpperCase();
	if (upper === "L" || upper === "LL" || upper === "BL") return "bar";
	if (upper === "E" || upper === "EE" || upper === "8") return "ring";
	return "dot";
}

function median(values: number[]): number | null {
	if (values.length === 0) return null;
	const sorted = [...values].sort((a, b) => a - b);
	const middle = Math.floor(sorted.length / 2);
	if (sorted.length % 2 === 1) return sorted[middle];
	return (sorted[middle - 1] + sorted[middle]) / 2;
}

function clamp(value: number, min: number, max: number): number {
	return Math.min(max, Math.max(min, value));
}

function rectAt(x: number, y: number, size = 0.4): SpatialRect {
	const half = size / 2;
	return { left: x - half, top: y - half, right: x + half, bottom: y + half };
}

function pathLength(pts: readonly [number, number][]): number {
	let total = 0;
	for (let i = 1; i < pts.length; i++) {
		total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
	}
	return total;
}

export function pointAt(g: CordGeom, s: number): [number, number] {
	const pts = g.pts;
	if (pts.length === 0) return [g.x, 0];
	if (pts.length === 1) return [pts[0][0], pts[0][1]];
	const total = pathLength(pts);
	if (total <= 0) return [pts[0][0], pts[0][1]];
	const target = clamp(s, 0, 1) * total;
	let walked = 0;
	for (let i = 1; i < pts.length; i++) {
		const segment = Math.hypot(
			pts[i][0] - pts[i - 1][0],
			pts[i][1] - pts[i - 1][1],
		);
		if (walked + segment >= target) {
			const t = segment === 0 ? 0 : (target - walked) / segment;
			return [
				pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t,
				pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t,
			];
		}
		walked += segment;
	}
	const last = pts[pts.length - 1];
	return [last[0], last[1]];
}

export function cordRows(source: KhipuSource): CordData[] {
	return (source.cords ?? [])
		.map(normalizeCord)
		.filter((cord) => cord.cid !== "");
}

function attachedCords(source: KhipuSource): CordData[] {
	return (source.cords ?? [])
		.map(normalizeCord)
		.filter((cord) => cord.cid !== "")
		.filter((cord) => cord.kind === "pendant" || cord.kind === "top")
		.sort((a, b) => a.seq - b.seq || a.gord - b.gord || a.index - b.index);
}

function groupMap(source: KhipuSource): Map<string, GroupData> {
	const map = new Map<string, GroupData>();
	(source.groups ?? []).forEach((row, index) => {
		const group = normalizeGroup(row, index);
		if (!map.has(group.gid)) map.set(group.gid, group);
	});
	return map;
}

export function defaultMode(_k: KhipuSource): DiagramMode {
	return "schematic";
}

export function layoutKhipu(
	source: KhipuSource,
	palette: Record<string, string> = {},
	mode: DiagramMode = "physical",
): DiagramModel {
	const attachedData = attachedCords(source);
	const groups = groupMap(source);
	const allCords = (source.cords ?? [])
		.map(normalizeCord)
		.filter((cord) => cord.cid !== "");

	const attachedIds = new Set(attachedData.map((cord) => cord.cid));
	const children = new Map<string, CordData[]>();
	for (const cord of allCords) {
		if (cord.parent == null || attachedIds.has(cord.cid)) continue;
		const list = children.get(cord.parent) ?? [];
		list.push(cord);
		children.set(cord.parent, list);
	}
	for (const list of children.values()) {
		list.sort((a, b) => a.seq - b.seq || a.gord - b.gord || a.index - b.index);
	}

	const knownLengths = allCords
		.map((cord) => cord.len)
		.filter((value): value is number => value != null && value > 0);
	const medianLength = median(knownLengths) ?? 20;
	const schematicSlots = Math.min(
		SCHEMATIC_MAX_SLOTS,
		Math.max(
			SCHEMATIC_MIN_SLOTS,
			attachedData.length * SCHEMATIC_SLOTS_PER_CORD,
		),
	);
	const unit =
		mode === "physical"
			? 1
			: schematicSlots / (medianLength > 0 ? medianLength : 20);
	const fallbackLength = mode === "physical" ? medianLength : schematicSlots;

	const lengthOf = (cord: CordData): { len: number; missing: boolean } => {
		if (cord.len != null && cord.len > 0)
			return { len: cord.len * unit, missing: false };
		return { len: fallbackLength, missing: true };
	};

	const maxPos = attachedData.reduce(
		(max, cord) => (cord.pos != null ? Math.max(max, cord.pos) : max),
		0,
	);
	const primaryLengthCm = source.primary?.length_cm ?? null;
	const physicalWidth = Math.max(primaryLengthCm ?? 0, maxPos + 1.5, 1.5);

	const fanCache = new Map<string, number>();
	const fanOf = (cid: string): number => {
		const cached = fanCache.get(cid);
		if (cached != null) return cached;
		const kids = children.get(cid) ?? [];
		let left = 0;
		let right = 0;
		let deep = 0;
		kids.forEach((kid, index) => {
			if (index % 2 === 1) left += 1;
			else right += 1;
			deep = Math.max(deep, fanOf(kid.cid));
		});
		const fan = Math.max(left, right, deep);
		fanCache.set(cid, fan);
		return fan;
	};

	const groupGaps = [...groups.values()]
		.map((group) => group.gap)
		.filter((value): value is number => value != null && value > 0);
	const sortedGroups = [...groups.values()].sort((a, b) => a.index - b.index);
	const measuredGaps: number[] = [];
	for (let i = 1; i < sortedGroups.length; i++) {
		const previous = sortedGroups[i - 1];
		const current = sortedGroups[i];
		if (
			previous.end != null &&
			current.start != null &&
			current.start > previous.end
		) {
			measuredGaps.push(current.start - previous.end);
		}
	}
	const medianGap = median(groupGaps.length > 0 ? groupGaps : measuredGaps);

	const breakFor = (gid: string | null): number => {
		const group = gid != null ? groups.get(gid) : undefined;
		const gap = group?.gap ?? null;
		if (gap != null && gap > 0 && medianGap != null && medianGap > 0) {
			return clamp(gap / medianGap, 1.5, 4);
		}
		return 2;
	};

	const pending = attachedData.filter((cord) => cord.pos == null);
	const pendingByGroup = new Map<string, CordData[]>();
	for (const cord of pending) {
		const key = cord.g ?? "";
		const list = pendingByGroup.get(key) ?? [];
		list.push(cord);
		pendingByGroup.set(key, list);
	}

	const placement = new Map<string, { x: number; approx: boolean }>();
	let cursor = 0;
	let fallbackCursor = 0;
	let previousGroup: string | null = null;
	for (const cord of attachedData) {
		if (mode === "physical") {
			if (cord.pos != null) {
				placement.set(cord.cid, {
					x: clamp(cord.pos, 0, physicalWidth),
					approx: false,
				});
				continue;
			}
			const group = cord.g != null ? groups.get(cord.g) : undefined;
			if (group?.start != null && group.end != null) {
				const list = pendingByGroup.get(cord.g ?? "") ?? [];
				const index = list.indexOf(cord);
				const count = list.length;
				const t = count <= 1 ? 0 : index / (count - 1);
				placement.set(cord.cid, {
					x: group.start + (group.end - group.start) * t,
					approx: true,
				});
				continue;
			}
			fallbackCursor += 1;
			placement.set(cord.cid, { x: fallbackCursor, approx: true });
			continue;
		}
		if (previousGroup != null && previousGroup !== (cord.g ?? "")) {
			cursor += breakFor(cord.g);
		}
		placement.set(cord.cid, { x: cursor, approx: false });
		cursor += 1 + 0.45 * fanOf(cord.cid);
		previousGroup = cord.g ?? "";
	}

	const byCid = new Map<string, CordGeom>();
	const cords: CordGeom[] = [];
	const order: string[] = [];

	const dirFor = (cord: CordData, parentDir: -1 | 1): -1 | 1 => {
		if (cord.kind === "top" || cord.up) return -1;
		if (cord.kind === "subsidiary") return parentDir;
		return 1;
	};

	const build = (
		cord: CordData,
		depth: number,
		parentDir: -1 | 1,
	): CordGeom => {
		const placed = placement.get(cord.cid);
		const dir = dirFor(cord, parentDir);
		const { len, missing } = lengthOf(cord);
		const x = placed?.x ?? 0;
		const geom: CordGeom = {
			cid: cord.cid,
			path: cord.path,
			parent: cord.parent,
			kind: cord.kind,
			dir,
			attached: placed != null,
			detached: false,
			approxX: placed?.approx ?? true,
			bands: parseColorCode(cord.colorCode, palette),
			colorCode: cord.colorCode,
			len,
			lengthCm: cord.len,
			value: cord.value,
			missingLength: missing,
			pos: cord.pos,
			group: cord.g,
			gord: cord.gord,
			depth,
			subtreeSize: 1,
			pts: [
				[x, 0],
				[x, dir * len],
			],
			anchor: rectAt(x, 0),
			x,
		};
		return geom;
	};

	for (const cord of attachedData) {
		const geom = build(cord, 1, 1);
		byCid.set(geom.cid, geom);
		cords.push(geom);
		order.push(geom.cid);
	}

	const buildChildren = (parent: CordGeom): void => {
		const kids = children.get(parent.cid) ?? [];
		const count = kids.length;
		const parentCm = parent.lengthCm;
		const parentRendered = pathLength(parent.pts);
		const bucket = byCidChildren(parent.cid);
		kids.forEach((kid, index) => {
			const { len, missing } = lengthOf(kid);
			let fraction: number;
			if (
				kid.pos != null &&
				parentCm != null &&
				parentCm > 0 &&
				kid.pos <= parentCm
			) {
				fraction = clamp(kid.pos / parentCm, 0, 1);
			} else if (kid.pos != null && parentCm == null && parentRendered > 0) {
				fraction = clamp(kid.pos / Math.max(parentRendered, 1e-6), 0, 1);
			} else {
				fraction = (index + 1) / (count + 1);
			}
			const attach = pointAt(parent, fraction);
			const side = index % 2 === 1 ? -1 : 1;
			const dir = dirFor(kid, parent.dir);
			const baseRadius =
				(mode === "physical" ? 0.35 : 0.45) * (1 + 0.15 * (parent.depth - 1));
			const radius =
				len > 0 ? Math.min(baseRadius, len / (Math.PI / 2)) : baseRadius;
			const centerX = attach[0] + side * radius;
			const pts: [number, number][] = [attach];
			const SEGMENTS = 6;
			for (let step = 1; step <= SEGMENTS; step++) {
				const angle = (step / SEGMENTS) * (Math.PI / 2);
				pts.push([
					centerX - side * radius * Math.cos(angle),
					attach[1] + dir * radius * Math.sin(angle),
				]);
			}
			const tail = Math.max(0, len - (Math.PI * radius) / 2);
			const elbowX = pts[pts.length - 1][0];
			const elbowY = pts[pts.length - 1][1];
			pts.push([elbowX, elbowY + dir * tail]);
			const end = pts[pts.length - 1];
			const geom: CordGeom = {
				cid: kid.cid,
				path: kid.path,
				parent: parent.cid,
				kind: kid.kind,
				dir,
				attached: true,
				detached: false,
				approxX: false,
				bands: parseColorCode(kid.colorCode, palette),
				colorCode: kid.colorCode,
				len,
				lengthCm: kid.len,
				value: kid.value,
				missingLength: missing,
				pos: kid.pos,
				group: kid.g ?? parent.group,
				gord: kid.gord,
				depth: parent.depth + 1,
				subtreeSize: 1,
				pts,
				anchor: rectAt(end[0], end[1]),
				x: attach[0],
			};
			byCid.set(geom.cid, geom);
			cords.push(geom);
			order.push(geom.cid);
			bucket.push(geom);
			buildChildren(geom);
		});
	};

	const childGeoms = new Map<string, CordGeom[]>();
	const byCidChildren = (cid: string): CordGeom[] => {
		const list = childGeoms.get(cid) ?? [];
		childGeoms.set(cid, list);
		return list;
	};

	for (const cord of attachedData) {
		const geom = byCid.get(cord.cid);
		if (geom) buildChildren(geom);
	}

	const unresolved = allCords.filter(
		(cord) => !byCid.has(cord.cid) && !attachedIds.has(cord.cid),
	);
	let stub = 0;
	for (const cord of unresolved) {
		const { len, missing } = lengthOf(cord);
		const x = (mode === "physical" ? physicalWidth : cursor) + 1.2 + stub * 0.9;
		stub += 1;
		const dir: -1 | 1 = cord.up || cord.kind === "top" ? -1 : 1;
		const geom: CordGeom = {
			cid: cord.cid,
			path: cord.path,
			parent: cord.parent,
			kind: "subsidiary",
			dir,
			attached: false,
			detached: true,
			approxX: true,
			bands: parseColorCode(cord.colorCode, palette),
			colorCode: cord.colorCode,
			len: len * 0.5,
			lengthCm: cord.len,
			value: cord.value,
			missingLength: missing,
			pos: cord.pos,
			group: cord.g,
			gord: cord.gord,
			depth: Math.max(2, cord.level),
			subtreeSize: 1,
			pts: [
				[x, 0],
				[x, dir * len * 0.5],
			],
			anchor: rectAt(x, dir * len * 0.5),
			x,
		};
		byCid.set(geom.cid, geom);
		cords.push(geom);
		order.push(geom.cid);
	}

	const subtreeSize = (cid: string): number => {
		const geom = byCid.get(cid);
		if (!geom) return 0;
		const kids = childGeoms.get(cid) ?? [];
		let total = 1;
		for (const kid of kids) total += subtreeSize(kid.cid);
		geom.subtreeSize = total;
		return total;
	};
	for (const cord of attachedData) subtreeSize(cord.cid);

	const knotsByCord = new Map<string, KnotData[]>();
	for (const knot of (source.knots ?? []).map(normalizeKnot)) {
		const list = knotsByCord.get(knot.cid) ?? [];
		list.push(knot);
		knotsByCord.set(knot.cid, list);
	}

	const knots: KnotGeom[] = [];
	for (const [cid, list] of knotsByCord) {
		const geom = byCid.get(cid);
		if (!geom) continue;
		list.forEach((knot, index) => {
			const fraction =
				knot.posCm != null && geom.lengthCm != null && geom.lengthCm > 0
					? clamp(knot.posCm / geom.lengthCm, 0, 1)
					: (index + 1) / (list.length + 1);
			const point = pointAt(geom, fraction);
			knots.push({
				cid,
				type: knot.type,
				turns: knot.turns,
				posCm: knot.posCm,
				kind: glyphOf(knot.type),
				x: point[0],
				y: point[1],
				approx: knot.posCm == null,
			});
		});
	}

	const groupGeoms: GroupGeom[] = [];
	const attachedByGroup = new Map<string, CordGeom[]>();
	for (const geom of cords) {
		if (!geom.attached || geom.group == null) continue;
		if (geom.kind !== "pendant" && geom.kind !== "top") continue;
		const list = attachedByGroup.get(geom.group) ?? [];
		list.push(geom);
		attachedByGroup.set(geom.group, list);
	}
	for (const [gid, list] of attachedByGroup) {
		const data = groups.get(gid);
		const xs = list.map((geom) => geom.x);
		groupGeoms.push({
			gid,
			index: data?.index ?? groupGeoms.length,
			count: list.length,
			x0: Math.min(...xs),
			x1: Math.max(...xs),
			start: data?.start ?? null,
			end: data?.end ?? null,
			gapCm: data?.gap ?? null,
		});
	}
	groupGeoms.sort((a, b) => a.index - b.index);

	const primaryLength =
		mode === "physical"
			? (primaryLengthCm ?? physicalWidth)
			: Math.max(cursor, 1.5);

	let minX = 0;
	let maxX = primaryLength;
	let minY = 0;
	let maxY = 0;
	for (const geom of cords) {
		for (const point of geom.pts) {
			minX = Math.min(minX, point[0]);
			maxX = Math.max(maxX, point[0]);
			minY = Math.min(minY, point[1]);
			maxY = Math.max(maxY, point[1]);
		}
		minX = Math.min(minX, geom.anchor.left);
		maxX = Math.max(maxX, geom.anchor.right);
		minY = Math.min(minY, geom.anchor.top);
		maxY = Math.max(maxY, geom.anchor.bottom);
	}

	const attached = cords.filter((geom) => geom.depth === 1);
	const subsidiaries = cords.filter((geom) => geom.depth > 1);

	return {
		mode,
		unit: mode === "physical" ? "cm" : "slot",
		primary: {
			x0: 0,
			x1: primaryLength,
			y: 0,
			bands: parseColorCode(source.primary?.color ?? null, palette),
			lengthCm: primaryLengthCm,
		},
		cords,
		attached,
		subsidiaries,
		knots,
		groups: groupGeoms,
		byCid,
		childrenOf: childGeoms,
		order,
		bbox: { left: minX, top: minY, right: maxX, bottom: maxY },
		width: maxX - minX,
		height: maxY - minY,
		minX,
		maxX,
		minY,
		maxY,
		empty: cords.length === 0,
		stats: {
			cords: cords.length,
			pendants: attached.filter((geom) => geom.kind === "pendant").length,
			tops: attached.filter((geom) => geom.kind === "top").length,
			subsidiaries: subsidiaries.length,
			knots: knots.length,
			missingLengths: cords.filter((geom) => geom.missingLength).length,
			approx: cords.filter((geom) => geom.approxX).length,
			detached: cords.filter((geom) => geom.detached).length,
		},
	};
}

export function paddedBox(
	model: DiagramModel,
	padding: number,
): { left: number; top: number; right: number; bottom: number } {
	return {
		left: model.bbox.left - padding,
		top: model.bbox.top - padding,
		right: model.bbox.right + padding,
		bottom: model.bbox.bottom + padding,
	};
}

export function cordLengthCm(geom: CordGeom): number {
	return geom.lengthCm ?? 0;
}

export function pathData(pts: readonly [number, number][]): string {
	if (pts.length === 0) return "";
	return pts
		.map(
			(point, index) =>
				`${index === 0 ? "M" : "L"}${round(point[0])} ${round(point[1])}`,
		)
		.join(" ");
}

function round(value: number): string {
	return Number.isFinite(value) ? String(Math.round(value * 1000) / 1000) : "0";
}
