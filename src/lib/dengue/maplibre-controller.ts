import {
	type ExpressionSpecification,
	type GeoJSONSource,
	Map as MapLibreMap,
	setWorkerUrl,
} from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { fetchCachedJson, geocodePeruAddress, pointInGeometry } from "./geo";
import {
	type DeptProps,
	type DistProps,
	distFillExpr,
	fillExprForMetric,
	type GeoCollection,
	getRamp,
	isLightTheme,
	LIMA_METRO_BOUNDS,
	PERU_BOUNDS,
	renderMapChrome,
} from "./maplibre-style";
import {
	type DashMapMetric,
	type DengueSnapshot,
	fmt,
	fmt1,
	fmt2,
	type MapLevel,
} from "./types";

type MapGeoData = Parameters<GeoJSONSource["setData"]>[0];

setWorkerUrl("/dengue/maplibre-gl-worker.mjs");

const DEPTS_URL = "/dengue/data/peru-depts-2026-12-03.geojson";
const DISTS_URL = "/dengue/data/peru-districts-2026-12-03.geojson";

export interface MapController {
	render: (
		metric: DashMapMetric,
		macroFilter: string,
		activeKey: string,
	) => void;
	setLevel: (level: MapLevel) => Promise<void>;
	zoomPreset: (preset: string) => Promise<void>;
	selectDistrictBySlug: (slug: string) => Promise<void>;
	locateUser: () => Promise<void>;
	zoomIn: () => void;
	zoomOut: () => void;
	resetCamera: () => void;
}

const slugify = (s: string) =>
	s
		.normalize("NFD")
		.replace(/\p{Diacritic}/gu, "")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "");

const updateUrlParams = (params: {
	zona?: string | null;
	distrito?: string | null;
}) => {
	const url = new URL(window.location.href);
	if (params.distrito) {
		url.searchParams.set("distrito", params.distrito);
		url.searchParams.delete("zona");
	} else if (params.zona && params.zona !== "peru") {
		url.searchParams.set("zona", params.zona);
		url.searchParams.delete("distrito");
	} else {
		url.searchParams.delete("distrito");
		url.searchParams.delete("zona");
	}
	window.history.replaceState(null, "", url.toString());
};

