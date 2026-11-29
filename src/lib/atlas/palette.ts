export interface ColorBand {
	code: string;
	hex: string;
}

export interface ThemeColors {
	dark: boolean;
	bg: string;
	panel: string;
	text: string;
	muted: string;
	hair: string;
	signal: string;
	disc: string;
	shift: string;
	link: string;
	grid: string;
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

export function bandHex(bands: ColorBand[]): string {
	return bands.length > 0 ? bands[0].hex : FALLBACK_HEX;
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

const DARK = {
	bg: "#07100d",
	panel: "rgba(15,28,23,0.7)",
	text: "#eef4ec",
	muted: "#8da093",
	hair: "rgba(207,231,210,0.18)",
	signal: "#9fd7c0",
	disc: "#e07a68",
	shift: "#d9a84f",
	link: "#5fb3a1",
	grid: "rgba(207,231,210,0.08)",
	single: "#7f9188",
};

const LIGHT = {
	bg: "#f6fbf8",
	panel: "rgba(255,255,255,0.82)",
	text: "#07100d",
	muted: "#617369",
	hair: "rgba(23,63,49,0.16)",
	signal: "#24523f",
	disc: "#a8322d",
	shift: "#8a6410",
	link: "#1f6d5c",
	grid: "rgba(23,63,49,0.08)",
	single: "#83938a",
};

export function themeColors(): ThemeColors {
	const dark = effectiveTheme() === "dark";
	const base = dark ? DARK : LIGHT;
	return {
		dark,
		bg: cssVar("--atl-bg", base.bg),
		panel: cssVar("--atl-panel", base.panel),
		text: cssVar("--atl-text", base.text),
		muted: cssVar("--atl-muted", base.muted),
		hair: cssVar("--atl-hair", base.hair),
		signal: cssVar("--atl-signal", base.signal),
		disc: cssVar("--atl-disc", base.disc),
		shift: cssVar("--atl-shift", base.shift),
		link: cssVar("--atl-link", base.link),
		grid: cssVar("--atl-grid", base.grid),
		single: base.single,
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
