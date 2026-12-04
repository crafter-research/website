import type { ExpressionSpecification } from "maplibre-gl";
import type { PolyGeom } from "./geo";
import {
	type DashMapMetric,
	type DengueSnapshot,
	fmt,
	fmt1,
	fmt2,
	type MapLevel,
} from "./types";

export interface DeptProps {
	key: string;
	label: string;
	macro: string;
	total: number;
	inc100k: number;
	deaths: number;
	cfr: number;
	accel4w: number;
	jump26vs24: number;
	projSe47: number;
	pctProbTail: number;
	bbox: [number, number, number, number];
	center: [number, number];
}

export interface DistProps {
	id: string;
	name: string;
	dept: string;
	deptLabel: string;
	prov: string;
	cases: number;
	casesLabel: string;
	masked: boolean;
	inc100k: number;
	tier: string;
	bbox: [number, number, number, number];
	center: [number, number];
}

export interface GeoCollection<P> {
	type: "FeatureCollection";
	features: Array<{
		type: "Feature";
		id: number;
		properties: P;
		geometry: PolyGeom;
	}>;
}

export const PERU_BOUNDS: [[number, number], [number, number]] = [
	[-81.5, -18.4],
	[-68.6, 0.1],
];

export const LIMA_METRO_BOUNDS: [[number, number], [number, number]] = [
	[-77.22, -12.36],
	[-76.72, -11.72],
];

export const DASH_LEGEND: Record<
	DashMapMetric,
	{ unit: string; ticks: string[] }
> = {
	inc100k: {
		unit: "casos / 100 mil hab.",
		ticks: ["<50", "50", "200", "600", "1.2k+"],
	},
	accel4w: {
		unit: "aceleración SE 44-46 / SE 41-43",
		ticks: ["<0,9x", "0,9x", "1,3x", "1,8x", "2,5x+"],
	},
	jump26vs24: {
		unit: "factor nov 2026 vs 2024",
		ticks: ["<2x", "2x", "10x", "40x", "120x+"],
	},
	proj7d: {
		unit: "proy. SE 47 (expl. · casos/sem)",
		ticks: ["<50", "50", "250", "1k", "2.5k+"],
	},
};

export function isLightTheme(): boolean {
	const t = document.documentElement.dataset.theme;
	if (t === "light") return true;
	if (t === "dark") return false;
	return window.matchMedia("(prefers-color-scheme: light)").matches;
}

export function getRamp(light: boolean) {
	return light
		? {
				base: "#fafdfb",
				ink: "#07100d",
				hair: "rgba(23, 63, 49, 0.42)",
				nd: "#e6efe9",
				c1: "#dcebe2",
				c2: "#b4d2c1",
				c3: "#7aae93",
				c4: "#468065",
				c5: "#24523f",
				anom: "#b8432a",
			}
		: {
				base: "#040a08",
				ink: "#eef4ec",
				hair: "rgba(207, 231, 210, 0.32)",
				nd: "#101c17",
				c1: "#12231c",
				c2: "#274739",
				c3: "#4c7a64",
				c4: "#88b69d",
				c5: "#cfe7d2",
				anom: "#f08a6b",
			};
}

export function fillExprForMetric(
	metric: DashMapMetric,
	light: boolean,
): ExpressionSpecification {
	const r = getRamp(light);
	if (metric === "accel4w") {
		return [
			"case",
			["<", ["get", "accel4w"], 0],
			r.nd,
			[
				"step",
				["get", "accel4w"],
				r.c1,
				0.9,
				r.c2,
				1.3,
				r.c3,
				1.8,
				r.c4,
				2.5,
				r.c5,
			],
		];
	}
	if (metric === "jump26vs24") {
		return [
			"case",
			["<", ["get", "jump26vs24"], 0],
			r.nd,
			[
				"step",
				["get", "jump26vs24"],
				r.c1,
				2,
				r.c2,
				10,
				r.c3,
				40,
				r.c4,
				120,
				r.c5,
			],
		];
	}
	if (metric === "proj7d") {
		return [
			"case",
			["<=", ["get", "projSe47"], 0],
			r.nd,
			[
				"step",
				["get", "projSe47"],
				r.c1,
				50,
				r.c2,
				250,
				r.c3,
				1000,
				r.c4,
				2500,
				r.c5,
			],
		];
	}
	return [
		"case",
		["<=", ["get", "inc100k"], 0],
		r.nd,
		[
			"step",
			["get", "inc100k"],
			r.c1,
			50,
			r.c2,
			200,
			r.c3,
			600,
			r.c4,
			1200,
			r.c5,
		],
	];
}

