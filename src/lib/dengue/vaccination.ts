export interface VaccinationSource {
	label: string;
	url: string;
}

export interface VaccinationCampaign {
	id: string;
	title: string;
	startIso: string;
	endIso: string;
	datesLabel: string;
	hoursLabel: string;
	scopeLabel: string;
	updatedAt: string;
	callaoNote: string;
	sources: VaccinationSource[];
}

export interface VaccinationRules {
	generalAgeMin: number;
	generalAgeMax: number;
	healthWorkerAgeMax: number;
	doses: string;
	consent: string;
	exclusions: string;
	stockNote: string;
	notContraindication: string;
	privateOfferNote: string;
	healthWorkerNote: string;
}

export interface VaccinationDistrict {
	ubigeo: string;
	geoId: string;
	name: string;
	diris: string;
	center: [number, number];
	siteCount: number;
	inEpiMap: boolean;
}

export interface VaccinationSite {
	id: string;
	minsaNum: number;
	district: string;
	ubigeo: string;
	geoId: string;
	diris: string;
	name: string;
	address: string;
	category: string | null;
	phone: string | null;
	satHours: string;
	sunHours: string;
	addressSource: string;
	note: string | null;
	verifyEntrance: boolean;
	lat: number;
	lng: number;
	coordSource: string;
}

export interface VaccinationDataset {
	campaign: VaccinationCampaign;
	rules: VaccinationRules;
	districts: VaccinationDistrict[];
	sites: VaccinationSite[];
}

export type VaccinationScope = "lima" | "callao" | "other";
export type VaccinationDay = "both" | "2026-12-26" | "2026-12-27";

export interface EligibilityInput {
	age: number | null;
	scope: VaccinationScope;
	ubigeo: string;
	isHealthWorker: boolean;
	day: VaccinationDay;
}

export type EligibilityStatus =
	| "browse"
	| "eligible_general"
	| "verify_health_worker"
	| "outside_callao"
	| "outside_coverage"
	| "invalid_age";

export interface EligibilityResult {
	status: EligibilityStatus;
	badge: string;
	tone: "emerald" | "amber" | "neutral";
	headline: string;
	detail: string;
	notContraindicationNote: string | null;
	privateOfferNote: string | null;
	district: VaccinationDistrict | null;
	sites: VaccinationSite[];
	dayLabel: string;
}

export function isVaccinationCampaignVisible(
	dataset: Pick<VaccinationDataset, "campaign">,
	now: Date = new Date(),
	previewOverride = false,
): boolean {
	if (previewOverride) return true;
	const endMs = Date.parse(dataset.campaign.endIso);
	if (Number.isNaN(endMs)) return false;
	return now.getTime() < endMs;
}

export function formatDayLabel(day: VaccinationDay): string {
	if (day === "2026-12-26") return "Sábado 26 dic · 07:00 a 19:00";
	if (day === "2026-12-27") return "Domingo 27 dic · 07:00 a 19:00";
	return "Sábado 26 y domingo 27 dic · 07:00 a 19:00";
}

export function getSitesForDay(
	sites: VaccinationSite[],
	day: VaccinationDay,
): VaccinationSite[] {
	return sites.filter((s) => {
		if (day === "2026-12-26") return Boolean(s.satHours);
		if (day === "2026-12-27") return Boolean(s.sunHours);
		return Boolean(s.satHours || s.sunHours);
	});
}

