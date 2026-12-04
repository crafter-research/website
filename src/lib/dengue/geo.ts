const CACHE_NAME = "crafter-dengue-data-2026-12-03";
const LAST_LOC_KEY = "crafter-dengue-last-loc-v1";

export async function fetchCachedJson<T>(url: string): Promise<T> {
	if (typeof window !== "undefined" && "caches" in window) {
		try {
			const cache = await window.caches.open(CACHE_NAME);
			const cached = await cache.match(url);
			if (cached) {
				return (await cached.json()) as T;
			}
			const res = await fetch(url, { cache: "force-cache" });
			if (res.ok) {
				void cache.put(url, res.clone());
			}
			return (await res.json()) as T;
		} catch {
			// Fall through to standard cached fetch
		}
	}
	const res = await fetch(url, { cache: "force-cache" });
	return (await res.json()) as T;
}

function pointInRing(lng: number, lat: number, ring: number[][]): boolean {
	let inside = false;
	for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
		const xi = ring[i][0];
		const yi = ring[i][1];
		const xj = ring[j][0];
		const yj = ring[j][1];
		const intersect =
			yi > lat !== yj > lat &&
			lng < ((xj - xi) * (lat - yi)) / (yj - yi || 1e-12) + xi;
		if (intersect) inside = !inside;
	}
	return inside;
}

function pointInPolygon(
	lng: number,
	lat: number,
	rings: number[][][],
): boolean {
	if (!rings.length || !pointInRing(lng, lat, rings[0])) return false;
	for (let i = 1; i < rings.length; i++) {
		if (pointInRing(lng, lat, rings[i])) return false;
	}
	return true;
}

export type PolyGeom =
	| { type: "Polygon"; coordinates: number[][][] }
	| { type: "MultiPolygon"; coordinates: number[][][][] };

export function pointInGeometry(
	lng: number,
	lat: number,
	geom: PolyGeom,
): boolean {
	if (geom.type === "Polygon") {
		return pointInPolygon(lng, lat, geom.coordinates);
	}
	return geom.coordinates.some((poly) => pointInPolygon(lng, lat, poly));
}

export function haversineKm(
	lng1: number,
	lat1: number,
	lng2: number,
	lat2: number,
): number {
	const R = 6371;
	const toRad = Math.PI / 180;
	const dLat = (lat2 - lat1) * toRad;
	const dLng = (lng2 - lng1) * toRad;
	const a =
		Math.sin(dLat / 2) ** 2 +
		Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLng / 2) ** 2;
	return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function minDistToRingKm(lng: number, lat: number, ring: number[][]): number {
	let min = Number.POSITIVE_INFINITY;
	for (let i = 0; i < ring.length; i++) {
		const [x1, y1] = ring[i];
		const d1 = haversineKm(lng, lat, x1, y1);
		if (d1 < min) min = d1;
		if (i + 1 < ring.length) {
			const [x2, y2] = ring[i + 1];
			const dm = haversineKm(lng, lat, (x1 + x2) / 2, (y1 + y2) / 2);
			if (dm < min) min = dm;
		}
	}
	return min;
}

export function minDistToGeometryKm(
	lng: number,
	lat: number,
	geom: PolyGeom,
	bbox: [number, number, number, number],
	maxKm: number,
): number {
	const padLat = maxKm / 110.5 + 0.02;
	const padLng =
		maxKm / (111.3 * Math.max(0.2, Math.cos((lat * Math.PI) / 180))) + 0.02;
	if (
		lng < bbox[0] - padLng ||
		lng > bbox[2] + padLng ||
		lat < bbox[1] - padLat ||
		lat > bbox[3] + padLat
	) {
		return Number.POSITIVE_INFINITY;
	}
	if (pointInGeometry(lng, lat, geom)) return 0;
	if (geom.type === "Polygon") {
		return geom.coordinates.length
			? minDistToRingKm(lng, lat, geom.coordinates[0])
			: Number.POSITIVE_INFINITY;
	}
	let best = Number.POSITIVE_INFINITY;
	for (const poly of geom.coordinates) {
		if (!poly.length) continue;
		const d = minDistToRingKm(lng, lat, poly[0]);
		if (d < best) best = d;
	}
	return best;
}