export function distFillExpr(light: boolean): ExpressionSpecification {
	const r = getRamp(light);
	return [
		"step",
		["get", "inc100k"],
		r.c1,
		50,
		r.c2,
		200,
		r.c3,
		600,
		r.c4,
		1200,
		r.c5,
	];
}

export function renderMapChrome(opts: {
	data: DengueSnapshot;
	level: MapLevel;
	metric: DashMapMetric;
	activeKey: string;
	focusScope: string;
	selectedDist: DistProps | null;
	pinLabel: string | null;
	zeroCaseLocation: { deptLabel: string; deptKey: string } | null;
	distsData: GeoCollection<DistProps> | null;
	onSelect: (key: string) => void;
	onFocusDistrict: (p: DistProps) => void;
}) {
	const {
		data,
		level,
		metric,
		activeKey,
		focusScope,
		selectedDist,
		pinLabel,
		zeroCaseLocation,
		distsData,
		onSelect,
		onFocusDistrict,
	} = opts;
	const legendEl = document.getElementById("db-map-legend");
	const insetEl = document.getElementById("db-map-inset");
	const hotspotsEl = document.getElementById("db-dist-hotspots");
	const distCardEl = document.getElementById("db-dist-card");

	if (distCardEl) {
		if (!selectedDist && !zeroCaseLocation) {
			distCardEl.innerHTML = "";
		} else if (!selectedDist && zeroCaseLocation) {
			const parent = data.mapDepts.find(
				(m) => m.key === zeroCaseLocation.deptKey,
			);
			const accTxt = parent?.accel4w != null ? `${fmt2(parent.accel4w)}x` : "-";
			distCardEl.innerHTML = `
				<div class="db-dist-card">
					<div class="db-dist-card-head">
						<div>
							<span class="db-kicker-mini">${pinLabel ?? "Ubicación consultada"} · ${zeroCaseLocation.deptLabel}</span>
							<strong>Distrito sin casos notificados al corte</strong>
						</div>
						<span class="db-tier">Sin reporte 2026</span>
					</div>
					<div class="db-dist-card-metrics">
						<div><span>Dpto. casos</span><b>${fmt(parent?.total)}</b></div>
						<div><span>Dpto. inc / 100k</span><b>${fmt1(parent?.inc100k)}</b></div>
						<div><span>Acel. dpto (4s)</span><b>${accTxt}</b></div>
					</div>
					<p class="db-family-note">
						<strong>Nota para familias:</strong> no registrar casos en este corte no garantiza riesgo cero por el rezago de notificación (1-3 semanas) y la movilidad entre distritos vecinos. Mantén repelente pediátrico si viajas a zonas con transmisión activa.
					</p>
				</div>
			`;
		} else if (selectedDist) {
			const parent = data.mapDepts.find((m) => m.key === selectedDist.dept);
			const accTxt = parent?.accel4w != null ? `${fmt2(parent.accel4w)}x` : "-";
			const hotTier =
				selectedDist.tier === "Muy alta" || selectedDist.tier === "Alta";
			const prefix = pinLabel ? `${pinLabel} · ` : "";
			distCardEl.innerHTML = `
				<div class="db-dist-card">
					<div class="db-dist-card-head">
						<div>
							<span class="db-kicker-mini">${prefix}${selectedDist.deptLabel} · Prov. ${selectedDist.prov || "-"}</span>
							<strong>${selectedDist.name}</strong>
						</div>
						<div class="db-dist-head-right">
							<span class="db-tier${hotTier ? " is-hot" : ""}">Actividad ${selectedDist.tier}</span>
							<button type="button" class="dg-chip" id="db-copy-dist-link">Copiar enlace</button>
						</div>
					</div>
					<div class="db-dist-card-metrics">
						<div><span>Incidencia / 100k</span><b>${fmt1(selectedDist.inc100k)}</b></div>
						<div><span>Casos 2026</span><b>${selectedDist.casesLabel}</b></div>
						<div><span>Acel. dpto (4s)</span><b class="${(parent?.accel4w ?? 0) >= 1.5 ? "is-anom" : ""}">${accTxt}</b></div>
					</div>
					<p class="db-family-note">
						<strong>Orientación para familias y niños:</strong> ningún distrito es "riesgo cero" por el retraso de reporte (1-3 semanas). En 2026 fallecieron 43 niños (0-11 años). Usa repelente pediátrico (DEET/Icaridina según edad), manga larga entre 6-9 am y 4-7 pm, y mosquiteros. Ante fiebre con dolor abdominal intenso, vómitos persistentes, sangrado o somnolencia, acudir de inmediato a emergencia (NTS 211 MINSA).
					</p>
				</div>
			`;
			const copyDistBtn = document.getElementById("db-copy-dist-link");
			copyDistBtn?.addEventListener("click", () => {
				void navigator.clipboard?.writeText(window.location.href).then(() => {
					copyDistBtn.textContent = "Copiado";
					setTimeout(() => {
						copyDistBtn.textContent = "Copiar enlace";
					}, 1800);
				});
			});
		}
	}

	if (legendEl) {
		const cfg =
			level === "districts" ? DASH_LEGEND.inc100k : DASH_LEGEND[metric];
		legendEl.innerHTML = `
			<div class="dg-legend-unit">${level === "districts" ? "Incidencia distrital / 100 mil hab. (573 distritos INEI)" : cfg.unit}</div>
			<div class="dg-legend">
				<i class="r1"></i><i class="r2"></i><i class="r3"></i><i class="r4"></i><i class="r5"></i>
				<span class="dg-legend-nd"><i class="rnd"></i>s/d</span>
			</div>
			<div class="dg-legend-ticks">${cfg.ticks.map((t) => `<span>${t}</span>`).join("")}<span>0</span></div>
		`;
	}

	if (hotspotsEl) {
		if (level !== "districts" || !distsData) {
			hotspotsEl.innerHTML = "";
		} else {
			const subset =
				focusScope === "lima_metro"
					? distsData.features.filter(
							(f) =>
								(f.properties.dept === "lima" ||
									f.properties.dept === "callao") &&
								(f.properties.prov.toLowerCase() === "lima" ||
									f.properties.prov.toLowerCase() === "callao"),
						)
					: focusScope === "peru"
						? distsData.features
						: distsData.features.filter(
								(f) => f.properties.dept === focusScope,
							);
			const top = [...subset]
				.sort((a, b) => b.properties.cases - a.properties.cases)
				.slice(0, 6);
			const title =
				focusScope === "lima_metro"
					? "Top distritos · Lima Metropolitana y Callao"
					: focusScope === "peru"
						? "Top distritos · Todo el Perú"
						: `Top distritos · ${data.mapDepts.find((m) => m.key === focusScope)?.label ?? focusScope}`;
			hotspotsEl.innerHTML = `
				<div class="dg-inset-title">${title}</div>
				<div class="dg-inset-rows">
					${top
						.map((f) => {
							const p = f.properties;
							const act = selectedDist?.id === p.id ? " active" : "";
							return `<button type="button" class="dg-inset-row${act}" data-hot-dist="${p.id}">
								<span>${p.name}</span>
								<span class="mono">${p.casesLabel} · ${fmt1(p.inc100k)}/100k · ${p.tier}</span>
							</button>`;
						})
						.join("")}
				</div>
			`;
			hotspotsEl
				.querySelectorAll<HTMLButtonElement>("[data-hot-dist]")
				.forEach((btn) => {
					btn.addEventListener("click", () => {
						const hit = distsData.features.find(
							(f) => f.properties.id === btn.dataset.hotDist,
						);
						if (hit) onFocusDistrict(hit.properties);
					});
				});
		}
	}

	if (insetEl) {
		insetEl.innerHTML = `
			<div class="dg-inset-title">Lima Metropolitana (4 DIRIS) y Callao</div>
			<div class="dg-inset-rows">
				${data.limaDiris
					.map((row) => {
						const isAct = activeKey === row.key ? " active" : "";
						const acc = row.accel4w != null ? `${fmt1(row.accel4w)}x` : "-";
						return `<button type="button" class="dg-inset-row${isAct}" data-db-inset="${row.key}">
							<span>${row.label.replace("DIRIS ", "")}</span>
							<span class="mono">${fmt(row.total)} · ${acc} · ~${fmt(row.projSe47)}/sem</span>
						</button>`;
					})
					.join("")}
			</div>
		`;
		insetEl
			.querySelectorAll<HTMLButtonElement>("[data-db-inset]")
			.forEach((btn) => {
				btn.addEventListener("click", () => {
					const k = btn.dataset.dbInset;
					if (k) onSelect(k);
				});
			});
	}
}
