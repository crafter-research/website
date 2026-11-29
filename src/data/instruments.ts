import type { Lang } from "../i18n/ui";
import { featuredProjects, type ProjectMaturity } from "./projects";

export const KHIPU_COUNT = 685;
export const INSTRUMENT_SLOTS = 5;

export const SURFACES = [
	{ prefix: "/khipu", label: "Khipu Atlas", href: "/khipu" },
] as const;

export interface SurfaceLink {
	prefix: string;
	label: string;
	href: string;
}

export interface Instrument {
	slug: string;
	name: string;
	href: string;
	external: boolean;
	maturity: ProjectMaturity;
	artifacts: string[];
	summary: string;
	summaryLang: "en" | "es";
}

export function matchSurface(route: string): SurfaceLink | null {
	const surface = SURFACES.find(
		(entry) => route === entry.prefix || route.startsWith(`${entry.prefix}/`),
	);
	return surface ?? null;
}

/**
 * Drops the locale prefix and any trailing slash so route checks compare one
 * canonical string, matching both `/khipu` and `/khipu/`.
 */
export function normalizeRoute(pathname: string): string {
	const withoutLocale = pathname.replace(/^\/(es|pt|zh)(?=\/|$)/, "");
	const trimmed = withoutLocale.replace(/\/+$/, "");
	return trimmed === "" ? "/" : trimmed;
}

/**
 * Khipu is English-only, so a non-English visitor on a surface route lands on
 * their locale home instead of a page that does not exist.
 */
export function surfaceAwareHref(lang: Lang, route: string): string {
	if (lang === "en") return route;
	if (matchSurface(route)) return `/${lang}/`;
	if (route === "/") return `/${lang}/`;
	return `/${lang}${route}`;
}

export function instrumentsFor(lang: Lang): Instrument[] {
	const summaryLang = lang === "es" ? "es" : "en";
	return featuredProjects
		.filter((project) => project.publicSafe)
		.slice(0, INSTRUMENT_SLOTS)
		.map((project) => {
			const href = project.links[0]?.url ?? "/";
			return {
				slug: project.slug,
				name: project.name,
				href,
				external: href.startsWith("http"),
				maturity: project.maturity,
				artifacts: project.artifactTypes.slice(0, 3),
				summary: project.summary[summaryLang],
				summaryLang,
			};
		});
}
