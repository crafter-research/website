import {
	type ExpressionSpecification,
	type GeoJSONSource,
	Map as MapLibreMap,
	setWorkerUrl,
} from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import {
	circlePolygonGeoJson,
	fetchCachedJson,
	geocodePeruAddress,
	loadSavedLocation,
	minDistToGeometryKm,
	pointInGeometry,
	saveLastLocation,
} from "./geo";
import {
	type DeptProps,
	type DistProps,
	distFillExpr,
	districtTierLabel,
	fillExprForMetric,
	type GeoCollection,
	getRamp,
	type H3Props,
	h3BubbleColorExpr,
	h3BubbleRadiusExpr,
	h3CountBand,
	isLightTheme,
	LIMA_METRO_BOUNDS,
	type NearbyDistrict,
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
const H3_URL = "/dengue/data/h3-zones-2026-12-03.geojson";

export interface MapController {
	render: (
		metric: DashMapMetric,
		macroFilter: string,
		activeKey: string,
	) => void;
	setLevel: (level: MapLevel) => Promise<void>;
	setBasemap: (mode: "map" | "satellite") => void;
	toggleH3: () => Promise<boolean>;
	zoomPreset: (preset: string) => Promise<void>;
	selectDistrictBySlug: (slug: string) => Promise<void>;
	restoreSavedLocation: () => Promise<boolean>;
	locateUser: () => Promise<void>;
	setVaccinationOverlay: (geojson: unknown, visible: boolean) => void;
	focusVaccinationPoint: (lng: number, lat: number) => void;
	fitVaccinationPoints: (points: Array<[number, number]>) => void;
	onVaccinationPinClick: (cb: (siteId: string) => void) => void;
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

const distSlug = (p: DistProps) => `${slugify(p.name)}-${slugify(p.dept)}`;

const findDistrictBySlug = (
	ds: GeoCollection<DistProps>,
	slug: string,
): DistProps | null => {
	const target = slugify(slug);
	const exact = ds.features.find((f) => distSlug(f.properties) === target);
	if (exact) return exact.properties;
	const byName = ds.features
		.filter((f) => slugify(f.properties.name) === target)
		.sort((a, b) => b.properties.cases - a.properties.cases);
	return byName[0]?.properties ?? null;
};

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
	let radiusCenter: [number, number] | null = null;
	let radiusKm = 5;
	let nearbyDists: NearbyDistrict[] = [];
	let deptsData: GeoCollection<DeptProps> | null = null;
	let distsData: GeoCollection<DistProps> | null = null;
	let h3Data: GeoCollection<H3Props> | null = null;
	let distsAttached = false;
	let h3Attached = false;
	let h3Enabled = true;
	let basemapMode: "map" | "satellite" = "map";
	let mapReady = false;
	let currentLight = isLightTheme();
	let vaxVisible = false;
	let vaxData: MapGeoData = { type: "FeatureCollection", features: [] };
	let vaxPinClickCb: ((siteId: string) => void) | null = null;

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

	const toH3Points = (fc: GeoCollection<H3Props>): MapGeoData =>
		({
			type: "FeatureCollection",
			features: fc.features.map((f) => ({
				type: "Feature",
				id: f.id,
				properties: f.properties,
				geometry: { type: "Point", coordinates: f.properties.center },
			})),
		}) as unknown as MapGeoData;

	const ringArea = (ring: number[][]) => {
		let sum = 0;
		for (let i = 0; i < ring.length - 1; i++) {
			sum += (ring[i + 1][0] - ring[i][0]) * (ring[i + 1][1] + ring[i][1]);
		}
		return sum;
	};

	const buildFocusMask = (
		feat: GeoCollection<DistProps>["features"][number] | null,
	): MapGeoData => {
		if (!feat) return { type: "FeatureCollection", features: [] };
		const outer: number[][] = [
			[-85, -22],
			[-65, -22],
			[-65, 4],
			[-85, 4],
			[-85, -22],
		];
		const outerSign = Math.sign(ringArea(outer)) || 1;
		const holes: number[][][] = [];
		const polys =
			feat.geometry.type === "Polygon"
				? [feat.geometry.coordinates]
				: feat.geometry.coordinates;
		for (const poly of polys) {
			if (!poly.length) continue;
			const r = poly[0];
			const oriented =
				Math.sign(ringArea(r)) === outerSign ? [...r].reverse() : r;
			holes.push(oriented);
		}
		return {
			type: "FeatureCollection",
			features: [
				{
					type: "Feature",
					properties: {},
					geometry: { type: "Polygon", coordinates: [outer, ...holes] },
				},
			],
		} as unknown as MapGeoData;
	};

	const ensureH3Loaded = async () => {
		if (!h3Data) {
			h3Data = await fetchCachedJson<GeoCollection<H3Props>>(H3_URL);
		}
		if (map && mapReady && !h3Attached && h3Data) {
			const src = map.getSource("h3-src") as GeoJSONSource | undefined;
			src?.setData(toH3Points(h3Data));
			h3Attached = true;
		}
		return h3Data;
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
						"esri-sat-base": {
							type: "raster",
							tiles: [
								"https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
							],
							tileSize: 256,
							attribution: "© Esri · Maxar · Earthstar · CDC Perú",
						},
						"esri-sat-ref": {
							type: "raster",
							tiles: [
								"https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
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
						{
							id: "base-sat",
							type: "raster",
							source: "esri-sat-base",
							layout: { visibility: "none" },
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

		const isSat = basemapMode === "satellite";
		map.setLayoutProperty(
			"base-dark",
			"visibility",
			!isSat && !light ? "visible" : "none",
		);
		map.setLayoutProperty(
			"base-light",
			"visibility",
			!isSat && light ? "visible" : "none",
		);
		if (map.getLayer("base-sat")) {
			map.setLayoutProperty(
				"base-sat",
				"visibility",
				isSat ? "visible" : "none",
			);
		}
		if (map.getLayer("ref-dark")) {
			map.setLayoutProperty(
				"ref-dark",
				"visibility",
				!isSat && !light ? "visible" : "none",
			);
		}
		if (map.getLayer("ref-light")) {
			map.setLayoutProperty(
				"ref-light",
				"visibility",
				!isSat && light ? "visible" : "none",
			);
		}
		if (map.getLayer("ref-sat")) {
			map.setLayoutProperty(
				"ref-sat",
				"visibility",
				isSat ? "visible" : "none",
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
		if (map.getLayer("radius-line")) {
			map.setPaintProperty("radius-line", "line-color", r.ink);
		}
		if (map.getLayer("dists-selected-casing")) {
			map.setLayoutProperty(
				"dists-selected-casing",
				"visibility",
				isDist ? "visible" : "none",
			);
			map.setFilter("dists-selected-casing", [
				"==",
				["get", "id"],
				selectedDist?.id ?? "",
			]);
			map.setPaintProperty("dists-selected-casing", "line-color", r.base);
		}
		if (map.getLayer("dists-fill")) {
			map.setLayoutProperty(
				"dists-fill",
				"visibility",
				isDist ? "visible" : "none",
			);
			map.setPaintProperty("dists-fill", "fill-color", distFillExpr(light));
			map.setPaintProperty(
				"dists-fill",
				"fill-opacity",
				isSat
					? h3Enabled
						? ["interpolate", ["linear"], ["zoom"], 8.6, 0.36, 10.6, 0.16]
						: 0.38
					: h3Enabled
						? ["interpolate", ["linear"], ["zoom"], 8.6, 0.54, 10.6, 0.24]
						: 0.56,
			);
		}
		if (map.getLayer("focus-mask")) {
			const showMask = isDist && selectedDist !== null;
			map.setLayoutProperty(
				"focus-mask",
				"visibility",
				showMask ? "visible" : "none",
			);
			map.setPaintProperty("focus-mask", "fill-color", r.base);
		}
		if (map.getLayer("h3-halo")) {
			const showH3 = isDist && h3Enabled;
			map.setLayoutProperty(
				"h3-halo",
				"visibility",
				showH3 ? "visible" : "none",
			);
			map.setPaintProperty("h3-halo", "circle-color", r.anom);
		}
		if (map.getLayer("h3-bubbles")) {
			const showH3 = isDist && h3Enabled;
			map.setLayoutProperty(
				"h3-bubbles",
				"visibility",
				showH3 ? "visible" : "none",
			);
			map.setPaintProperty(
				"h3-bubbles",
				"circle-color",
				h3BubbleColorExpr(light),
			);
			map.setPaintProperty("h3-bubbles", "circle-stroke-color", r.base);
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
		const vaxVis = vaxVisible ? "visible" : "none";
		for (const lid of ["vax-halo", "vax-pins", "vax-pins-selected"]) {
			if (map.getLayer(lid)) {
				map.setLayoutProperty(lid, "visibility", vaxVis);
			}
		}
		if (map.getLayer("vax-pins")) {
			map.setPaintProperty("vax-pins", "circle-stroke-color", r.base);
		}
		if (map.getLayer("vax-pins-selected")) {
			map.setPaintProperty("vax-pins-selected", "circle-stroke-color", r.base);
		}
	};

	const updateFocusMask = () => {
		if (!map || !mapReady) return;
		const src = map.getSource("focus-mask-src") as GeoJSONSource | undefined;
		if (!src) return;
		const feat = selectedDist
			? (distsData?.features.find(
					(f) => f.properties.id === selectedDist?.id,
				) ?? null)
			: null;
		src.setData(buildFocusMask(feat));
	};

	const updateRadiusOverlay = (fitCamera = false) => {
		if (!radiusCenter || !distsData) {
			nearbyDists = [];
			if (map && mapReady) {
				const rSrc = map.getSource("radius-src") as GeoJSONSource | undefined;
				rSrc?.setData({ type: "FeatureCollection", features: [] });
			}
			return;
		}
		const [lng, lat] = radiusCenter;
		const { geojson, bbox } = circlePolygonGeoJson(lng, lat, radiusKm);
		if (map && mapReady) {
			const rSrc = map.getSource("radius-src") as GeoJSONSource | undefined;
			rSrc?.setData(
				pinLabel
					? (geojson as unknown as MapGeoData)
					: { type: "FeatureCollection", features: [] },
			);
			if (fitCamera) {
				map.fitBounds(bbox, { padding: 42, maxZoom: 13.4, duration: 580 });
			}
		}
		nearbyDists = distsData.features
			.map((f) => ({
				prop: f.properties,
				distKm: minDistToGeometryKm(
					lng,
					lat,
					f.geometry,
					f.properties.bbox,
					radiusKm,
				),
			}))
			.filter((x) => x.distKm <= radiusKm)
			.sort((a, b) => b.prop.inc100k - a.prop.inc100k || a.distKm - b.distKm);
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
			nearbyDists,
			radiusKm,
			hasRadius: radiusCenter !== null,
			h3Enabled,
			onRadiusChange: (km) => {
				radiusKm = km;
				updateRadiusOverlay(true);
				if (radiusCenter && pinLabel) {
					saveLastLocation({
						type: "pin",
						lng: radiusCenter[0],
						lat: radiusCenter[1],
						label: pinLabel,
						radiusKm,
					});
				} else if (selectedDist) {
					saveLastLocation({
						type: "district",
						slug: distSlug(selectedDist),
						radiusKm,
					});
				}
				refreshChrome();
			},
			onSelect,
			onFocusDistrict: (p) => focusDistrict(p),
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
		customPinCoords: [number, number] | null = null,
	) => {
		selectedDist = p;
		zeroCaseLocation = null;
		pinLabel = customPinLabel;
		focusScope = p.dept;
		level = "districts";
		syncLevelButtons();
		if (customPinCoords) {
			radiusCenter = customPinCoords;
			setUserPin(customPinCoords[0], customPinCoords[1]);
			saveLastLocation({
				type: "pin",
				lng: customPinCoords[0],
				lat: customPinCoords[1],
				label: customPinLabel ?? p.name,
				radiusKm,
			});
		} else {
			radiusCenter = p.center;
			setUserPin(null, null);
			saveLastLocation({
				type: "district",
				slug: distSlug(p),
				radiusKm,
			});
		}
		updateFocusMask();
		updateRadiusOverlay(true);
		if (h3Enabled && !h3Attached) {
			void ensureH3Loaded().then(() => updateLayerStyles());
		}
		if (distResults) distResults.innerHTML = "";
		if (distSearch && !customPinLabel) {
			distSearch.value = `${p.name} (${p.prov})`;
		}
		updateUrlParams({ distrito: distSlug(p) });
		onSelect(p.dept);
		updateLayerStyles();
		refreshChrome();
	};

	const locatePoint = async (lng: number, lat: number, label: string) => {
		await ensureDeptsLoaded();
		const ds = await ensureDistrictsLoaded();
		level = "districts";
		syncLevelButtons();
		radiusCenter = [lng, lat];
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
			focusDistrict(distHit.properties, label, [lng, lat]);
			if (geoStatus) {
				geoStatus.textContent = `${label} -> ${distHit.properties.name} (${distHit.properties.deptLabel}) · radio ${radiusKm} km`;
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
			saveLastLocation({ type: "pin", lng, lat, label, radiusKm });
			updateRadiusOverlay(true);
			onSelect(depHit.properties.key);
			if (geoStatus) {
				geoStatus.textContent = `${label} -> ${depHit.properties.label} (distrito sin reporte · radio ${radiusKm} km)`;
			}
		} else if (geoStatus) {
			zeroCaseLocation = null;
			radiusCenter = null;
			updateRadiusOverlay(false);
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
		map.addSource("h3-src", {
			type: "geojson",
			data: h3Data
				? toH3Points(h3Data)
				: { type: "FeatureCollection", features: [] },
		});
		if (h3Data) h3Attached = true;
		map.addSource("focus-mask-src", {
			type: "geojson",
			data: { type: "FeatureCollection", features: [] },
		});
		map.addSource("hover-src", {
			type: "geojson",
			data: { type: "FeatureCollection", features: [] },
		});
		map.addSource("user-pin-src", {
			type: "geojson",
			data: { type: "FeatureCollection", features: [] },
		});
		map.addSource("radius-src", {
			type: "geojson",
			data: { type: "FeatureCollection", features: [] },
		});
		map.addSource("vax-src", {
			type: "geojson",
			data: vaxData,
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
			paint: {
				"line-color": r.hair,
				"line-width": ["interpolate", ["linear"], ["zoom"], 6, 0.4, 11, 0.85],
				"line-opacity": 0.9,
			},
		});
		map.addLayer({
			id: "focus-mask",
			type: "fill",
			source: "focus-mask-src",
			layout: { visibility: "none" },
			paint: { "fill-color": r.base, "fill-opacity": 0.44 },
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
			id: "dists-selected-casing",
			type: "line",
			source: "dists",
			layout: { visibility: "none" },
			filter: ["==", ["get", "id"], ""],
			paint: {
				"line-color": r.base,
				"line-width": 4.4,
				"line-opacity": 0.65,
			},
		});
		map.addLayer({
			id: "dists-selected",
			type: "line",
			source: "dists",
			layout: { visibility: "none" },
			filter: ["==", ["get", "id"], ""],
			paint: { "line-color": r.ink, "line-width": 1.65 },
		});
		map.addLayer({
			id: "hover-line",
			type: "line",
			source: "hover-src",
			paint: { "line-color": r.ink, "line-width": 1.6 },
		});
		map.addLayer({
			id: "h3-halo",
			type: "circle",
			source: "h3-src",
			layout: { visibility: "none" },
			filter: [">=", ["get", "count"], 50],
			paint: {
				"circle-color": r.anom,
				"circle-radius": [
					"interpolate",
					["linear"],
					["zoom"],
					9,
					12,
					12,
					26,
					14,
					36,
				],
				"circle-blur": 0.85,
				"circle-opacity": [
					"interpolate",
					["linear"],
					["zoom"],
					8.6,
					0,
					10.2,
					0.32,
				],
			},
		});
		map.addLayer({
			id: "h3-bubbles",
			type: "circle",
			source: "h3-src",
			layout: { visibility: "none" },
			paint: {
				"circle-color": h3BubbleColorExpr(currentLight),
				"circle-radius": h3BubbleRadiusExpr(),
				"circle-stroke-color": r.base,
				"circle-stroke-width": 1.2,
				"circle-opacity": [
					"interpolate",
					["linear"],
					["zoom"],
					8.6,
					0,
					10.2,
					0.86,
				],
				"circle-stroke-opacity": [
					"interpolate",
					["linear"],
					["zoom"],
					8.6,
					0,
					10.2,
					0.9,
				],
			},
		});
		map.addLayer({
			id: "ref-dark",
			type: "raster",
			source: "esri-dark-ref",
			layout: { visibility: currentLight ? "none" : "visible" },
			paint: { "raster-opacity": 0.84 },
		});
		map.addLayer({
			id: "ref-light",
			type: "raster",
			source: "esri-light-ref",
			layout: { visibility: currentLight ? "visible" : "none" },
			paint: { "raster-opacity": 0.84 },
		});
		map.addLayer({
			id: "ref-sat",
			type: "raster",
			source: "esri-sat-ref",
			layout: { visibility: "none" },
			paint: { "raster-opacity": 0.92 },
		});
		map.addLayer({
			id: "radius-line",
			type: "line",
			source: "radius-src",
			paint: {
				"line-color": r.ink,
				"line-width": 1.15,
				"line-dasharray": [2, 2.5],
				"line-opacity": 0.58,
			},
		});
		map.addLayer({
			id: "user-pin",
			type: "circle",
			source: "user-pin-src",
			paint: {
				"circle-radius": 5.5,
				"circle-color": r.anom,
				"circle-stroke-color": r.base,
				"circle-stroke-width": 2,
			},
		});
		map.addLayer({
			id: "vax-halo",
			type: "circle",
			source: "vax-src",
			layout: { visibility: vaxVisible ? "visible" : "none" },
			filter: ["==", ["get", "inSelectedDistrict"], 1],
			paint: {
				"circle-radius": [
					"interpolate",
					["linear"],
					["zoom"],
					9,
					8,
					12,
					14,
					15,
					20,
				],
				"circle-color": [
					"case",
					["==", ["get", "verifyEntrance"], 1],
					"#d97706",
					"#0d9488",
				],
				"circle-blur": 0.7,
				"circle-opacity": 0.34,
			},
		});
		map.addLayer({
			id: "vax-pins",
			type: "circle",
			source: "vax-src",
			layout: { visibility: vaxVisible ? "visible" : "none" },
			paint: {
				"circle-radius": [
					"interpolate",
					["linear"],
					["zoom"],
					9,
					["case", ["==", ["get", "inSelectedDistrict"], 1], 5.6, 3.4],
					12,
					["case", ["==", ["get", "inSelectedDistrict"], 1], 7.8, 4.6],
					15,
					["case", ["==", ["get", "inSelectedDistrict"], 1], 10, 6],
				],
				"circle-color": [
					"case",
					["==", ["get", "verifyEntrance"], 1],
					"#f59e0b",
					"#14b8a6",
				],
				"circle-opacity": [
					"case",
					["==", ["get", "inSelectedDistrict"], 1],
					0.98,
					0.34,
				],
				"circle-stroke-color": r.base,
				"circle-stroke-width": [
					"case",
					["==", ["get", "inSelectedDistrict"], 1],
					2.2,
					1.1,
				],
			},
		});
		map.addLayer({
			id: "vax-pins-selected",
			type: "circle",
			source: "vax-src",
			layout: { visibility: vaxVisible ? "visible" : "none" },
			filter: ["==", ["get", "isSelected"], 1],
			paint: {
				"circle-radius": [
					"interpolate",
					["linear"],
					["zoom"],
					9,
					7,
					12,
					9.5,
					15,
					12,
				],
				"circle-color": [
					"case",
					["==", ["get", "verifyEntrance"], 1],
					"#f59e0b",
					"#14b8a6",
				],
				"circle-stroke-color": r.base,
				"circle-stroke-width": 2.6,
			},
		});

		mapReady = true;
		updateFocusMask();
		if (radiusCenter) {
			if (pinLabel) setUserPin(radiusCenter[0], radiusCenter[1]);
			updateRadiusOverlay(false);
			const { bbox } = circlePolygonGeoJson(
				radiusCenter[0],
				radiusCenter[1],
				radiusKm,
			);
			map.fitBounds(bbox, { padding: 42, maxZoom: 13.4, duration: 0 });
		} else if (selectedDist?.bbox) {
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
		if (h3Enabled && (level === "districts" || map.getZoom() >= 9.0)) {
			void ensureH3Loaded().then(() => updateLayerStyles());
		}
		updateLayerStyles();
		refreshChrome();

		map.on("zoom", () => {
			const z = map.getZoom();
			if (zoomReadout) zoomReadout.textContent = `z${z.toFixed(1)}`;
			if (z >= 6.4 && level === "depts") {
				level = "districts";
				syncLevelButtons();
				void ensureDistrictsLoaded().then(() => {
					updateLayerStyles();
					refreshChrome();
				});
			}
			if (z >= 8.8 && h3Enabled && !h3Attached) {
				void ensureH3Loaded().then(() => updateLayerStyles());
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
			if (tip) {
				const acc = p.accel4w >= 0 ? `${fmt2(p.accel4w)}x` : "-";
				tip.innerHTML =
					`<strong>${p.label} · ${p.macro}</strong>` +
					`<div><span class="sw sig"></span>Casos: ${fmt(p.total)} · Inc.: ${fmt1(p.inc100k)}/100k</div>` +
					`<div><span class="sw anom"></span>Acel. 4s: ${acc} · Fall.: ${p.deaths} (${fmt2(p.cfr)}%)</div>`;
				tip.style.opacity = "1";
				placeTip(e.point);
			}
			onSelect(p.key);
		});

		const showH3Tip = (p: H3Props, pt: { x: number; y: number }) => {
			if (!tip) return;
			const band = h3CountBand(p.count);
			tip.innerHTML =
				`<strong>Sector H3 (~0,74 km²) · ${p.dept}</strong>` +
				`<div><span class="sw anom"></span>${band} casos georref. (29 oct - 28 nov)</div>` +
				`<div><span class="sw prov"></span>Cobertura georref. ${p.dept}: ${fmt1(p.pctGeo)}%</div>` +
				`<div><span class="sw ctx"></span>Excluye hospitales (IPRESS) · Celdas &lt;5 ocultas</div>`;
			tip.style.opacity = "1";
			placeTip(pt);
		};
		map.on("mousemove", "h3-bubbles", (e) => {
			if (map.getZoom() < 9.0) return;
			if (
				vaxVisible &&
				map.queryRenderedFeatures(e.point, { layers: ["vax-pins"] }).length > 0
			) {
				return;
			}
			const f = e.features?.[0];
			if (!f) return;
			map.getCanvas().style.cursor = "pointer";
			const p = f.properties as unknown as H3Props;
			showH3Tip(p, e.point);
		});
		map.on("mouseleave", "h3-bubbles", () => {
			map.getCanvas().style.cursor = "";
			if (tip) tip.style.opacity = "0";
		});
		map.on("click", "h3-bubbles", (e) => {
			if (map.getZoom() < 9.0) return;
			if (
				vaxVisible &&
				map.queryRenderedFeatures(e.point, { layers: ["vax-pins"] }).length > 0
			) {
				return;
			}
			const f = e.features?.[0];
			if (!f) return;
			const p = f.properties as unknown as H3Props;
			showH3Tip(p, e.point);
		});

		map.on("mousemove", "vax-pins", (e) => {
			if (!vaxVisible) return;
			const f = e.features?.[0];
			if (!f || !tip) return;
			map.getCanvas().style.cursor = "pointer";
			const p = f.properties as Record<string, string | number>;
			const warnLine =
				Number(p.verifyEntrance) === 1
					? `<div><span class="sw anom"></span>Confirmar ingreso antes de trazar ruta</div>`
					: "";
			tip.innerHTML =
				`<strong>${String(p.name ?? "")}</strong>` +
				`<div><span class="sw sig"></span>${String(p.district ?? "")} · DIRIS ${String(p.diris ?? "")}</div>` +
				`<div><span class="sw ctx"></span>${String(p.address ?? "")} · ${String(p.hours ?? "")}</div>` +
				warnLine;
			tip.style.opacity = "1";
			placeTip(e.point);
		});
		map.on("mouseleave", "vax-pins", () => {
			map.getCanvas().style.cursor = "";
			if (tip) tip.style.opacity = "0";
		});
		map.on("click", "vax-pins", (e) => {
			if (!vaxVisible) return;
			const f = e.features?.[0];
			if (!f) return;
			const id = String((f.properties as Record<string, unknown>).id ?? "");
			if (id && vaxPinClickCb) vaxPinClickCb(id);
		});

		map.on("mousemove", "dists-fill", (e) => {
			if (
				vaxVisible &&
				map.queryRenderedFeatures(e.point, { layers: ["vax-pins"] }).length > 0
			) {
				return;
			}
			if (
				h3Enabled &&
				map.getZoom() >= 9.0 &&
				map.queryRenderedFeatures(e.point, { layers: ["h3-bubbles"] }).length >
					0
			) {
				return;
			}
			const f = e.features?.[0];
			if (!f || !tip) return;
			map.getCanvas().style.cursor = "pointer";
			const p = f.properties as unknown as DistProps;
			const srcFeat = distsData?.features.find((x) => x.properties.id === p.id);
			setHover(srcFeat ?? null);
			const tLbl = districtTierLabel(p.inc100k);
			tip.innerHTML =
				`<strong>${p.name.replace(/\s*\*+$/, "")} · ${p.prov || p.deptLabel}</strong>` +
				`<div><span class="sw sig"></span>Inc.: ${fmt1(p.inc100k)}/100k · Actividad ${tLbl}</div>` +
				`<div><span class="sw ctx"></span>Casos 2026: ${p.casesLabel} · Clic para enfoque</div>`;
			tip.style.opacity = "1";
			placeTip(e.point);
		});
		map.on("mouseleave", "dists-fill", () => {
			map.getCanvas().style.cursor = "";
			setHover(null);
			if (tip) tip.style.opacity = "0";
		});
		map.on("click", "dists-fill", (e) => {
			if (
				vaxVisible &&
				map.queryRenderedFeatures(e.point, { layers: ["vax-pins"] }).length > 0
			) {
				return;
			}
			if (
				h3Enabled &&
				map.getZoom() >= 9.0 &&
				map.queryRenderedFeatures(e.point, { layers: ["h3-bubbles"] }).length >
					0
			) {
				return;
			}
			const f = e.features?.[0];
			if (!f) return;
			const id = (f.properties as unknown as DistProps).id;
			const full = distsData?.features.find((x) => x.properties.id === id);
			if (full) {
				const p = full.properties;
				if (tip) {
					const tLbl = districtTierLabel(p.inc100k);
					tip.innerHTML =
						`<strong>${p.name.replace(/\s*\*+$/, "")} · ${p.prov || p.deptLabel}</strong>` +
						`<div><span class="sw sig"></span>Inc.: ${fmt1(p.inc100k)}/100k · Actividad ${tLbl}</div>` +
						`<div><span class="sw ctx"></span>Casos 2026: ${p.casesLabel} · Entorno ${radiusKm} km</div>`;
					tip.style.opacity = "1";
					placeTip(e.point);
				}
				focusDistrict(p);
			}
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
			if (next === "districts") {
				await ensureDistrictsLoaded();
				if (h3Enabled) void ensureH3Loaded().then(() => updateLayerStyles());
			}
			level = next;
			syncLevelButtons();
			updateLayerStyles();
			refreshChrome();
		},
		setBasemap: (mode) => {
			basemapMode = mode;
			updateLayerStyles();
		},
		toggleH3: async () => {
			h3Enabled = !h3Enabled;
			if (h3Enabled) {
				await ensureDistrictsLoaded();
				await ensureH3Loaded();
				if (level === "depts") {
					level = "districts";
					syncLevelButtons();
				}
			}
			updateLayerStyles();
			refreshChrome();
			return h3Enabled;
		},
		zoomPreset: async (preset) => {
			await ensureDeptsLoaded();
			selectedDist = null;
			zeroCaseLocation = null;
			pinLabel = null;
			radiusCenter = null;
			setUserPin(null, null);
			updateFocusMask();
			updateRadiusOverlay(false);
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
			if (h3Enabled && !h3Attached) {
				void ensureH3Loaded().then(() => updateLayerStyles());
			}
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
			const hit = findDistrictBySlug(ds, slug);
			if (hit) focusDistrict(hit);
		},
		restoreSavedLocation: async () => {
			const saved = loadSavedLocation();
			if (!saved) return false;
			if (saved.radiusKm && [3, 5, 10].includes(saved.radiusKm)) {
				radiusKm = saved.radiusKm;
			}
			if (saved.type === "pin") {
				await locatePoint(saved.lng, saved.lat, saved.label);
				return true;
			}
			await ensureDeptsLoaded();
			const ds = await ensureDistrictsLoaded();
			const hit = findDistrictBySlug(ds, saved.slug);
			if (hit) {
				focusDistrict(hit);
				return true;
			}
			return false;
		},
		locateUser,
		setVaccinationOverlay: (geojson, visible) => {
			vaxVisible = visible;
			vaxData = geojson as MapGeoData;
			if (map && mapReady) {
				const src = map.getSource("vax-src") as GeoJSONSource | undefined;
				src?.setData(vaxData);
				updateLayerStyles();
			}
		},
		focusVaccinationPoint: (lng, lat) => {
			map?.flyTo({
				center: [lng, lat],
				zoom: Math.max(map.getZoom(), 14.2),
				duration: 550,
			});
		},
		fitVaccinationPoints: (points) => {
			if (!map || points.length === 0) return;
			let minLng = Infinity;
			let maxLng = -Infinity;
			let minLat = Infinity;
			let maxLat = -Infinity;
			for (const [lng, lat] of points) {
				if (lng < minLng) minLng = lng;
				if (lng > maxLng) maxLng = lng;
				if (lat < minLat) minLat = lat;
				if (lat > maxLat) maxLat = lat;
			}
			map.fitBounds(
				[
					[minLng - 0.015, minLat - 0.015],
					[maxLng + 0.015, maxLat + 0.015],
				],
				{ padding: 56, maxZoom: 13.8, duration: 550 },
			);
		},
		onVaccinationPinClick: (cb) => {
			vaxPinClickCb = cb;
		},
		zoomIn: () => map?.zoomIn({ duration: 220 }),
		zoomOut: () => map?.zoomOut({ duration: 220 }),
		resetCamera: () => {
			selectedDist = null;
			zeroCaseLocation = null;
			pinLabel = null;
			radiusCenter = null;
			setUserPin(null, null);
			updateFocusMask();
			updateRadiusOverlay(false);
			saveLastLocation(null);
			focusScope = "peru";
			level = "depts";
			syncLevelButtons();
			map?.fitBounds(PERU_BOUNDS, { padding: 14, duration: 450 });
			updateLayerStyles();
			refreshChrome();
		},
	};
}
