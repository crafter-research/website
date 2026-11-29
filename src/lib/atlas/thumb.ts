import { themeColors } from "./palette";

export interface ThumbRow {
	id: string;
	maxlen: number | null;
	plen: number | null;
	pal: string[];
	b: string;
}

export interface ThumbBin {
	length: number;
	top: boolean;
	groupStart: boolean;
	palIdx: number;
	subCount: number;
	disc: boolean;
	link: boolean;
	valued: boolean;
}

export interface DecodedThumb {
	id: string;
	maxlen: number;
	plen: number;
	pal: string[];
	bins: ThumbBin[];
}

const ALPHABET =
	"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

const LENGTH_MASK = 0x3f;
const BIT_TOP = 0x40;
const BIT_GROUP = 0x80;
const PAL_MASK = 0x07;
const SUB_SHIFT = 3;
const SUB_MASK = 0x03;
const BIT_DISC = 0x20;
const BIT_LINK = 0x40;
const BIT_VALUED = 0x80;
const UNRECORDED = "#8c8275";

export function decodeBase64Url(input: string): Uint8Array | null {
	const text = input
		.trim()
		.replace(/-/g, "+")
		.replace(/_/g, "/")
		.replace(/=+$/, "");
	if (text === "") return new Uint8Array(0);
	if (text.length % 4 === 1) return null;
	const bytes: number[] = [];
	let buffer = 0;
	let bits = 0;
	for (const char of text) {
		const value = ALPHABET.indexOf(char);
		if (value < 0) return null;
		buffer = ((buffer << 6) | value) & 0xffffff;
		bits += 6;
		if (bits >= 8) {
			bits -= 8;
			bytes.push((buffer >> bits) & 0xff);
		}
	}
	return new Uint8Array(bytes);
}

export function decodeThumb(row: ThumbRow): DecodedThumb | null {
	try {
		if (row == null || typeof row !== "object") return null;
		if (typeof row.b !== "string") return null;
		const bytes = decodeBase64Url(row.b);
		if (bytes == null) return null;
		if (bytes.length % 2 !== 0) return null;
		const maxlen =
			typeof row.maxlen === "number" && row.maxlen > 0 ? row.maxlen : 0;
		const plen = typeof row.plen === "number" && row.plen > 0 ? row.plen : 0;
		const pal = Array.isArray(row.pal)
			? row.pal.filter((entry): entry is string => typeof entry === "string")
			: [];
		const bins: ThumbBin[] = [];
		for (let offset = 0; offset < bytes.length; offset += 2) {
			const lengthByte = bytes[offset];
			const flags = bytes[offset + 1];
			const subCount = (flags >> SUB_SHIFT) & SUB_MASK;
			bins.push({
				length: (lengthByte & LENGTH_MASK) / LENGTH_MASK,
				top: (lengthByte & BIT_TOP) !== 0,
				groupStart: (lengthByte & BIT_GROUP) !== 0,
				palIdx: flags & PAL_MASK,
				subCount,
				disc: (flags & BIT_DISC) !== 0,
				link: (flags & BIT_LINK) !== 0,
				valued: (flags & BIT_VALUED) !== 0,
			});
		}
		return {
			id: typeof row.id === "string" ? row.id : "",
			maxlen,
			plen,
			pal,
			bins,
		};
	} catch {
		return null;
	}
}

export interface ThumbOptions {
	width: number;
	height: number;
	variant: "card" | "row";
}

const SVG_NS = "http://www.w3.org/2000/svg";

function svg<K extends keyof SVGElementTagNameMap>(
	tag: K,
	attrs: Record<string, string | number>,
): SVGElementTagNameMap[K] {
	const node = document.createElementNS(SVG_NS, tag);
	for (const [name, value] of Object.entries(attrs)) {
		node.setAttribute(name, String(value));
	}
	return node;
}

function resolveCode(
	code: string | undefined,
	palette: Record<string, string>,
): string {
	if (code == null || code === "") return UNRECORDED;
	if (code.startsWith("#")) return code;
	return palette[code] ?? palette[code.toUpperCase()] ?? UNRECORDED;
}

