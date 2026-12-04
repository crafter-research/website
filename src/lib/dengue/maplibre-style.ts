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
				nd: "#e4ede7",
				c1: "#62a986",
				c2: "#c8b948",
				c3: "#df9d34",
				c4: "#d86b42",
				c5: "#bc3822",
				anom: "#b8432a",
			}
		: {
				base: "#040a08",
				ink: "#eef4ec",
				hair: "rgba(207, 231, 210, 0.34)",
				nd: "#101c17",
				c1: "#246145",
				c2: "#8f832d",
				c3: "#c98b2c",
				c4: "#da6843",
				c5: "#e64a33",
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
			450,
			r.c4,
			900,
			r.c5,
		],
	];
}

export interface H3Props {
	h3: string;
	dept: string;
	count: number;
	tier: string;
	pctGeo: number;
	window: string;
	center: [number, number];
}

export function h3BubbleColorExpr(light: boolean): ExpressionSpecification {
	return light
		? [
				"step",
				["get", "count"],
				"#e3aba0",
				10,
				"#d47d6b",
				20,
				"#c4543f",
				50,
				"#bc3822",
				100,
				"#7e2214",
			]
		: [
				"step",
				["get", "count"],
				"#7c3426",
				10,
				"#a83d2b",
				20,
				"#d45138",
				50,
				"#e64a33",
				100,
				"#f08a6b",
			];
}

export function h3BubbleRadiusExpr(): ExpressionSpecification {
	return [
		"interpolate",
		["linear"],
		["zoom"],
		8.8,
		["step", ["get", "count"], 2.5, 10, 3.8, 20, 5.2, 50, 7.2, 100, 9.5],
		11.5,
		["step", ["get", "count"], 5.2, 10, 7.8, 20, 11, 50, 15, 100, 19.5],
		14,
		["step", ["get", "count"], 7.5, 10, 11.5, 20, 16, 50, 21.5, 100, 27],
	];
}

export function h3CountBand(count: number): string {
	if (count >= 100) return "100+";
	if (count >= 50) return "50-99";
	if (count >= 20) return "20-49";
	if (count >= 10) return "10-19";
	return "5-9";
}

export function districtTierLabel(inc100k: number): string {
	if (inc100k >= 900) return "Muy alta";
	if (inc100k >= 200) return "Alta";
	if (inc100k >= 50) return "Moderada";
	return "Baja";
}

export interface NearbyDistrict {
	prop: DistProps;
	distKm: number;
}

