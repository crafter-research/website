export type AttrValue = string | number | boolean | null | undefined;
export type Attrs = Record<string, AttrValue>;
export type Child = Node | string | number | null | undefined;

const SVG_NS = "http://www.w3.org/2000/svg";

function applyAttrs(node: Element, attrs: Attrs) {
	for (const [key, value] of Object.entries(attrs)) {
		if (value == null || value === false) continue;
		if (key === "class") {
			node.setAttribute("class", String(value));
			continue;
		}
		if (key === "text") {
			node.textContent = String(value);
			continue;
		}
		if (key === "value" && "value" in node) {
			(node as HTMLInputElement).value = String(value);
			continue;
		}
		node.setAttribute(key, value === true ? "" : String(value));
	}
}

export function el<K extends keyof HTMLElementTagNameMap>(
	tag: K,
	attrs: Attrs = {},
	children: Child[] = [],
): HTMLElementTagNameMap[K] {
	const node = document.createElement(tag);
	applyAttrs(node, attrs);
	for (const child of children) {
		if (child == null) continue;
		node.append(
			child instanceof Node ? child : document.createTextNode(String(child)),
		);
	}
	return node;
}

export function svgEl<K extends keyof SVGElementTagNameMap>(
	tag: K,
	attrs: Attrs = {},
	children: Child[] = [],
): SVGElementTagNameMap[K] {
	const node = document.createElementNS(SVG_NS, tag);
	applyAttrs(node, attrs);
	for (const child of children) {
		if (child == null) continue;
		node.append(
			child instanceof Node ? child : document.createTextNode(String(child)),
		);
	}
	return node;
}

export function clear(node: Element) {
	while (node.firstChild) node.removeChild(node.firstChild);
}

export function setText(
	node: Element,
	value: string | number | null | undefined,
) {
	node.textContent = value == null ? "" : String(value);
}

export function clamp(value: number, min: number, max: number): number {
	return Math.min(max, Math.max(min, value));
}

export function debounce<T extends (...args: never[]) => void>(
	fn: T,
	wait = 120,
): T {
	let timer = 0;
	return ((...args: Parameters<T>) => {
		window.clearTimeout(timer);
		timer = window.setTimeout(() => fn(...args), wait);
	}) as T;
}

export function prefersReducedMotion(): boolean {
	return (
		typeof window !== "undefined" &&
		window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
	);
}

export function formatSigned(value: number, digits = 1): string {
	const rounded = Number(value.toFixed(digits));
	if (rounded === 0) return "0";
	return `${rounded > 0 ? "+" : "−"}${Math.abs(rounded).toFixed(digits)}`;
}