export function binColor(
	bin: ThumbBin,
	thumb: DecodedThumb,
	palette: Record<string, string>,
): string {
	if (bin.palIdx === 7 || bin.palIdx >= thumb.pal.length) return UNRECORDED;
	return resolveCode(thumb.pal[bin.palIdx], palette);
}

function linkSpans(
	bins: readonly ThumbBin[],
	xAt: (index: number) => number,
	halfWidth: number,
): { x1: number; x2: number }[] {
	const spans: { x1: number; x2: number }[] = [];
	let start = -1;
	bins.forEach((bin, index) => {
		if (bin.link) {
			if (start < 0) start = index;
		} else if (start >= 0) {
			spans.push({
				x1: xAt(start) - halfWidth,
				x2: xAt(index - 1) + halfWidth,
			});
			start = -1;
		}
	});
	if (start >= 0) {
		spans.push({
			x1: xAt(start) - halfWidth,
			x2: xAt(bins.length - 1) + halfWidth,
		});
	}
	return spans;
}

export function renderThumbSvg(
	thumb: DecodedThumb | null,
	palette: Record<string, string>,
	options: ThumbOptions,
): SVGSVGElement {
	const colors = themeColors();
	const width = Math.max(1, options.width);
	const height = Math.max(1, options.height);
	const row = options.variant === "row";
	const root = svg("svg", {
		viewBox: `0 0 ${width} ${height}`,
		width,
		height,
		"aria-hidden": "true",
		focusable: "false",
		"data-thumb": options.variant,
	});
	const inset = row ? 3 : 5;
	const baseline = row ? height * 0.68 : height * 0.6;

	root.appendChild(
		svg("line", {
			x1: inset,
			x2: width - inset,
			y1: baseline,
			y2: baseline,
			stroke: colors.hair,
			"stroke-width": 1,
			"vector-effect": "non-scaling-stroke",
		}),
	);

	if (thumb == null || thumb.bins.length === 0) {
		root.appendChild(
			svg("circle", {
				cx: inset + 1.5,
				cy: baseline,
				r: 1,
				fill: colors.muted,
				opacity: 0.6,
			}),
		);
		return root;
	}

	const span = width - inset * 2;
	const breaks = thumb.bins.filter((bin) => bin.groupStart).length;
	const gap = row ? 0.35 : 0.5;
	const unit = span / Math.max(thumb.bins.length + breaks * gap, 1);
	const usable = row ? baseline - 6 : baseline - 6;
	const stroke = row ? 1 : 1.25;
	const barWidth = Math.max(
		row ? 0.8 : 1,
		Math.min(row ? 3.2 : 2.4, unit * 0.55),
	);
	let cursor = inset;
	const positions: number[] = [];
	const entry = (index: number, bin: ThumbBin) => {
		if (bin.groupStart && index > 0) cursor += unit * gap;
		const x = cursor + unit / 2;
		cursor += unit;
		positions[index] = x;
	};
	thumb.bins.forEach((bin, index) => {
		entry(index, bin);
	});
	const xAt = (index: number) => positions[index] ?? inset;

	if (row) {
		const linkY = 2.5;
		const auditY = height - 3.5;
		const ampMax = baseline - 8;
		for (const [index, bin] of thumb.bins.entries()) {
			const x = xAt(index);
			const color = binColor(bin, thumb, palette);
			const ratio = Math.min(1, Math.max(0, bin.length));
			const reach = Math.max(1.5, ratio * ampMax);
			root.appendChild(
				svg("rect", {
					x: x - barWidth / 2,
					y: baseline - reach,
					width: barWidth,
					height: reach,
					"data-role": bin.top ? "top" : "pendant",
					fill: bin.top ? colors.signal : color,
					opacity: bin.valued ? 1 : 0.42,
				}),
			);
			if (bin.top) {
				root.appendChild(
					svg("line", {
						x1: x - barWidth / 2 - 0.5,
						x2: x + barWidth / 2 + 0.5,
						y1: baseline - reach,
						y2: baseline - reach,
						stroke: colors.signal,
						"stroke-width": 1.5,
						"stroke-linecap": "round",
						"vector-effect": "non-scaling-stroke",
					}),
				);
			}
			for (let tick = 0; tick < bin.subCount; tick++) {
				root.appendChild(
					svg("line", {
						x1: x + barWidth / 2,
						x2: x + barWidth / 2 + 1.6,
						y1: baseline - 1.5 - tick * 1.6,
						y2: baseline - 1.5 - tick * 1.6,
						stroke: color,
						"stroke-width": 1,
						opacity: 0.65,
						"vector-effect": "non-scaling-stroke",
					}),
				);
			}
			if (bin.disc) {
				root.appendChild(
					svg("rect", {
						x: x - barWidth / 2,
						y: auditY,
						width: Math.max(1, barWidth),
						height: 2,
						"data-role": "disc",
						fill: colors.disc,
					}),
				);
			}
		}
		for (const span2 of linkSpans(thumb.bins, xAt, barWidth / 2)) {
			root.appendChild(
				svg("line", {
					x1: span2.x1,
					x2: span2.x2,
					y1: linkY,
					y2: linkY,
					"data-role": "link",
					stroke: colors.link,
					"stroke-width": 1.25,
					"stroke-linecap": "round",
					"vector-effect": "non-scaling-stroke",
				}),
			);
		}
		return root;
	}

	thumb.bins.forEach((bin, index) => {
		const x = xAt(index);
		const color = binColor(bin, thumb, palette);
		const ratio = Math.min(1, Math.max(0, bin.length));
		const reach = Math.max(3, ratio * usable);
		const opacity = bin.valued ? 1 : 0.42;
		root.appendChild(
			svg("line", {
				x1: x,
				x2: x,
				y1: baseline,
				y2: baseline - reach,
				stroke: colors.bg,
				"stroke-width": stroke + 1.6,
				"stroke-linecap": "round",
				"vector-effect": "non-scaling-stroke",
			}),
		);
		root.appendChild(
			svg("line", {
				x1: x,
				x2: x,
				y1: baseline,
				y2: baseline - reach,
				stroke: bin.top ? colors.signal : color,
				opacity,
				"stroke-width": stroke,
				"stroke-linecap": "round",
				"vector-effect": "non-scaling-stroke",
			}),
		);
		if (bin.top) {
			root.appendChild(
				svg("line", {
					x1: x - 1.5,
					x2: x + 1.5,
					y1: baseline - reach,
					y2: baseline - reach,
					stroke: colors.signal,
					"stroke-width": 2,
					"stroke-linecap": "round",
					"vector-effect": "non-scaling-stroke",
				}),
			);
		}
		for (let tick = 0; tick < bin.subCount; tick++) {
			const toward = index % 2 === 0 ? 1 : -1;
			const y = baseline - reach * 0.45 - tick * 1.8;
			root.appendChild(
				svg("line", {
					x1: x,
					x2: x + toward * 2.4,
					y1: y,
					y2: y + 1.6,
					stroke: color,
					"stroke-width": stroke,
					"stroke-linecap": "round",
					opacity: 0.75,
					"vector-effect": "non-scaling-stroke",
				}),
			);
		}
		if (bin.disc) {
			root.appendChild(
				svg("circle", {
					cx: x,
					cy: baseline + 3.2,
					r: 1.1,
					fill: colors.disc,
				}),
			);
		}
	});

	for (const span2 of linkSpans(thumb.bins, xAt, 1)) {
		root.appendChild(
			svg("line", {
				x1: span2.x1,
				x2: span2.x2,
				y1: baseline - 4.5,
				y2: baseline - 4.5,
				stroke: colors.link,
				"stroke-width": 1,
				"stroke-linecap": "round",
				"vector-effect": "non-scaling-stroke",
			}),
		);
	}

	return root;
}
