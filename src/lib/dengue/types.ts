export interface RegionSeries {
	label: string;
	y2023: (number | null)[];
	y2024: (number | null)[];
	y2025: (number | null)[];
	conf26: (number | null)[];
	prob26: (number | null)[];
	y2026: (number | null)[];
}

export interface DeptRow {
	name: string;
	conf: number;
	prob: number;
	total: number;
	inc100k: number;
	inv: number;
	rel: number;
	deaths: number;
	cfr: number;
}

export interface MomentumMetrics {
	se46: number;
	se47Obs: number;
	accel4w: number | null;
	projSe47: number;
	projSe47Lo: number;
	projSe47Hi: number;
	projSe48: number;
	spark12: number[];
}

export interface MapDept extends MomentumMetrics {
	key: string;
	label: string;
	macro: string;
	d: string;
	cx: number;
	cy: number;
	total: number;
	conf: number;
	prob: number;
	inc100k: number;
	qInc: "1" | "2" | "3" | "4" | "5" | "nd";
	deaths: number;
	cfr: number;
	se40_46_24: number;
	se40_46_26: number;
	jump26vs24: number | null;
	pctProbTail: number;
}

export interface LimaDirisRow extends DeptRow, MomentumMetrics {
	key: string;
	label: string;
	macro: string;
	jump26vs24: number | null;
	pctProbTail: number;
}

export interface AgeGroupRow {
	label: string;
	short: string;
	range: string;
	conf: number;
	prob: number;
	total: number;
	fem: number;
	mas: number;
	deathsRel: number;
	deathsInv: number;
	deaths: number;
	pctCases: number;
	pctDeaths: number;
	cfr: number;
}

export interface SexRow {
	sex: string;
	total: number;
	deaths: number;
	pctCases: number;
	pctDeaths: number;
	cfr: number;
}

export interface DengueSnapshot {
	meta: {
		cut: string;
		sala_sha256: string;
		icen_sha256: string;
		last_modified: string;
	};
	regions: Record<string, RegionSeries>;
	depts: DeptRow[];
	mapDepts: MapDept[];
	limaDiris: LimaDirisRow[];
	peruMomentum: MomentumMetrics;
	demographics: {
		ageGroups: AgeGroupRow[];
		sexSplit: SexRow[];
	};
	icen: [number, number, number][];
}

export type MapMetric = "inc100k" | "jump26vs24" | "pctProbTail";
export type DashMapMetric = "inc100k" | "accel4w" | "jump26vs24" | "proj7d";
export type MapLevel = "depts" | "districts";

export interface DistrictFeature {
	id: string;
	name: string;
	dept: string;
	prov: string;
	cases: number | null;
	casesLabel: string;
	masked: boolean;
	inc100k: number;
	qInc: "1" | "2" | "3" | "4" | "5" | "nd";
	qCases: "1" | "2" | "3" | "4" | "5";
	cx: number;
	cy: number;
	bbox: [number, number, number, number];
	d: string;
}

export interface DistrictsDataset {
	meta: {
		count: number;
		matched: number;
		privacy: string;
	};
	deptBboxes: Record<string, [number, number, number, number]>;
	limaMetroBbox: [number, number, number, number];
	districts: DistrictFeature[];
}

export const fmt = (n: number | null | undefined) =>
	n == null ? "-" : Math.round(n).toLocaleString("es-PE");

export const fmt1 = (n: number | null | undefined) =>
	n == null ? "-" : Number(n).toFixed(1).replace(".", ",");

export const fmt2 = (n: number | null | undefined) =>
	n == null ? "-" : Number(n).toFixed(2).replace(".", ",");

export const HATCH_DEFS = `<defs><pattern id="dg-hatch-anom" width="6" height="6" patternTransform="rotate(45 0 0)" patternUnits="userSpaceOnUse"><line x1="0" y1="0" x2="0" y2="6" class="hatch-anom"/></pattern><pattern id="dg-hatch-prov" width="5" height="5" patternTransform="rotate(45 0 0)" patternUnits="userSpaceOnUse"><line x1="0" y1="0" x2="0" y2="5" class="hatch-prov"/></pattern><pattern id="dg-hatch-mute" width="6" height="6" patternTransform="rotate(45 0 0)" patternUnits="userSpaceOnUse"><line x1="0" y1="0" x2="0" y2="6" class="hatch-mute"/></pattern></defs>`;
