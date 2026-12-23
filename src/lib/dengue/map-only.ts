import { createDashboardMap } from "./maplibre-controller";
import type { DengueSnapshot } from "./types";
import { mountVaccinationFeature } from "./vaccination-ui";

export function mountDengueMapOnly(data: DengueSnapshot) {
	const mapCtrl = createDashboardMap(data, () => {});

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

	const h3Btn = document.getElementById("db-h3-toggle");
	h3Btn?.addEventListener("click", () => {
		void mapCtrl.toggleH3().then((on) => {
			h3Btn.classList.toggle("active", on);
		});
	});

	document
		.getElementById("db-geo-btn")
		?.addEventListener("click", () => void mapCtrl.locateUser());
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
		.getElementById("dm-close-drawer")
		?.addEventListener("click", () => mapCtrl.resetCamera());

	const sp = new URLSearchParams(window.location.search);
	const initDist = sp.get("distrito");
	const initZona = sp.get("zona");
	const initVista = sp.get("vista");
	const initVacuna = sp.get("vacuna") === "1";
	const vacunaPreview = sp.get("vacuna_preview") === "1";
	if (initVista === "satelite") {
		mapCtrl.setBasemap("satellite");
		document
			.querySelectorAll<HTMLButtonElement>("[data-db-base]")
			.forEach((b) => {
				b.classList.toggle("active", b.dataset.dbBase === "satellite");
			});
	}
	if (initVacuna) {
		void mountVaccinationFeature(mapCtrl, {
			openInitially: true,
			previewOverride: vacunaPreview,
		});
	} else {
		if (initDist) {
			void mapCtrl.selectDistrictBySlug(initDist);
		} else if (initZona) {
			void mapCtrl.zoomPreset(initZona);
		} else {
			void mapCtrl.restoreSavedLocation();
		}
		void mountVaccinationFeature(mapCtrl, {
			openInitially: false,
			previewOverride: vacunaPreview,
		});
	}
}
