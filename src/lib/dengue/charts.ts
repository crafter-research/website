import { drawCalendarChart, drawIcenChart } from "./calendar-icen";
import { drawPeruMap } from "./map";
import {
	drawAsymmetryChart,
	drawTailChart,
	drawThermalDiagram,
} from "./models-asym";
import type { DengueSnapshot, MapMetric } from "./types";

export type { DengueSnapshot };

export function mountDengueCharts(data: DengueSnapshot) {
	let currentRegion = "peru";
	let selectedMapDept = "lima";
	let mapMetric: MapMetric = "inc100k";
	let icenStartYear = 1980;

	const c1Controls = document.getElementById("c1-controls");
	const tempSlider = document.getElementById(
		"temp-slider",
	) as HTMLInputElement | null;
	const tempReadout = document.getElementById("temp-readout");
	const lagSlider = document.getElementById(
		"lag-slider",
	) as HTMLInputElement | null;
	const lagReadout = document.getElementById("lag-readout");

	if (!c1Controls || !tempSlider || !tempReadout || !lagSlider || !lagReadout) {
		return;
	}

	const quickRegions = [
		"peru",
		"lima_metro",
		"diris_norte",
		"la_libertad",
		"lambayeque",
		"piura",
		"san_martin",
		"loreto",
	];

	const c1Select = document.createElement("select");
	c1Select.className = "dg-chip";
	c1Select.setAttribute("aria-label", "Todas las jurisdicciones");
	for (const [key, region] of Object.entries(data.regions)) {
		const opt = document.createElement("option");
		opt.value = key;
		opt.textContent = region.label;
		c1Select.appendChild(opt);
	}

	const renderMap = () =>
		drawPeruMap(data, mapMetric, selectedMapDept, currentRegion, selectRegion);

	const selectRegion = (key: string, fromMap = false) => {
		if (!data.regions[key]) return;
		currentRegion = key;
		c1Select.value = key;
		c1Controls
			.querySelectorAll<HTMLButtonElement>("button.dg-chip")
			.forEach((btn) => {
				btn.classList.toggle("active", btn.dataset.key === key);
			});
		if (fromMap || data.mapDepts.some((m) => m.key === key)) {
			selectedMapDept = key;
		} else if (key.startsWith("diris_")) {
			selectedMapDept = "lima";
		}
		renderMap();
		drawCalendarChart(data, currentRegion);
		drawTailChart(data, currentRegion, lagSlider, lagReadout);
	};

	for (const key of quickRegions) {
		const region = data.regions[key];
		if (!region) continue;
		const btn = document.createElement("button");
		btn.type = "button";
		btn.className = `dg-chip${key === currentRegion ? " active" : ""}`;
		btn.textContent = region.label.replace(" (Nacional)", "");
		btn.dataset.key = key;
		btn.addEventListener("click", () => selectRegion(key));
		c1Controls.appendChild(btn);
	}
	c1Select.addEventListener("change", () => selectRegion(c1Select.value));
	c1Controls.appendChild(c1Select);

	document
		.querySelectorAll<HTMLButtonElement>("[data-map-metric]")
		.forEach((btn) => {
			btn.addEventListener("click", () => {
				const m = btn.dataset.mapMetric as MapMetric | undefined;
				if (!m) return;
				mapMetric = m;
				document.querySelectorAll("[data-map-metric]").forEach((b) => {
					b.classList.toggle("active", b === btn);
				});
				renderMap();
			});
		});

	document
		.querySelectorAll<HTMLButtonElement>("[data-icen-yr]")
		.forEach((b) => {
			b.addEventListener("click", () => {
				icenStartYear = Number(b.dataset.icenYr);
				document.querySelectorAll("[data-icen-yr]").forEach((btn) => {
					btn.classList.toggle("active", btn === b);
				});
				drawIcenChart(data, icenStartYear);
			});
		});

	document
		.querySelectorAll<HTMLButtonElement>("[data-temp-preset]")
		.forEach((btn) => {
			btn.addEventListener("click", () => {
				if (btn.dataset.tempPreset) {
					tempSlider.value = btn.dataset.tempPreset;
				}
				document.querySelectorAll("[data-temp-preset]").forEach((b) => {
					b.classList.toggle("active", b === btn);
				});
				drawThermalDiagram(tempSlider, tempReadout);
			});
		});
	tempSlider.addEventListener("input", () => {
		document.querySelectorAll("[data-temp-preset]").forEach((b) => {
			b.classList.remove("active");
		});
		drawThermalDiagram(tempSlider, tempReadout);
	});

	document
		.querySelectorAll<HTMLButtonElement>("[data-lag-preset]")
		.forEach((btn) => {
			btn.addEventListener("click", () => {
				if (btn.dataset.lagPreset) {
					lagSlider.value = btn.dataset.lagPreset;
				}
				document.querySelectorAll("[data-lag-preset]").forEach((b) => {
					b.classList.toggle("active", b === btn);
				});
				drawTailChart(data, currentRegion, lagSlider, lagReadout);
			});
		});
	lagSlider.addEventListener("input", () => {
		document.querySelectorAll("[data-lag-preset]").forEach((b) => {
			b.classList.remove("active");
		});
		drawTailChart(data, currentRegion, lagSlider, lagReadout);
	});

	drawCalendarChart(data, currentRegion);
	renderMap();
	drawIcenChart(data, icenStartYear);
	drawThermalDiagram(tempSlider, tempReadout);
	drawTailChart(data, currentRegion, lagSlider, lagReadout);
	drawAsymmetryChart(data);
}
