import {
	type CordData,
	cordRows,
	type DiagramModel,
	type KhipuSource,
} from "./diagram";

export type DiffClass = "differ" | "register_shift" | "single";
export type LinkLabel =
	| "lead"
	| "control"
	| "candidate"
	| "exploratory"
	| "literature"
	| "alias";

export type OverlayName = "diffs" | "links" | "knots" | "spacing" | "ruler";

export const OVERLAY_NAMES: readonly OverlayName[] = [
	"diffs",
	"links",
	"knots",
	"spacing",
	"ruler",
];

export type OverlayState = Record<OverlayName, boolean>;

export function defaultOverlays(): OverlayState {
	return {
		diffs: true,
		links: true,
		knots: false,
		spacing: false,
		ruler: false,
	};
}

export function isOverlayName(value: unknown): value is OverlayName {
	return (
		typeof value === "string" &&
		(OVERLAY_NAMES as readonly string[]).includes(value)
	);
}

export function parseOverlays(value: string | null | undefined): OverlayName[] {
	if (value == null || value.trim() === "") return [];
	return [
		...new Set(
			value
				.split(",")
				.map((entry) => entry.trim())
				.filter(isOverlayName),
		),
	];
}

export function overlayStateFrom(list: readonly OverlayName[]): OverlayState {
	const state: OverlayState = {
		diffs: false,
		links: false,
		knots: false,
		spacing: false,
		ruler: false,
	};
	for (const name of list) state[name] = true;
	return state;
}

export function toggleOverlay(
	state: OverlayState,
	name: OverlayName,
): OverlayState {
	return { ...state, [name]: !state[name] };
}

export interface LinkSource {
	id: string;
	a: string;
	b: string;
	kind: string;
	label?: string | null;
	test?: string | null;
	pairs?: readonly (readonly string[])[];
}

export interface LinkMark {
	cid: string;
	linkId: string;
	otherId: string;
	otherCid: string;
	index: number;
	label: LinkLabel;
}

export interface LinkJump {
	linkId: string;
	otherId: string;
	kind: string;
	label: LinkLabel;
	url: string;
	count: number;
}

export interface SpacingRow {
	gid: string;
	next: string | null;
	gapCm: number | null;
	x0: number;
	x1: number;
}

export interface OverlayData {
	diffByCid: Map<string, DiffClass>;
	linkByCid: Map<string, LinkMark>;
	jumps: LinkJump[];
	spacings: SpacingRow[];
	diffCounts: Record<DiffClass, number>;
}

export function classifyCord(cord: CordData): DiffClass | null {
	if (cord.vstat === "differ") return "differ";
	if (cord.vstat === "register_shift") return "register_shift";
	if (cord.cstat === "okr" || cord.cstat === "kfg") return "single";
	return null;
}

export function diffLabel(cls: DiffClass): string {
	if (cls === "differ") return "Values differ";
	if (cls === "register_shift") return "Register shift";
	return "Single source";
}

export function linkLabel(label: string | null | undefined): LinkLabel {
	if (
		label === "lead" ||
		label === "control" ||
		label === "candidate" ||
		label === "exploratory" ||
		label === "literature" ||
		label === "alias"
	) {
		return label;
	}
	return "candidate";
}

export function spacingRows(model: DiagramModel): SpacingRow[] {
	const rows: SpacingRow[] = [];
	for (let i = 0; i < model.groups.length; i++) {
		const current = model.groups[i];
		const next = model.groups[i + 1] ?? null;
		const gapCm =
			next != null && current.end != null && next.start != null
				? next.start - current.end
				: null;
		rows.push({
			gid: current.gid,
			next: next?.gid ?? null,
			gapCm,
			x0: current.x1,
			x1: next?.x0 ?? current.x1,
		});
	}
	return rows;
}

export function buildOverlayData(
	source: KhipuSource & { id?: string },
	links: readonly LinkSource[],
	model: DiagramModel,
): OverlayData {
	const diffByCid = new Map<string, DiffClass>();
	const diffCounts: Record<DiffClass, number> = {
		differ: 0,
		register_shift: 0,
		single: 0,
	};
	for (const cord of cordRows(source)) {
		const cls = classifyCord(cord);
		if (cls == null) continue;
		diffByCid.set(cord.cid, cls);
		diffCounts[cls] += 1;
	}

	const linkByCid = new Map<string, LinkMark>();
	const jumps: LinkJump[] = [];
	const selfId = source.id ?? "";
	for (const link of links) {
		if (link.a !== selfId && link.b !== selfId) continue;
		const side = link.a === selfId ? 0 : 1;
		const otherId = side === 0 ? link.b : link.a;
		const label = linkLabel(link.label);
		const pairs = (link.pairs ?? []).filter(
			(pair) => pair.length >= 2 && typeof pair[0] === "string",
		);
		pairs.forEach((pair, index) => {
			const own = side === 0 ? pair[0] : pair[1];
			const other = side === 0 ? pair[1] : pair[0];
			if (!model.byCid.has(own)) return;
			if (linkByCid.has(own)) return;
			linkByCid.set(own, {
				cid: own,
				linkId: link.id,
				otherId,
				otherCid: other ?? "",
				index,
				label,
			});
		});
		jumps.push({
			linkId: link.id,
			otherId,
			kind: link.kind,
			label,
			url: `/khipu/compare?a=${encodeURIComponent(link.a)}&b=${encodeURIComponent(link.b)}`,
			count: pairs.length,
		});
	}

	jumps.sort((a, b) => b.count - a.count || a.otherId.localeCompare(b.otherId));

	return {
		diffByCid,
		linkByCid,
		jumps,
		spacings: spacingRows(model),
		diffCounts,
	};
}

export function overlayCounts(
	data: OverlayData,
	model: DiagramModel,
): Record<OverlayName, number> {
	return {
		diffs:
			data.diffCounts.differ +
			data.diffCounts.register_shift +
			data.diffCounts.single,
		links: data.linkByCid.size,
		knots: model.knots.length,
		spacing: data.spacings.length,
		ruler: 0,
	};
}
