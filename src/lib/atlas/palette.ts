export interface ColorBand {
	code: string;
	hex: string;
}

export interface ThemeColors {
	dark: boolean;
	bg: string;
	text: string;
	muted: string;
	mutedStrong: string;
	border: string;
	accent: string;
	surface: string;
	diff: string;
	shift: string;
	single: string;
}

export const FALLBACK_HEX = "#8c8275";

export function parseColorTokens(
	expression: string | null | undefined,
): string[] {
	if (expression == null) return [];
	const cleaned = expression.replace(/\([^)]*\)/g, " ");
	return cleaned
		.split(/[:/*\-\s]+/)
		.map((token) => token.trim())
		.filter(Boolean);
}

export function parseColorCode(
	code: string | null | undefined,
	palette: Record<string, string>,
): ColorBand[] {
	const tokens = parseColorTokens(code);
	const parts = tokens.length > 0 ? tokens : ["unrecorded"];
	return parts.map((part) => ({
		code: part,
		hex: palette[part] ?? palette[part.toUpperCase()] ?? FALLBACK_HEX,
	}));
}

export function colorGradient(bands: ColorBand[]): string {
	if (bands.length === 1) return bands[0].hex;
	const step = 100 / bands.length;
	const stops = bands.map((band, index) => {
		const start = (index * step).toFixed(2);
		const end = ((index + 1) * step).toFixed(2);
		return `${band.hex} ${start}% ${end}%`;
	});
	return `linear-gradient(180deg, ${stops.join(", ")})`;
}

export function colorGradientX(bands: ColorBand[]): string {
	if (bands.length === 1) return bands[0].hex;
	const step = 100 / bands.length;
	const stops = bands.map((band, index) => {
		const start = (index * step).toFixed(2);
		const end = ((index + 1) * step).toFixed(2);
		return `${band.hex} ${start}% ${end}%`;
	});
	return `linear-gradient(90deg, ${stops.join(", ")})`;
}

export function effectiveTheme(): "light" | "dark" {
	if (typeof document === "undefined") return "dark";
	const explicit = document.documentElement.dataset.theme;
	if (explicit === "light" || explicit === "dark") return explicit;
	if (
		typeof window !== "undefined" &&
		window.matchMedia?.("(prefers-color-scheme: light)").matches
	) {
		return "light";
	}
	return "dark";
}

function cssVar(name: string, fallback: string): string {
	if (typeof window === "undefined") return fallback;
	const value = getComputedStyle(document.documentElement)
		.getPropertyValue(name)
		.trim();
	return value || fallback;
}

export function themeColors(): ThemeColors {
	const dark = effectiveTheme() === "dark";
	return {
		dark,
		bg: cssVar("--color-bg", dark ? "#07100d" : "#f6fbf8"),
		text: cssVar("--color-text", dark ? "#eef4ec" : "#07100d"),
		muted: cssVar("--color-muted", dark ? "#8da093" : "#617369"),
		mutedStrong: cssVar("--color-muted-strong", dark ? "#bac9bd" : "#34463c"),
		border: cssVar(
			"--color-border",
			dark ? "rgba(207,231,210,0.18)" : "rgba(23,63,49,0.16)",
		),
		accent: cssVar("--color-accent", dark ? "#cfe7d2" : "#24523f"),
		surface: cssVar(
			"--color-panel",
			dark ? "rgba(15,28,23,0.7)" : "rgba(255,255,255,0.82)",
		),
		diff: dark ? "#e07a68" : "#a8322d",
		shift: dark ? "#d9a84f" : "#8a6410",
		single: dark ? "#7f9188" : "#83938a",
	};
}

export function onThemeChange(callback: () => void): () => void {
	if (typeof window === "undefined") return () => {};
	const observer = new MutationObserver((records) => {
		for (const record of records) {
			if (record.attributeName === "data-theme") {
				callback();
				return;
			}
		}
	});
	observer.observe(document.documentElement, {
		attributes: true,
		attributeFilter: ["data-theme"],
	});
	const media = window.matchMedia("(prefers-color-scheme: light)");
	media.addEventListener("change", callback);
	return () => {
		observer.disconnect();
		media.removeEventListener("change", callback);
	};
}
