import {
	applyTheme,
	isThemeMode,
	readTheme,
	THEME_EVENT,
	type ThemeMode,
} from "./theme";

type DrawerElement = HTMLElement & { open?: boolean };
type SegmentedElement = HTMLElement & { value?: string };

let booted = false;

function openConsole(): void {
	void import("./agent-console").then((module) => {
		module.openAgentConsole();
	});
}

function wireTheme(drawer: DrawerElement): void {
	const control = drawer.querySelector<SegmentedElement>("[data-drawer-theme]");
	if (control == null) return;

	const sync = (mode: ThemeMode) => {
		control.value = mode;
	};

	void customElements.whenDefined("ui-segmented-control").then(() => {
		sync(readTheme());
	});

	control.addEventListener("valuechange", (event) => {
		const value = (event as CustomEvent<{ value?: string }>).detail?.value;
		if (isThemeMode(value)) applyTheme(value);
	});

	document.addEventListener(THEME_EVENT, (event) => {
		const mode = (event as CustomEvent<ThemeMode>).detail;
		if (isThemeMode(mode)) sync(mode);
	});
}

function wireAgent(drawer: DrawerElement): void {
	const trigger = drawer.querySelector<HTMLButtonElement>(
		"[data-drawer-agent]",
	);
	if (trigger == null) return;

	trigger.addEventListener("click", () => {
		const isOpen = drawer.open === true || drawer.hasAttribute("open");
		if (!isOpen) {
			openConsole();
			return;
		}
		drawer.addEventListener("openchangecomplete", openConsole, { once: true });
		drawer.open = false;
		drawer.removeAttribute("open");
	});
}

export function initHeaderDrawer(): void {
	if (booted) return;
	booted = true;

	const drawer = document.querySelector<DrawerElement>("[data-site-drawer]");
	if (drawer == null) return;

	void import("@ui-sdk/web/drawer");
	void import("@ui-sdk/web/segmented-control");

	wireTheme(drawer);
	wireAgent(drawer);
}