function tierClass(inc100k: number): string {
	if (inc100k >= 900) return "is-c5";
	if (inc100k >= 450) return "is-c4";
	if (inc100k >= 200) return "is-c3";
	if (inc100k >= 50) return "is-c2";
	return "is-c1";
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
	nearbyDists: NearbyDistrict[];
	radiusKm: number;
	hasRadius: boolean;
	h3Enabled: boolean;
	onRadiusChange: (km: number) => void;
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
		nearbyDists,
		radiusKm,
		hasRadius,
		h3Enabled,
		onRadiusChange,
		onSelect,
		onFocusDistrict,
	} = opts;
	const legendEl = document.getElementById("db-map-legend");
	const insetEl = document.getElementById("db-map-inset");
	const hotspotsEl = document.getElementById("db-dist-hotspots");
	const distCardEl = document.getElementById("db-dist-card");
	const nearbyEl = document.getElementById("db-nearby-card");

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
			const tierLabel = districtTierLabel(selectedDist.inc100k);
			const hotTier = tierLabel === "Muy alta" || tierLabel === "Alta";
			const prefix = pinLabel ? `${pinLabel} · ` : "";
			distCardEl.innerHTML = `
				<div class="db-dist-card">
					<div class="db-dist-card-head">
						<div>
							<span class="db-kicker-mini">${prefix}${selectedDist.deptLabel} · Prov. ${selectedDist.prov || "-"}</span>
							<strong>${selectedDist.name.replace(/\s*\*+$/, "")}</strong>
						</div>
						<div class="db-dist-head-right">
							<span class="db-tier${hotTier ? " is-hot" : ""}">Actividad ${tierLabel}</span>
							<button type="button" class="dg-chip" id="db-copy-dist-link">Copiar enlace</button>
						</div>
					</div>
					<div class="db-dist-card-metrics">
						<div><span>Incidencia / 100k</span><b>${fmt1(selectedDist.inc100k)}</b></div>
						<div><span>Casos 2026</span><b>${selectedDist.casesLabel}</b></div>
						<div><span>Acel. dpto (4s)</span><b class="${(parent?.accel4w ?? 0) >= 1.5 ? "is-anom" : ""}">${accTxt}</b></div>
					</div>
					<details class="db-family-fold">
						<summary>Guía pediátrica y signos de alarma (NTS 211) +</summary>
						<p class="db-family-note">
							Ningún distrito es "riesgo cero" por el retraso de reporte (1-3 semanas). En 2026 fallecieron 43 niños (0-11 años). Usa repelente pediátrico (DEET/Icaridina según edad), manga larga entre 6-9 am y 4-7 pm, y mosquiteros. Ante fiebre con dolor abdominal intenso, vómitos persistentes, sangrado o somnolencia, acudir de inmediato a emergencia (NTS 211 MINSA).
						</p>
					</details>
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

	if (nearbyEl) {
		if (!hasRadius || !distsData) {
			nearbyEl.innerHTML = "";
		} else {
			const topNearby = nearbyDists.slice(0, 10);
			nearbyEl.innerHTML = `
				<div class="db-nearby-card">
					<div class="db-nearby-head">
						<div>
							<span class="db-kicker-mini">Radio de ${radiusKm} km</span>
							<strong>${nearbyDists.length} ${nearbyDists.length === 1 ? "distrito INEI" : "distritos INEI"} en tu entorno</strong>
						</div>
						<div class="dg-controls" style="margin:0">
							${[3, 5, 10]
								.map(
									(km) =>
										`<button type="button" class="dg-chip${km === radiusKm ? " active" : ""}" data-radius-km="${km}">${km} km</button>`,
								)
								.join("")}
						</div>
					</div>
					<div class="dg-inset-rows">
						${
							topNearby.length
								? topNearby
										.map(({ prop: p, distKm }) => {
											const act = selectedDist?.id === p.id ? " active" : "";
											const dLbl = distKm === 0 ? "Aquí" : `${fmt1(distKm)} km`;
											return `<button type="button" class="dg-inset-row${act}" data-nearby-dist="${p.id}">
												<span class="db-nearby-name"><i class="db-sem-dot ${tierClass(p.inc100k)}"></i>${p.name}</span>
												<span class="mono">${fmt1(p.inc100k)}/100k · ${p.casesLabel} · ${dLbl}</span>
											</button>`;
										})
										.join("")
								: `<div class="db-nearby-empty">Sin distritos con casos reportados en este radio (prueba ampliar a 10 km).</div>`
						}
					</div>
					<p class="db-nearby-note">
						Datos oficiales agregados por distrito INEI (no por calle). El anillo muestra los distritos que intersectan ${radiusKm} km desde tu punto.
					</p>
				</div>
			`;
			nearbyEl
				.querySelectorAll<HTMLButtonElement>("[data-radius-km]")
				.forEach((b) => {
					b.addEventListener("click", () => {
						const km = Number(b.dataset.radiusKm);
						if (km) onRadiusChange(km);
					});
				});
			nearbyEl
				.querySelectorAll<HTMLButtonElement>("[data-nearby-dist]")
				.forEach((b) => {
					b.addEventListener("click", () => {
						const hit = distsData.features.find(
							(f) => f.properties.id === b.dataset.nearbyDist,
						);
						if (hit) onFocusDistrict(hit.properties);
					});
				});
		}
	}

	if (legendEl) {
		if (level === "districts") {
			const bubbleLeg = h3Enabled
				? `
					<div class="db-bubble-leg">
						<div class="dg-legend-unit">Burbujas sectoriales H3 (~0,74 km²) · bandas 30 d (29 oct - 28 nov, excluye hospitales y celdas &lt;5)</div>
						<div class="db-bubble-swatches">
							<span><i class="db-b b1"></i>5-9</span>
							<span><i class="db-b b2"></i>10-19</span>
							<span><i class="db-b b3"></i>20-49</span>
							<span><i class="db-b b4"></i>50-99</span>
							<span><i class="db-b b5"></i>100+</span>
							<span class="db-b-note">Sin burbuja = &lt;5 o sin georref.</span>
						</div>
					</div>
				`
				: "";
			legendEl.innerHTML = `
				<div class="dg-legend-unit">Fondo distrital · incidencia acumulada 2026 / 100 mil hab. (573 distritos INEI)</div>
				<div class="dg-legend db-sem-legend">
					<i class="s1"></i><i class="s2"></i><i class="s3"></i><i class="s4"></i><i class="s5"></i>
					<span class="dg-legend-nd"><i class="rnd"></i>0</span>
				</div>
				<div class="dg-legend-ticks">
					<span>Baja (&lt;50)</span><span>Mod. (50)</span><span>Alta (200)</span><span>Alta+ (450)</span><span>Muy alta (900+)</span><span>s/d</span>
				</div>
				${bubbleLeg}
			`;
		} else {
			const cfg = DASH_LEGEND[metric];
			legendEl.innerHTML = `
				<div class="dg-legend-unit">${cfg.unit}</div>
				<div class="dg-legend db-sem-legend">
					<i class="s1"></i><i class="s2"></i><i class="s3"></i><i class="s4"></i><i class="s5"></i>
					<span class="dg-legend-nd"><i class="rnd"></i>s/d</span>
				</div>
				<div class="dg-legend-ticks">${cfg.ticks.map((t) => `<span>${t}</span>`).join("")}<span>0</span></div>
			`;
		}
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
