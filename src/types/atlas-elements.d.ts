import type { AuditApi } from "../lib/atlas/primitives/khipu-audit";
import type { CatalogApi } from "../lib/atlas/primitives/khipu-catalog";
import type { CompareApi } from "../lib/atlas/primitives/khipu-compare";
import type { DiagramApi } from "../lib/atlas/primitives/khipu-diagram";

export interface KhipuDiagramElement extends HTMLElement {
	api?: DiagramApi;
	khipu?: string;
	mode?: string;
	overlays?: string;
	selected?: string;
	compact?: boolean;
}

export interface KhipuCatalogElement extends HTMLElement {
	api?: CatalogApi;
	query?: string;
	view?: string;
	sort?: string;
	page?: number;
}

export interface KhipuCompareElement extends HTMLElement {
	api?: CompareApi;
	a?: string;
	b?: string;
	view?: string;
	focusedPair?: number;
}

export interface KhipuAuditElement extends HTMLElement {
	api?: AuditApi;
	type?: string;
	khipu?: string;
	query?: string;
	sort?: string;
}

declare global {
	interface HTMLElementTagNameMap {
		"khipu-diagram": KhipuDiagramElement;
		"khipu-diagram-surface": HTMLElement;
		"khipu-diagram-world": HTMLElement;
		"khipu-diagram-inspector": HTMLElement;
		"khipu-diagram-status": HTMLElement;
		"khipu-catalog": KhipuCatalogElement;
		"khipu-catalog-results": HTMLElement;
		"khipu-catalog-count": HTMLElement;
		"khipu-catalog-pagination": HTMLElement;
		"khipu-catalog-empty": HTMLElement;
		"khipu-compare": KhipuCompareElement;
		"khipu-audit": KhipuAuditElement;
		"khipu-command-search": HTMLElement;
	}
}
