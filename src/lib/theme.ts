export const THEME_KEY = "cr-research-theme";

export const THEME_MODES = ["system", "light", "dark"] as const;

export type ThemeMode = (typeof THEME_MODES)[number];

export const THEME_EVENT = "cr:themechange";

export function isThemeMode(value: unknown): value is ThemeMode {
	return value === "system" || value === "light" || value === "dark";
}

export function readTheme(): ThemeMode {
	try {
		const stored = localStorage.getItem(THEME_KEY);
		if (isThemeMode(stored)) return stored;
	} catch {
		// Storage can be blocked; the default theme still works.
	}
	return "system";
}

function syncThemePictures(mode: ThemeMode): void {
	for (const picture of document.querySelectorAll<HTMLElement>(
		"[data-theme-picture]",
	)) {
		const source = picture.querySelector("source");
		const img = picture.querySelector("img");
		const dark = img?.getAttribute("data-dark-src");
		const light = img?.getAttribute("data-light-src");

		if (!source || !img || !dark || !light) continue;

		source.srcset = dark;
		source.media =
			mode === "dark"
				? "all"
				: mode === "light"
					? "not all"
					: "(prefers-color-scheme: dark)";
		img.src = mode === "dark" ? dark : light;
	}
}

export function applyTheme(mode: ThemeMode): void {
	if (mode === "system") {
		document.documentElement.removeAttribute("data-theme");
		try {
			localStorage.removeItem(THEME_KEY);
		} catch {
			// Storage can be blocked; the page still updates.
		}
	} else {
		document.documentElement.dataset.theme = mode;
		try {
			localStorage.setItem(THEME_KEY, mode);
		} catch {
			// Storage can be blocked; the page still updates.
		}
	}

	syncThemePictures(mode);
	document.dispatchEvent(
		new CustomEvent<ThemeMode>(THEME_EVENT, { detail: mode }),
	);
}