export function circlePolygonGeoJson(
	lng: number,
	lat: number,
	radiusKm: number,
	steps = 64,
): {
	geojson: {
		type: "FeatureCollection";
		features: Array<{
			type: "Feature";
			properties: { radiusKm: number };
			geometry: { type: "Polygon"; coordinates: number[][][] };
		}>;
	};
	bbox: [[number, number], [number, number]];
} {
	const dLat = radiusKm / 111.32;
	const dLng =
		radiusKm / (111.32 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)));
	const ring: number[][] = [];
	for (let i = 0; i <= steps; i++) {
		const theta = (i / steps) * Math.PI * 2;
		ring.push([lng + dLng * Math.cos(theta), lat + dLat * Math.sin(theta)]);
	}
	return {
		geojson: {
			type: "FeatureCollection",
			features: [
				{
					type: "Feature",
					properties: { radiusKm },
					geometry: { type: "Polygon", coordinates: [ring] },
				},
			],
		},
		bbox: [
			[lng - dLng, lat - dLat],
			[lng + dLng, lat + dLat],
		],
	};
}

export type SavedLocation =
	| { type: "pin"; lng: number; lat: number; label: string; radiusKm?: number }
	| { type: "district"; slug: string; radiusKm?: number };

export function loadSavedLocation(): SavedLocation | null {
	if (typeof window === "undefined") return null;
	try {
		const raw = window.localStorage.getItem(LAST_LOC_KEY);
		if (!raw) return null;
		const parsed = JSON.parse(raw) as SavedLocation;
		if (
			parsed.type === "pin" &&
			typeof parsed.lng === "number" &&
			typeof parsed.lat === "number"
		) {
			return parsed;
		}
		if (parsed.type === "district" && typeof parsed.slug === "string") {
			return parsed;
		}
		return null;
	} catch {
		return null;
	}
}

export function saveLastLocation(loc: SavedLocation | null) {
	if (typeof window === "undefined") return;
	try {
		if (!loc) {
			window.localStorage.removeItem(LAST_LOC_KEY);
		} else {
			window.localStorage.setItem(LAST_LOC_KEY, JSON.stringify(loc));
		}
	} catch {
		// Ignore storage quota or private browsing errors
	}
}

export interface AddressCandidate {
	label: string;
	sub: string;
	lng: number;
	lat: number;
}

interface PhotonFeature {
	geometry: { coordinates: [number, number] };
	properties: {
		name?: string;
		street?: string;
		housenumber?: string;
		district?: string;
		locality?: string;
		city?: string;
		county?: string;
		state?: string;
		countrycode?: string;
	};
}

export async function geocodePeruAddress(
	query: string,
): Promise<AddressCandidate[]> {
	const clean = query.trim();
	if (clean.length < 3) return [];
	const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(clean)}&lat=-9.2&lon=-75.0&bbox=-81.5,-18.4,-68.6,0.1&limit=6`;
	const res = await fetch(url);
	if (!res.ok) return [];
	const json = (await res.json()) as { features?: PhotonFeature[] };
	const feats = json.features ?? [];
	return feats
		.filter(
			(f) => !f.properties.countrycode || f.properties.countrycode === "PE",
		)
		.slice(0, 5)
		.map((f) => {
			const p = f.properties;
			const primary =
				p.name ||
				[p.street, p.housenumber].filter(Boolean).join(" ") ||
				p.locality ||
				p.district ||
				clean;
			const sub = [
				p.street !== primary ? p.street : "",
				p.district || p.locality,
				p.city || p.county || p.state,
			]
				.filter(Boolean)
				.join(", ");
			return {
				label: primary,
				sub: sub || "Perú",
				lng: f.geometry.coordinates[0],
				lat: f.geometry.coordinates[1],
			};
		});
}