export function createDashboardMap(
	data: DengueSnapshot,
	onSelect: (key: string) => void,
): MapController {
	const container = document.getElementById("db-map-canvas");
	const plateEl = document.getElementById("db-map-plate");
	const tip = document.getElementById("db-tip-map");
	const zoomReadout = document.getElementById("db-zoom-readout");
	const geoStatus = document.getElementById("db-geo-status");
	const distSearch = document.getElementById(
		"db-dist-search",
	) as HTMLInputElement | null;
	const distResults = document.getElementById("db-dist-results");

	let level: MapLevel = "depts";
	let lastMetric: DashMapMetric = "inc100k";
	let lastMacro = "all";
	let lastActive = "peru";
	let focusScope = "peru";
	let selectedDist: DistProps | null = null;
	let pinLabel: string | null = null;
	let zeroCaseLocation: { deptLabel: string; deptKey: string } | null = null;
	let deptsData: GeoCollection<DeptProps> | null = null;
	let distsData: GeoCollection<DistProps> | null = null;
	let distsAttached = false;
	let mapReady = false;
	let currentLight = isLightTheme();

	const syncLevelButtons = () => {
		plateEl?.setAttribute("data-map-level", level);
		document
			.querySelectorAll<HTMLButtonElement>("[data-db-level]")
			.forEach((b) => {
				b.classList.toggle("active", b.dataset.dbLevel === level);
			});
	};

	const ensureDeptsLoaded = async () => {
		if (!deptsData) {
			deptsData = await fetchCachedJson<GeoCollection<DeptProps>>(DEPTS_URL);
		}
		return deptsData;
	};

	const ensureDistrictsLoaded = async () => {
		if (!distsData) {
			distsData = await fetchCachedJson<GeoCollection<DistProps>>(DISTS_URL);
		}
		if (map && mapReady && !distsAttached && distsData) {
			const src = map.getSource("dists") as GeoJSONSource | undefined;
			src?.setData(distsData as unknown as MapGeoData);
			distsAttached = true;
		}
		return distsData;
	};

	const map = container
		? new MapLibreMap({
				container,
				style: {
					version: 8,
					sources: {
						"esri-dark-base": {
							type: "raster",
							tiles: [
								"https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}",
							],
							tileSize: 256,
							attribution: "© Esri · HERE · Garmin · OSM · CDC Perú",
						},
						"esri-dark-ref": {
							type: "raster",
							tiles: [
								"https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}",
							],
							tileSize: 256,
						},
						"esri-light-base": {
							type: "raster",
							tiles: [
								"https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}",
							],
							tileSize: 256,
							attribution: "© Esri · HERE · Garmin · OSM · CDC Perú",
						},
						"esri-light-ref": {
							type: "raster",
							tiles: [
								"https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}",
							],
							tileSize: 256,
						},
					},
					layers: [
						{
							id: "base-dark",
							type: "raster",
							source: "esri-dark-base",
							layout: { visibility: currentLight ? "none" : "visible" },
						},
						{
							id: "base-light",
							type: "raster",
							source: "esri-light-base",
							layout: { visibility: currentLight ? "visible" : "none" },
						},
					],
				},
				center: [-75.0, -9.2],
				zoom: 4.4,
				minZoom: 4,
				maxZoom: 15,
				attributionControl: { compact: true },
			})
		: null;

	const updateLayerStyles = () => {
		if (!map || !mapReady) return;
		const light = isLightTheme();
		currentLight = light;
		const r = getRamp(light);
		const isDist = level === "districts";

		map.setLayoutProperty(
			"base-dark",
			"visibility",
			light ? "none" : "visible",
		);
		map.setLayoutProperty(
			"base-light",
			"visibility",
			light ? "visible" : "none",
		);
		if (map.getLayer("ref-dark")) {
			map.setLayoutProperty(
				"ref-dark",
				"visibility",
				light ? "none" : "visible",
			);
		}
		if (map.getLayer("ref-light")) {
			map.setLayoutProperty(
				"ref-light",
				"visibility",
				light ? "visible" : "none",
			);
		}

		if (map.getLayer("depts-fill")) {
			map.setLayoutProperty(
				"depts-fill",
				"visibility",
				isDist ? "none" : "visible",
			);
			map.setPaintProperty(
				"depts-fill",
				"fill-color",
				fillExprForMetric(lastMetric, light),
			);
			const opacityExpr: ExpressionSpecification =
				lastMacro === "all"
					? ["literal", 0.6]
					: ["case", ["==", ["get", "macro"], lastMacro], 0.68, 0.14];
			map.setPaintProperty("depts-fill", "fill-opacity", opacityExpr);
		}
		if (map.getLayer("depts-line")) {
			map.setLayoutProperty(
				"depts-line",
				"visibility",
				isDist ? "none" : "visible",
			);
			map.setPaintProperty("depts-line", "line-color", r.base);
			map.setPaintProperty("depts-line", "line-width", 0.85);
		}
		if (map.getLayer("depts-selected")) {
			map.setLayoutProperty(
				"depts-selected",
				"visibility",
				isDist ? "none" : "visible",
			);
			const selKey =
				lastActive.startsWith("diris_") || lastActive === "lima_metro"
					? "lima"
					: lastActive;
			map.setFilter("depts-selected", ["==", ["get", "key"], selKey]);
			map.setPaintProperty("depts-selected", "line-color", r.ink);
		}
		if (map.getLayer("user-pin")) {
			map.setPaintProperty("user-pin", "circle-color", r.anom);
			map.setPaintProperty("user-pin", "circle-stroke-color", r.base);
		}
		if (map.getLayer("dists-fill")) {
			map.setLayoutProperty(
				"dists-fill",
				"visibility",
				isDist ? "visible" : "none",
			);
			map.setPaintProperty("dists-fill", "fill-color", distFillExpr(light));
		}
		if (map.getLayer("dists-line")) {
			map.setLayoutProperty(
				"dists-line",
				"visibility",
				isDist ? "visible" : "none",
			);
			map.setPaintProperty("dists-line", "line-color", r.base);
		}
		if (map.getLayer("dists-selected")) {
			map.setLayoutProperty(
				"dists-selected",
				"visibility",
				isDist ? "visible" : "none",
			);
			map.setFilter("dists-selected", [
				"==",
				["get", "id"],
				selectedDist?.id ?? "",
			]);
			map.setPaintProperty("dists-selected", "line-color", r.ink);
		}
		if (map.getLayer("hover-line")) {
			map.setPaintProperty("hover-line", "line-color", r.ink);
		}
	};

	const refreshChrome = () =>
		renderMapChrome({
			data,
			level,
			metric: lastMetric,
			activeKey: lastActive,
			focusScope,
			selectedDist,
			pinLabel,
			zeroCaseLocation,
			distsData,
			onSelect,
			onFocusDistrict: focusDistrict,
		});

	const setUserPin = (lng: number | null, lat: number | null) => {
		if (!map || !mapReady) return;
		const src = map.getSource("user-pin-src") as GeoJSONSource | undefined;
		src?.setData(
			lng != null && lat != null
				? {
						type: "FeatureCollection",
						features: [
							{
								type: "Feature",
								properties: {},
								geometry: { type: "Point", coordinates: [lng, lat] },
							},
						],
					}
				: { type: "FeatureCollection", features: [] },
		);
	};

	const focusDistrict = (
		p: DistProps,
		customPinLabel: string | null = null,
	) => {
		selectedDist = p;
		zeroCaseLocation = null;
		pinLabel = customPinLabel;
		focusScope = p.dept;
		level = "districts";
		syncLevelButtons();
		if (!customPinLabel) setUserPin(null, null);
		if (map && p.bbox) {
			map.fitBounds(
				[
					[p.bbox[0], p.bbox[1]],
					[p.bbox[2], p.bbox[3]],
				],
				{ padding: 54, maxZoom: 13.2, duration: 550 },
			);
		}
		if (distResults) distResults.innerHTML = "";
		if (distSearch && !customPinLabel) {
			distSearch.value = `${p.name} (${p.prov})`;
		}
		updateUrlParams({ distrito: slugify(p.name) });
		onSelect(p.dept);
		updateLayerStyles();
		refreshChrome();
	};

	const locatePoint = async (lng: number, lat: number, label: string) => {
		await ensureDeptsLoaded();
		const ds = await ensureDistrictsLoaded();
		level = "districts";
		syncLevelButtons();
		setUserPin(lng, lat);
		const distHit = ds.features.find((f) => {
			const b = f.properties.bbox;
			return (
				lng >= b[0] &&
				lng <= b[2] &&
				lat >= b[1] &&
				lat <= b[3] &&
				pointInGeometry(lng, lat, f.geometry)
			);
		});
		if (distHit) {
			focusDistrict(distHit.properties, label);
			map?.flyTo({ center: [lng, lat], zoom: 12.6, duration: 600 });
			if (geoStatus) {
				geoStatus.textContent = `${label} -> ${distHit.properties.name} (${distHit.properties.deptLabel})`;
			}
			return;
		}
		const depHit = deptsData?.features.find((f) => {
			const b = f.properties.bbox;
			return (
				lng >= b[0] &&
				lng <= b[2] &&
				lat >= b[1] &&
				lat <= b[3] &&
				pointInGeometry(lng, lat, f.geometry)
			);
		});
		selectedDist = null;
		pinLabel = label;
		if (depHit) {
			zeroCaseLocation = {
				deptLabel: depHit.properties.label,
				deptKey: depHit.properties.key,
			};
			focusScope = depHit.properties.key;
			onSelect(depHit.properties.key);
			map?.flyTo({ center: [lng, lat], zoom: 11.5, duration: 600 });
			if (geoStatus) {
				geoStatus.textContent = `${label} -> ${depHit.properties.label} (distrito sin casos al corte)`;
			}
		} else if (geoStatus) {
			zeroCaseLocation = null;
			geoStatus.textContent =
				"La ubicación está fuera de los límites del Perú.";
		}
		updateLayerStyles();
		refreshChrome();
	};

	map?.on("load", async () => {
		await ensureDeptsLoaded();
		if (!deptsData) return;

		map.addSource("depts", {
			type: "geojson",
			data: deptsData as unknown as MapGeoData,
		});
		map.addSource("dists", {
			type: "geojson",
			data: (distsData ?? {
				type: "FeatureCollection",
				features: [],
			}) as unknown as MapGeoData,
		});
		if (distsData) distsAttached = true;
		map.addSource("hover-src", {
			type: "geojson",
			data: { type: "FeatureCollection", features: [] },
		});
		map.addSource("user-pin-src", {
			type: "geojson",
			data: { type: "FeatureCollection", features: [] },
		});

		const r = getRamp(currentLight);
		map.addLayer({
			id: "depts-fill",
			type: "fill",
			source: "depts",
			paint: {
				"fill-color": fillExprForMetric(lastMetric, currentLight),
				"fill-opacity": 0.6,
			},
		});
		map.addLayer({
			id: "dists-fill",
			type: "fill",
			source: "dists",
			layout: { visibility: "none" },
			paint: {
				"fill-color": distFillExpr(currentLight),
				"fill-opacity": 0.5,
			},
		});
		map.addLayer({
			id: "dists-line",
			type: "line",
			source: "dists",
			layout: { visibility: "none" },
			paint: { "line-color": r.base, "line-width": 0.85, "line-opacity": 0.85 },
		});
		map.addLayer({
			id: "depts-line",
			type: "line",
			source: "depts",
			paint: { "line-color": r.base, "line-width": 0.85 },
		});
		map.addLayer({
			id: "depts-selected",
			type: "line",
			source: "depts",
			filter: ["==", ["get", "key"], ""],
			paint: { "line-color": r.ink, "line-width": 2 },
		});
		map.addLayer({
			id: "dists-selected",
			type: "line",
			source: "dists",
			layout: { visibility: "none" },
			filter: ["==", ["get", "id"], ""],
			paint: { "line-color": r.ink, "line-width": 2.2 },
		});
		map.addLayer({
			id: "hover-line",
			type: "line",
			source: "hover-src",
			paint: { "line-color": r.ink, "line-width": 1.8 },
		});
		map.addLayer({
			id: "ref-dark",
			type: "raster",
			source: "esri-dark-ref",
			layout: { visibility: currentLight ? "none" : "visible" },
			paint: { "raster-opacity": 0.9 },
		});
		map.addLayer({
			id: "ref-light",
			type: "raster",
			source: "esri-light-ref",
			layout: { visibility: currentLight ? "visible" : "none" },
			paint: { "raster-opacity": 0.9 },
		});
		map.addLayer({
			id: "user-pin",
			type: "circle",
			source: "user-pin-src",
			paint: {
				"circle-radius": 6.5,
				"circle-color": r.anom,
				"circle-stroke-color": r.base,
				"circle-stroke-width": 2.2,
			},
		});

		mapReady = true;
		if (selectedDist?.bbox) {
			map.fitBounds(
				[
					[selectedDist.bbox[0], selectedDist.bbox[1]],
					[selectedDist.bbox[2], selectedDist.bbox[3]],
				],
				{ padding: 54, maxZoom: 13.2, duration: 0 },
			);
		} else if (focusScope === "lima_metro") {
			map.fitBounds(LIMA_METRO_BOUNDS, { padding: 20, duration: 0 });
		} else if (focusScope !== "peru") {
			const f = deptsData.features.find((x) => x.properties.key === focusScope);
			if (f) {
				map.fitBounds(
					[
						[f.properties.bbox[0], f.properties.bbox[1]],
						[f.properties.bbox[2], f.properties.bbox[3]],
					],
					{ padding: 22, duration: 0 },
				);
			}
		} else {
			map.fitBounds(PERU_BOUNDS, { padding: 14, duration: 0 });
		}
		if (zoomReadout) zoomReadout.textContent = `z${map.getZoom().toFixed(1)}`;
		updateLayerStyles();
		refreshChrome();

		map.on("zoom", () => {
			if (zoomReadout) zoomReadout.textContent = `z${map.getZoom().toFixed(1)}`;
			if (map.getZoom() >= 6.4 && level === "depts") {
				level = "districts";
				syncLevelButtons();
				void ensureDistrictsLoaded().then(() => {
					updateLayerStyles();
					refreshChrome();
				});
			}
		});

		const setHover = (feat: unknown | null) => {
			const src = map.getSource("hover-src") as GeoJSONSource | undefined;
			src?.setData(
				(feat
					? { type: "FeatureCollection", features: [feat] }
					: { type: "FeatureCollection", features: [] }) as MapGeoData,
			);
		};

		const placeTip = (pt: { x: number; y: number }) => {
			if (!tip || !container) return;
			tip.style.left = `${Math.min(container.clientWidth - 245, Math.max(8, pt.x + 12))}px`;
			tip.style.top = `${Math.max(8, pt.y - 12)}px`;
		};

		map.on("mousemove", "depts-fill", (e) => {
			const f = e.features?.[0];
			if (!f || !tip) return;
			map.getCanvas().style.cursor = "pointer";
			const p = f.properties as unknown as DeptProps;
			const srcFeat = deptsData?.features.find(
				(x) => x.properties.key === p.key,
			);
			setHover(srcFeat ?? null);
			const acc = p.accel4w >= 0 ? `${fmt2(p.accel4w)}x` : "-";
			tip.innerHTML =
				`<strong>${p.label} · ${p.macro}</strong>` +
				`<div><span class="sw sig"></span>Casos: ${fmt(p.total)} · Inc.: ${fmt1(p.inc100k)}/100k</div>` +
				`<div><span class="sw anom"></span>Acel. 4s: ${acc} · Proy. SE 47: ~${fmt(p.projSe47)}</div>` +
				`<div><span class="sw ctx"></span>Clic para seleccionar · Zoom para distritos</div>`;
			tip.style.opacity = "1";
			placeTip(e.point);
		});
		map.on("mouseleave", "depts-fill", () => {
			map.getCanvas().style.cursor = "";
			setHover(null);
			if (tip) tip.style.opacity = "0";
		});
		map.on("click", "depts-fill", (e) => {
			const f = e.features?.[0];
			if (!f) return;
			const p = f.properties as unknown as DeptProps;
			selectedDist = null;
			focusScope = p.key;
			onSelect(p.key);
		});

		map.on("mousemove", "dists-fill", (e) => {
			const f = e.features?.[0];
			if (!f || !tip) return;
			map.getCanvas().style.cursor = "pointer";
			const p = f.properties as unknown as DistProps;
			const srcFeat = distsData?.features.find((x) => x.properties.id === p.id);
			setHover(srcFeat ?? null);
			tip.innerHTML =
				`<strong>${p.name} · ${p.prov || p.deptLabel}</strong>` +
				`<div><span class="sw sig"></span>Inc.: ${fmt1(p.inc100k)}/100k · Actividad ${p.tier}</div>` +
				`<div><span class="sw ctx"></span>Casos: ${p.casesLabel} · Clic para guía familiar</div>`;
			tip.style.opacity = "1";
			placeTip(e.point);
		});
		map.on("mouseleave", "dists-fill", () => {
			map.getCanvas().style.cursor = "";
			setHover(null);
			if (tip) tip.style.opacity = "0";
		});
		map.on("click", "dists-fill", (e) => {
			const f = e.features?.[0];
			if (!f) return;
			const id = (f.properties as unknown as DistProps).id;
			const full = distsData?.features.find((x) => x.properties.id === id);
			if (full) focusDistrict(full.properties);
		});
	});

	new MutationObserver(() => updateLayerStyles()).observe(
		document.documentElement,
		{ attributes: true, attributeFilter: ["data-theme"] },
	);

	const runAddressLookup = async (query: string) => {
		if (!distResults) return;
		if (geoStatus) geoStatus.textContent = "Buscando dirección en Perú...";
		const cands = await geocodePeruAddress(query);
		if (!cands.length) {
			if (geoStatus) {
				geoStatus.textContent = "No se encontró esa dirección en Perú.";
			}
			return;
		}
		if (geoStatus) geoStatus.textContent = "";
		distResults.innerHTML = cands
			.map(
				(c, idx) =>
					`<button type="button" class="db-dist-opt" data-pick-addr="${idx}"><span><strong>${c.label}</strong> · ${c.sub}</span><span class="mono">Dirección</span></button>`,
			)
			.join("");
		distResults
			.querySelectorAll<HTMLButtonElement>("[data-pick-addr]")
			.forEach((b) => {
				b.addEventListener("click", () => {
					const hit = cands[Number(b.dataset.pickAddr)];
					if (hit) {
						if (distSearch) distSearch.value = hit.label;
						distResults.innerHTML = "";
						void locatePoint(hit.lng, hit.lat, `Dir.: ${hit.label}`);
					}
				});
			});
	};

	distSearch?.addEventListener("keydown", (e) => {
		if (e.key === "Enter") {
			e.preventDefault();
			const q = distSearch.value.trim();
			if (q.length >= 3) void runAddressLookup(q);
		}
	});

	distSearch?.addEventListener("input", async () => {
		const q = distSearch.value.trim().toLowerCase();
		if (!distResults) return;
		if (q.length < 2) {
			distResults.innerHTML = "";
			return;
		}
		const ds = await ensureDistrictsLoaded();
		const hits = ds.features
			.filter(
				(f) =>
					f.properties.name.toLowerCase().includes(q) ||
					f.properties.prov.toLowerCase().includes(q) ||
					f.properties.deptLabel.toLowerCase().includes(q),
			)
			.sort((a, b) => b.properties.cases - a.properties.cases)
			.slice(0, 5);
		const distHtml = hits
			.map((f) => {
				const d = f.properties;
				return `<button type="button" class="db-dist-opt" data-pick-dist="${d.id}"><span><strong>${d.name}</strong> · ${d.prov || d.deptLabel}</span><span class="mono">${d.casesLabel} · ${fmt1(d.inc100k)}/100k</span></button>`;
			})
			.join("");
		const addrBtn = `<button type="button" class="db-dist-opt db-addr-trigger" id="db-addr-search-btn"><span>Buscar dirección en mapa: <strong>"${distSearch.value.trim()}"</strong></span><span class="mono">Enter ↵</span></button>`;
		distResults.innerHTML = `${distHtml}${addrBtn}`;
		distResults
			.querySelectorAll<HTMLButtonElement>("[data-pick-dist]")
			.forEach((b) => {
				b.addEventListener("click", () => {
					const hit = ds.features.find(
						(x) => x.properties.id === b.dataset.pickDist,
					);
					if (hit) focusDistrict(hit.properties);
				});
			});
		document
			.getElementById("db-addr-search-btn")
			?.addEventListener("click", () => {
				void runAddressLookup(distSearch.value.trim());
			});
	});

	const locateUser = async () => {
		if (!("geolocation" in navigator)) {
			if (geoStatus) {
				geoStatus.textContent = "Tu navegador no soporta geolocalización.";
			}
			return;
		}
		if (geoStatus) {
			geoStatus.textContent =
				"Obteniendo ubicación (solo local en tu navegador)...";
		}
		await ensureDistrictsLoaded();
		navigator.geolocation.getCurrentPosition(
			(pos) => {
				void locatePoint(
					pos.coords.longitude,
					pos.coords.latitude,
					"Tu ubicación",
				);
			},
			() => {
				if (geoStatus) {
					geoStatus.textContent =
						"No se otorgó permiso de ubicación; puedes buscar por dirección o distrito.";
				}
			},
			{ enableHighAccuracy: false, timeout: 10000, maximumAge: 120000 },
		);
	};

	return {
		render: (metric, macroFilter, activeKey) => {
			lastMetric = metric;
			lastMacro = macroFilter;
			lastActive = activeKey;
			updateLayerStyles();
			refreshChrome();
		},
		setLevel: async (next) => {
			await ensureDeptsLoaded();
			if (next === "districts") await ensureDistrictsLoaded();
			level = next;
			syncLevelButtons();
			updateLayerStyles();
			refreshChrome();
		},
		zoomPreset: async (preset) => {
			await ensureDeptsLoaded();
			selectedDist = null;
			zeroCaseLocation = null;
			pinLabel = null;
			setUserPin(null, null);
			if (preset === "peru") {
				focusScope = "peru";
				level = "depts";
				syncLevelButtons();
				map?.fitBounds(PERU_BOUNDS, { padding: 14, duration: 550 });
				onSelect("peru");
				updateLayerStyles();
				refreshChrome();
				return;
			}
			await ensureDistrictsLoaded();
			level = "districts";
			syncLevelButtons();
			if (preset === "lima_metro") {
				focusScope = "lima_metro";
				map?.fitBounds(LIMA_METRO_BOUNDS, { padding: 20, duration: 600 });
				onSelect("lima_metro");
				updateLayerStyles();
				refreshChrome();
				return;
			}
			const feat = deptsData?.features.find((f) => f.properties.key === preset);
			if (feat) {
				focusScope = preset;
				const b = feat.properties.bbox;
				map?.fitBounds(
					[
						[b[0], b[1]],
						[b[2], b[3]],
					],
					{ padding: 22, duration: 600 },
				);
				onSelect(preset);
				updateLayerStyles();
				refreshChrome();
			}
		},
		selectDistrictBySlug: async (slug) => {
			await ensureDeptsLoaded();
			const ds = await ensureDistrictsLoaded();
			const target = slugify(slug);
			const hit = ds.features.find(
				(f) => slugify(f.properties.name) === target,
			);
			if (hit) focusDistrict(hit.properties);
		},
		locateUser,
		zoomIn: () => map?.zoomIn({ duration: 220 }),
		zoomOut: () => map?.zoomOut({ duration: 220 }),
		resetCamera: () => {
			selectedDist = null;
			zeroCaseLocation = null;
			pinLabel = null;
			setUserPin(null, null);
			focusScope = "peru";
			level = "depts";
			syncLevelButtons();
			map?.fitBounds(PERU_BOUNDS, { padding: 14, duration: 450 });
			updateLayerStyles();
			refreshChrome();
		},
	};
}
