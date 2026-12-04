import { drawIcenChart } from "./calendar-icen";
import { drawDashboardHeroPanel, drawDemographicsChart } from "./dash-panels";
import { buildLedgerRows, renderLedgerTable, type SortCol } from "./dash-table";
import { createDashboardMap } from "./maplibre-controller";
import { drawTailChart } from "./models-asym";
import type { DashMapMetric, DengueSnapshot, MapLevel } from "./types";

export function mountDengueDashboard(data: DengueSnapshot) {
	let activeKey = "peru";
	let mapMetric: DashMapMetric = "inc100k";
	let macroFilter = "all";
	let searchQuery = "";
	let sortCol: SortCol = "total";
	let sortAsc = false;
	let icenStartYear = 1980;

	const lagSlider = document.getElementById(
		"db-lag-slider",
	) as HTMLInputElement | null;
	const lagReadout = document.getElementById("db-lag-readout");
	const searchInput = document.getElementById(
		"db-search",
	) as HTMLInputElement | null;

	const ledgerRows = buildLedgerRows(data);

	const selectKey = (key: string, preserveDistParam = false) => {
		if (!data.regions[key]) return;
		activeKey = key;
		if (!preserveDistParam) {
			const url = new URL(window.location.href);
			if (key === "peru") {
				url.searchParams.delete("zona");
				url.searchParams.delete("distrito");
			} else if (!url.searchParams.get("distrito")) {
				url.searchParams.set("zona", key);
			}
			window.history.replaceState(null, "", url.toString());
		}
		renderAll();
	};

	const mapCtrl = createDashboardMap(data, (k) => selectKey(k, true));

	const renderAll = () => {
		mapCtrl.render(mapMetric, macroFilter, activeKey);
		drawDashboardHeroPanel(data, activeKey, () => selectKey("peru"));
		if (lagSlider && lagReadout) {
			drawTailChart(data, activeKey, lagSlider, lagReadout);
		}
		renderLedgerTable(
			ledgerRows,
			searchQuery,
			macroFilter,
			sortCol,
			sortAsc,
			activeKey,
			selectKey,
		);
	};

	document
		.querySelectorAll<HTMLButtonElement>("[data-db-level]")
		.forEach((btn) => {
			btn.addEventListener("click", () => {
				const lvl = btn.dataset.dbLevel as MapLevel | undefined;
				if (lvl) void mapCtrl.setLevel(lvl);
			});
		});

	document
		.querySelectorAll<HTMLButtonElement>("[data-db-zoom]")
		.forEach((btn) => {
			btn.addEventListener("click", () => {
				const z = btn.dataset.dbZoom;
				if (!z) return;
				document.querySelectorAll("[data-db-zoom]").forEach((b) => {
					b.classList.toggle("active", b === btn);
				});
				if (z === "foco_trujillo") {
					void mapCtrl.selectDistrictBySlug("trujillo-la-libertad");
					return;
				}
				void mapCtrl.zoomPreset(z);
			});
		});

	document
		.getElementById("db-zoom-in")
		?.addEventListener("click", () => mapCtrl.zoomIn());
	document
		.getElementById("db-zoom-out")
		?.addEventListener("click", () => mapCtrl.zoomOut());
	document
		.getElementById("db-zoom-reset")
		?.addEventListener("click", () => mapCtrl.resetCamera());
	document
		.getElementById("db-geo-btn")
		?.addEventListener("click", () => void mapCtrl.locateUser());
	const h3Btn = document.getElementById("db-h3-toggle");
	h3Btn?.addEventListener("click", () => {
		void mapCtrl.toggleH3().then((on) => {
			h3Btn.classList.toggle("active", on);
		});
	});
	document
		.querySelectorAll<HTMLButtonElement>("[data-db-base]")
		.forEach((btn) => {
			btn.addEventListener("click", () => {
				const mode = btn.dataset.dbBase as "map" | "satellite" | undefined;
				if (!mode) return;
				document.querySelectorAll("[data-db-base]").forEach((b) => {
					b.classList.toggle("active", b === btn);
				});
				mapCtrl.setBasemap(mode);
			});
		});

	document
		.querySelectorAll<HTMLButtonElement>("[data-db-metric]")
		.forEach((btn) => {
			btn.addEventListener("click", () => {
				const m = btn.dataset.dbMetric as DashMapMetric | undefined;
				if (!m) return;
				mapMetric = m;
				document.querySelectorAll("[data-db-metric]").forEach((b) => {
					b.classList.toggle("active", b === btn);
				});
				mapCtrl.render(mapMetric, macroFilter, activeKey);
			});
		});

	document
		.querySelectorAll<HTMLButtonElement>("[data-db-macro]")
		.forEach((btn) => {
			btn.addEventListener("click", () => {
				const mac = btn.dataset.dbMacro;
				if (!mac) return;
				macroFilter = mac;
				document.querySelectorAll("[data-db-macro]").forEach((b) => {
					b.classList.toggle("active", b === btn);
				});
				mapCtrl.render(mapMetric, macroFilter, activeKey);
				renderLedgerTable(
					ledgerRows,
					searchQuery,
					macroFilter,
					sortCol,
					sortAsc,
					activeKey,
					selectKey,
				);
			});
		});

	searchInput?.addEventListener("input", () => {
		searchQuery = searchInput.value;
		renderLedgerTable(
			ledgerRows,
			searchQuery,
			macroFilter,
			sortCol,
			sortAsc,
			activeKey,
			selectKey,
		);
	});

	document
		.querySelectorAll<HTMLButtonElement>("[data-sort-col]")
		.forEach((btn) => {
			btn.addEventListener("click", () => {
				const col = btn.dataset.sortCol as SortCol | undefined;
				if (!col) return;
				if (sortCol === col) {
					sortAsc = !sortAsc;
				} else {
					sortCol = col;
					sortAsc = false;
				}
				document
					.querySelectorAll<HTMLButtonElement>("[data-sort-col]")
					.forEach((b) => {
						const active = b.dataset.sortCol === sortCol;
						b.classList.toggle("is-sorted", active);
						b.dataset.dir = active ? (sortAsc ? "asc" : "desc") : "";
					});
				renderLedgerTable(
					ledgerRows,
					searchQuery,
					macroFilter,
					sortCol,
					sortAsc,
					activeKey,
					selectKey,
				);
			});
		});

	lagSlider?.addEventListener("input", () => {
		if (lagSlider && lagReadout) {
			drawTailChart(data, activeKey, lagSlider, lagReadout);
		}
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

	drawDemographicsChart(data);
	drawIcenChart(data, icenStartYear);
	renderAll();

	const sp = new URLSearchParams(window.location.search);
	const initDist = sp.get("distrito");
	const initZona = sp.get("zona");
	if (initDist) {
		void mapCtrl.selectDistrictBySlug(initDist);
	} else if (initZona) {
		if (
			initZona === "lima_metro" ||
			data.mapDepts.some((m) => m.key === initZona)
		) {
			void mapCtrl.zoomPreset(initZona);
		} else if (data.regions[initZona]) {
			selectKey(initZona);
		}
	} else {
		void mapCtrl.restoreSavedLocation();
	}
}
