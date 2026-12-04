import {
	type DengueSnapshot,
	fmt,
	fmt1,
	fmt2,
	HATCH_DEFS,
	type MapDept,
	type MapMetric,
} from "./types";

const LEGEND_CUTS: Record<MapMetric, { unit: string; ticks: string[] }> = {
	inc100k: {
		unit: "casos / 100 mil hab.",
		ticks: ["<50", "50", "200", "600", "1.2k+"],
	},
	jump26vs24: {
		unit: "factor nov 2026 vs 2024",
		ticks: ["<2x", "2x", "10x", "40x", "120x+"],
	},
	pctProbTail: {
		unit: "% probables en SE 46-47",
		ticks: ["<25", "25", "45", "60", "75%+"],
	},
};

function classifyMetric(
	dept: MapDept,
	metric: MapMetric,
): "1" | "2" | "3" | "4" | "5" | "nd" {
	if (metric === "inc100k") return dept.qInc;
	if (metric === "jump26vs24") {
		if (dept.se40_46_26 === 0) return "nd";
		const j = dept.jump26vs24 ?? 0;
		if (j < 2) return "1";
		if (j < 10) return "2";
		if (j < 40) return "3";
		if (j < 120) return "4";
		return "5";
	}
	if (dept.total === 0 || dept.pctProbTail <= 0) return "nd";
	if (dept.pctProbTail < 25) return "1";
	if (dept.pctProbTail < 45) return "2";
	if (dept.pctProbTail < 60) return "3";
	if (dept.pctProbTail < 75) return "4";
	return "5";
}

export function drawPeruMap(
	data: DengueSnapshot,
	metric: MapMetric,
	selectedMapDept: string,
	currentRegion: string,
	onSelectDept: (key: string, fromMap: boolean) => void,
) {
	const svg = document.getElementById("svg-map");
	const tip = document.getElementById("tip-map");
	const legendEl = document.getElementById("map-legend");
	const insetEl = document.getElementById("map-inset");
	const detailEl = document.getElementById("map-detail");
	if (!svg || !tip || !legendEl || !insetEl || !detailEl) return;

	const ordered = [...data.mapDepts].sort((a, b) =>
		a.key === selectedMapDept ? 1 : b.key === selectedMapDept ? -1 : 0,
	);
	const paths = ordered
		.map((m) => {
			const q = classifyMetric(m, metric);
			const sel = m.key === selectedMapDept ? " is-selected" : "";
			const aria = `${m.label}: incidencia ${fmt1(m.inc100k)} por 100 mil, ${fmt(m.total)} casos, ${m.deaths} fallecidos`;
			return `<path d="${m.d}" class="dept${sel}" data-dept="${m.key}" data-q="${q}" tabindex="0" role="button" aria-label="${aria}"/>`;
		})
		.join("");

	svg.innerHTML = `${HATCH_DEFS}<rect x="0" y="0" width="340" height="480" class="band"/>${paths}<path id="map-hover-outline" class="dept-hover" d=""/>`;
	const hoverOutline = document.getElementById("map-hover-outline");

	const showTip = (m: MapDept, ev?: MouseEvent) => {
		const jTxt =
			m.jump26vs24 != null ? `${fmt1(m.jump26vs24)}x` : "sin ref. 2024";
		tip.innerHTML =
			`<strong>${m.label}</strong>` +
			`<div><span class="sw sig"></span>Incidencia: ${fmt1(m.inc100k)} / 100k</div>` +
			`<div><span class="sw ctx"></span>Casos: ${fmt(m.total)} · Fall.: ${m.deaths} (${fmt2(m.cfr)}%)</div>` +
			`<div><span class="sw prov"></span>Nov 26/24: ${jTxt} · Cola prob.: ${fmt1(m.pctProbTail)}%</div>`;
		tip.style.opacity = "1";
		const rect = svg.getBoundingClientRect();
		if (ev) {
			tip.style.left = `${Math.min(rect.width - 220, Math.max(8, ev.clientX - rect.left + 12))}px`;
			tip.style.top = `${Math.max(8, ev.clientY - rect.top - 12)}px`;
		} else {
			tip.style.left = "10px";
			tip.style.top = "10px";
		}
	};

	svg.querySelectorAll<SVGPathElement>("path.dept").forEach((pathEl) => {
		const dept = data.mapDepts.find((d) => d.key === pathEl.dataset.dept);
		if (!dept) return;
		const activate = () => onSelectDept(dept.key, true);
		pathEl.addEventListener("mouseenter", (e) => {
			hoverOutline?.setAttribute("d", dept.d);
			showTip(dept, e);
		});
		pathEl.addEventListener("mousemove", (e) => showTip(dept, e));
		pathEl.addEventListener("mouseleave", () => {
			hoverOutline?.setAttribute("d", "");
			tip.style.opacity = "0";
		});
		pathEl.addEventListener("focus", () => {
			hoverOutline?.setAttribute("d", dept.d);
			showTip(dept);
		});
		pathEl.addEventListener("blur", () => {
			hoverOutline?.setAttribute("d", "");
			tip.style.opacity = "0";
		});
		pathEl.addEventListener("click", (e) => {
			showTip(dept, e);
			activate();
		});
		pathEl.addEventListener("keydown", (e) => {
			if (e.key === "Enter" || e.key === " ") {
				e.preventDefault();
				activate();
			}
		});
	});

	const cfg = LEGEND_CUTS[metric];
	legendEl.innerHTML = `
		<div class="dg-legend-unit">${cfg.unit}</div>
		<div class="dg-legend">
			<i class="r1"></i><i class="r2"></i><i class="r3"></i><i class="r4"></i><i class="r5"></i>
			<span class="dg-legend-nd"><i class="rnd"></i>s/d</span>
		</div>
		<div class="dg-legend-ticks">${cfg.ticks.map((t) => `<span>${t}</span>`).join("")}<span>0</span></div>
	`;

	const active =
		data.mapDepts.find((d) => d.key === selectedMapDept) ?? data.mapDepts[0];
	if (active) {
		detailEl.innerHTML = `
			<div class="dg-map-sel-head">
				<span>Departamento seleccionado</span>
				<strong>${active.label}</strong>
			</div>
			<div class="dg-map-sel-grid">
				<div><span>Incidencia / 100k</span><b>${fmt1(active.inc100k)}</b></div>
				<div><span>Casos 2026</span><b>${fmt(active.total)}</b></div>
				<div><span>Fallecidos (CFR)</span><b class="${active.cfr >= 0.22 ? "is-anom" : ""}">${active.deaths} (${fmt2(active.cfr)}%)</b></div>
				<div><span>Salto SE 40-46</span><b>${active.jump26vs24 != null ? `${fmt1(active.jump26vs24)}x` : "-"}</b></div>
			</div>
		`;
	}

	insetEl.innerHTML = `
		<div class="dg-inset-title">Detalle Lima Metropolitana y Callao</div>
		<div class="dg-inset-rows">
			${data.limaDiris
				.map((row) => {
					const activeRow = currentRegion === row.key ? " active" : "";
					return `<button type="button" class="dg-inset-row${activeRow}" data-inset-key="${row.key}">
						<span>${row.label.replace("DIRIS ", "")}</span>
						<span class="mono">${fmt(row.total)} · ${fmt1(row.inc100k)}/100k</span>
					</button>`;
				})
				.join("")}
		</div>
	`;
	insetEl
		.querySelectorAll<HTMLButtonElement>("[data-inset-key]")
		.forEach((btn) => {
			btn.addEventListener("click", () => {
				const k = btn.dataset.insetKey;
				if (k) onSelectDept(k, false);
			});
		});
}