export function haversineKm(
	lat1: number,
	lng1: number,
	lat2: number,
	lng2: number,
): number {
	const toRad = (d: number) => (d * Math.PI) / 180;
	const R = 6371;
	const dLat = toRad(lat2 - lat1);
	const dLng = toRad(lng2 - lng1);
	const a =
		Math.sin(dLat / 2) ** 2 +
		Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
	return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function evaluateVaccinationEligibility(
	input: EligibilityInput,
	dataset: VaccinationDataset,
): EligibilityResult {
	const { age, scope, ubigeo, isHealthWorker, day } = input;
	const dayLabel = formatDayLabel(day);
	const district =
		scope === "lima" && ubigeo
			? (dataset.districts.find((d) => d.ubigeo === ubigeo) ?? null)
			: null;
	const districtSites = district
		? getSitesForDay(
				dataset.sites.filter((s) => s.ubigeo === district.ubigeo),
				day,
			)
		: [];

	if (age !== null && (!Number.isFinite(age) || age < 0 || age > 120)) {
		return {
			status: "invalid_age",
			badge: "Dato inválido",
			tone: "neutral",
			headline: "Ingresa una edad válida (0 a 120 años)",
			detail:
				"Solo usamos tu edad y el distrito del DNI en tu navegador; no se guarda ningún dato personal.",
			notContraindicationNote: null,
			privateOfferNote: null,
			district,
			sites: districtSites,
			dayLabel,
		};
	}

	if (isHealthWorker) {
		if (age === null || age <= dataset.rules.healthWorkerAgeMax) {
			return {
				status: "verify_health_worker",
				badge: "Verificar acreditación y sede",
				tone: "amber",
				headline: "Personal de salud hasta 59 años",
				detail:
					district !== null
						? `La RM 1059-2026-MINSA (anexo 6.1, pág. 3) incluye al personal de salud que trabaja o vive en distritos priorizados. Confirma acreditación laboral y sede en ${district.name} o llama a la Línea 113, opción 1.`
						: "La RM 1059-2026-MINSA (anexo 6.1, pág. 3) incluye al personal de salud hasta los 59 años que trabaja o vive en distritos priorizados, sin descartarlo solo por domicilio. Selecciona el distrito donde trabajas o vives, o confirma sede en la Línea 113, opción 1.",
				notContraindicationNote: null,
				privateOfferNote: null,
				district,
				sites: districtSites,
				dayLabel,
			};
		}

		return {
			status: "outside_coverage",
			badge: "Fuera de campaña gratuita",
			tone: "neutral",
			headline: "Edad superior al tope de 59 años de la campaña",
			detail:
				"La norma vigente contempla cobertura gratuita para personal de salud hasta los 59 años y público general de 6 a 20 años en distritos priorizados.",
			notContraindicationNote: dataset.rules.notContraindication,
			privateOfferNote: dataset.rules.privateOfferNote,
			district,
			sites: [],
			dayLabel,
		};
	}

	if (age === null) {
		if (scope === "callao") {
			return {
				status: "outside_callao",
				badge: "Callao fuera de este cuadro",
				tone: "amber",
				headline: "7 puntos del Callao en el padrón oficial del Minsa",
				detail: `${dataset.campaign.callaoNote} Consulta el padrón oficial del 22 dic o llama a la Línea 113, opción 1.`,
				notContraindicationNote: null,
				privateOfferNote: null,
				district: null,
				sites: [],
				dayLabel,
			};
		}
		if (scope === "other") {
			return {
				status: "outside_coverage",
				badge: "Fuera de Lima Metropolitana",
				tone: "neutral",
				headline: "Este mapa cubre solo las 59 sedes de Lima Metropolitana",
				detail:
					"Revisa el listado oficial del Minsa para regiones priorizadas o llama a la Línea 113, opción 1.",
				notContraindicationNote: dataset.rules.notContraindication,
				privateOfferNote: dataset.rules.privateOfferNote,
				district: null,
				sites: [],
				dayLabel,
			};
		}
		return {
			status: "browse",
			badge: district
				? `${districtSites.length} sede${districtSites.length === 1 ? "" : "s"}`
				: "Lima · 59 sedes",
			tone: "neutral",
			headline: district
				? `Sedes autorizadas en ${district.name}`
				: "Elige distrito del DNI y edad para verificar cobertura",
			detail: district
				? "Ingresa tu edad para confirmar cobertura gratuita (6 a 20 años o personal de salud hasta 59 años)."
				: "Filtra primero por el distrito que figura en el DNI o documento equivalente. No guardamos ningún dato.",
			notContraindicationNote: null,
			privateOfferNote: null,
			district,
			sites: districtSites,
			dayLabel,
		};
	}

	const ageInGeneralRange =
		age >= dataset.rules.generalAgeMin && age <= dataset.rules.generalAgeMax;

	if (scope === "callao") {
		return {
			status: "outside_callao",
			badge: ageInGeneralRange
				? "Revisar padrón del Callao"
				: "Fuera de campaña gratuita",
			tone: ageInGeneralRange ? "amber" : "neutral",
			headline: ageInGeneralRange
				? "Tu edad (6 a 20 años) aplica, pero el Callao está fuera de este cuadro"
				: "Fuera del rango gratuito de 6 a 20 años",
			detail: ageInGeneralRange
				? `${dataset.campaign.callaoNote} Verifica tu establecimiento asignado en el padrón oficial del Minsa o en la Línea 113, opción 1.`
				: "La campaña gratuita general cubre de 6 a 20 años según el distrito del DNI (y personal de salud hasta 59 años).",
			notContraindicationNote: ageInGeneralRange
				? null
				: dataset.rules.notContraindication,
			privateOfferNote: ageInGeneralRange
				? null
				: dataset.rules.privateOfferNote,
			district: null,
			sites: [],
			dayLabel,
		};
	}

	if (scope === "other") {
		return {
			status: "outside_coverage",
			badge: "Fuera de Lima Metropolitana",
			tone: "neutral",
			headline: ageInGeneralRange
				? "Tu edad aplica, pero debes revisar sedes de tu región"
				: "Fuera de la cobertura gratuita de esta jornada en Lima",
			detail: ageInGeneralRange
				? "En establecimientos públicos solo vacunan según el distrito que figura en tu DNI o equivalente. Consulta los listados regionales del Minsa o la Línea 113, opción 1."
				: "La campaña gratuita general cubre de 6 a 20 años en distritos priorizados según el DNI.",
			notContraindicationNote: dataset.rules.notContraindication,
			privateOfferNote: dataset.rules.privateOfferNote,
			district: null,
			sites: [],
			dayLabel,
		};
	}

	if (!ageInGeneralRange) {
		return {
			status: "outside_coverage",
			badge: "Fuera de cobertura gratuita",
			tone: "neutral",
			headline:
				age < dataset.rules.generalAgeMin
					? `Menor de ${dataset.rules.generalAgeMin} años: fuera de la campaña gratuita actual`
					: `Mayor de ${dataset.rules.generalAgeMax} años: fuera de la campaña general gratuita`,
			detail:
				"La jornada gratuita del 26 y 27 dic en Lima cubre a público general de 6 a 20 años según distrito del DNI (si eres personal de salud hasta 59 años, marca la casilla arriba).",
			notContraindicationNote: dataset.rules.notContraindication,
			privateOfferNote: dataset.rules.privateOfferNote,
			district,
			sites: [],
			dayLabel,
		};
	}

	if (!district) {
		return {
			status: "browse",
			badge: "Edad dentro del rango",
			tone: "emerald",
			headline: "Tu edad (6 a 20 años) cumple el criterio general",
			detail:
				"Selecciona el distrito que figura en tu DNI o documento equivalente para ver tus sedes autorizadas en Lima.",
			notContraindicationNote: null,
			privateOfferNote: null,
			district: null,
			sites: [],
			dayLabel,
		};
	}

	return {
		status: "eligible_general",
		badge: "Corresponde vacuna gratuita",
		tone: "emerald",
		headline: `${districtSites.length} sede${districtSites.length === 1 ? "" : "s"} en ${district.name}`,
		detail:
			"Cumples el rango de edad (6 a 20 años) y distrito habilitado en Lima. Acude con DNI o documento equivalente y revisa los requisitos sanitarios antes de salir.",
		notContraindicationNote: null,
		privateOfferNote: null,
		district,
		sites: districtSites,
		dayLabel,
	};
}

export function buildSiteMapsUrl(site: VaccinationSite): string {
	const query = site.verifyEntrance
		? `${site.name}, ${site.district}, Lima, Peru`
		: `${site.name}, ${site.address}, ${site.district}, Lima, Peru`;
	return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

export function sitesToGeoJson(
	sites: VaccinationSite[],
	activeUbigeo: string | null,
	selectedSiteId: string | null,
) {
	return {
		type: "FeatureCollection" as const,
		features: sites.map((s) => ({
			type: "Feature" as const,
			properties: {
				id: s.id,
				name: s.name,
				district: s.district,
				ubigeo: s.ubigeo,
				diris: s.diris,
				address: s.address,
				hours: s.satHours,
				verifyEntrance: s.verifyEntrance ? 1 : 0,
				inSelectedDistrict: !activeUbigeo || s.ubigeo === activeUbigeo ? 1 : 0,
				isSelected: selectedSiteId === s.id ? 1 : 0,
			},
			geometry: {
				type: "Point" as const,
				coordinates: [s.lng, s.lat],
			},
		})),
	};
}

export function escapeHtml(raw: string): string {
	return raw
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;");
}
