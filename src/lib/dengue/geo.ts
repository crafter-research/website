const CACHE_NAME = "crafter-dengue-data-2026-12-03";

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
