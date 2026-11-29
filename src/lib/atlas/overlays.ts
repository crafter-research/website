import {
	type Cord,
	type Khipu,
	type KhipuLink,
	parseCords,
	parseK8,
} from "./data";
import type { BoundaryGeom, DiagramModel } from "./diagram";

export type DiffClass = "differ" | "register_shift" | "single";

export interface OverlayState {
	diffs: boolean;
	k8: boolean;
	k10: boolean;
}

export interface LinkJump {
	linkId: string;
	otherId: string;
	kind: KhipuLink["kind"];
	url: string;
	count: number;
}

export interface OverlayData {
	diffByCid: Map<string, DiffClass>;
	k10ByCid: Map<
		string,
		{ linkId: string; otherId: string; otherCid: string; index: number }
	>;
	jumps: LinkJump[];
	diffCounts: Record<DiffClass, number>;
}

export function initialOverlayState(): OverlayState {
	return { diffs: true, k8: false, k10: true };
}

export function classifyCord(cord: Cord): DiffClass | null {
	if (cord.cstat === "okr" || cord.cstat === "kfg") return "single";
	if (cord.vstat === "differ") return "differ";
	if (cord.vstat === "register_shift") return "register_shift";
	if (cord.v_okr == null || cord.v_kfg == null) {
		if (cord.v_okr == null && cord.v_kfg == null) return null;
		return "single";
	}
	return null;
}

export function buildOverlayData(
	khipu: Khipu,
	links: KhipuLink[],
	model: DiagramModel,
): OverlayData {
	const diffByCid = new Map<string, DiffClass>();
	const diffCounts: Record<DiffClass, number> = {
		differ: 0,
		register_shift: 0,
		single: 0,
	};
	for (const cord of parseCords(khipu)) {
		const cls = classifyCord(cord);
		if (!cls) continue;
		diffByCid.set(cord.cid, cls);
		diffCounts[cls] += 1;
	}

	const k10ByCid = new Map<
		string,
		{ linkId: string; otherId: string; otherCid: string; index: number }
	>();
	const jumps: LinkJump[] = [];
	for (const link of links) {
		if (link.a !== khipu.id && link.b !== khipu.id) continue;
		const side = link.a === khipu.id ? 0 : 1;
		const otherId = link.a === khipu.id ? link.b : link.a;
		if (link.pairs.length > 0) {
			link.pairs.forEach((pair, index) => {
				const own = side === 0 ? pair[0] : pair[1];
				const other = side === 0 ? pair[1] : pair[0];
				if (!model.byCid.has(own)) return;
				k10ByCid.set(own, { linkId: link.id, otherId, otherCid: other, index });
			});
			jumps.push({
				linkId: link.id,
				otherId,
				kind: link.kind,
				url: `/atlas/compare?a=${encodeURIComponent(link.a)}&b=${encodeURIComponent(link.b)}`,
				count: link.pairs.length,
			});
		} else {
			jumps.push({
				linkId: link.id,
				otherId,
				kind: link.kind,
				url: `/atlas/compare?a=${encodeURIComponent(link.a)}&b=${encodeURIComponent(link.b)}`,
				count: 0,
			});
		}
	}

	return { diffByCid, k10ByCid, jumps, diffCounts };
}

export function k8Boundaries(
	khipu: Khipu,
	model: DiagramModel,
): BoundaryGeom[] {
	const k8 = parseK8(khipu);
	if (!k8) return [];
	return k8.boundaries
		.map(([gid, gap, r, topq]) => {
			const index = model.groups.findIndex((group) => group.gid === gid);
			if (index < 0) return null;
			const current = model.groups[index];
			const next = model.groups[index + 1];
			const x = next
				? (current.x1 + next.x0) / 2
				: Math.min(model.width, current.x1 + Math.max(1, gap) / 2);
			return { gid, x, gap, r, topq: topq === 1 };
		})
		.filter((entry): entry is BoundaryGeom => entry != null);
}

export function diffLabel(cls: DiffClass): string {
	if (cls === "differ") return "Values differ";
	if (cls === "register_shift") return "Register shift";
	return "Single source";
}

export function overlayCounts(data: OverlayData): {
	diffs: number;
	k10: number;
	k8: number;
} {
	return {
		diffs:
			data.diffCounts.differ +
			data.diffCounts.register_shift +
			data.diffCounts.single,
		k10: data.k10ByCid.size,
		k8: 0,
	};
}
