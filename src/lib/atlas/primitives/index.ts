import "@ui-sdk/web/checkbox";
import "@ui-sdk/web/combobox";
import "@ui-sdk/web/command";
import "@ui-sdk/web/dialog";
import "@ui-sdk/web/drawer";
import "@ui-sdk/web/field";
import "@ui-sdk/web/input";
import "@ui-sdk/web/pagination";
import "@ui-sdk/web/popover";
import "@ui-sdk/web/segmented-control";
import "@ui-sdk/web/select";
import "@ui-sdk/web/slider";
import "@ui-sdk/web/tabs";
import "@ui-sdk/web/toggle";
import "@ui-sdk/web/tooltip";
import { createParts } from "@ui-sdk/web";
import { khipuAudit } from "./khipu-audit";
import { khipuCatalog } from "./khipu-catalog";
import { khipuCommandSearch } from "./khipu-command-search";
import { khipuCompare } from "./khipu-compare";
import { khipuDiagram } from "./khipu-diagram";

export const diagramParts = createParts(khipuDiagram, {
	root: {
		tag: "khipu-diagram",
		display: "block",
		api: [
			"load",
			"setMode",
			"toggleMode",
			"setOverlays",
			"toggleOverlay",
			"setValue",
			"focusCord",
			"fit",
			"zoomBy",
			"exportPng",
			"describeCord",
			"getSummary",
		],
	},
	surface: "khipu-diagram-surface",
	world: "khipu-diagram-world",
	inspector: "khipu-diagram-inspector",
	status: "khipu-diagram-status",
});

export const catalogParts = createParts(khipuCatalog, {
	root: {
		tag: "khipu-catalog",
		display: "block",
		api: [
			"setQuery",
			"setView",
			"setSort",
			"setPage",
			"setFilter",
			"clearFilters",
		],
	},
	results: "khipu-catalog-results",
	count: "khipu-catalog-count",
	pagination: "khipu-catalog-pagination",
	empty: "khipu-catalog-empty",
});

export const commandParts = createParts(khipuCommandSearch, {
	root: { tag: "khipu-command-search", display: "contents" },
});

export const compareParts = createParts(khipuCompare, {
	root: {
		tag: "khipu-compare",
		display: "block",
		api: ["setPair", "swap", "setView", "focusPair"],
	},
});

export const auditParts = createParts(khipuAudit, {
	root: {
		tag: "khipu-audit",
		display: "block",
		api: ["setType", "setKhipu", "setQuery", "setSort"],
	},
});
