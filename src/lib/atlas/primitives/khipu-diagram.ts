import {
	announce,
	createChange,
	createViewport,
	css,
	definePrimitive,
	nearestInDirection,
	prepareAnnouncements,
} from "@ui-sdk/core";
import {
	type DiagramExportLabel,
	type DiagramExportOptions,
	type DiagramHandle,
	engineFor,
	mountDiagram,
} from "../canvas";
import { fetchKhipu, fetchLinks, fetchMeta, type KhipuRecord } from "../data";
import {
	type CordGeom,
	type DiagramMode,
	type DiagramModel,
	defaultMode,
	type KhipuSource,
	layoutKhipu,
} from "../diagram";
import {
	buildOverlayData,
	type LinkSource,
	OVERLAY_NAMES,
	type OverlayData,
	type OverlayName,
	overlayStateFrom,
	parseOverlays,
} from "../overlays";

const KHIPU_ID = /^KH\d{4}$/;
const MODES: readonly DiagramMode[] = ["physical", "schematic"];

export interface DiagramOptions {
	khipu?: string;
	mode?: string;
	overlays?: string;
	selected?: string;
	compact?: boolean;
	debug?: boolean;
	onModeChange?: (value: string, details: { reason: string }) => void;
	onSelectedChange?: (
		value: string | null,
		details: { reason: string },
	) => void;
	onOverlaysChange?: (value: string, details: { reason: string }) => void;
	onStatusChange?: (value: string, details: { reason: string }) => void;
}

interface DiagramState {
	id: string;
	mode: DiagramMode;
	overlays: string;
	selected: string | null;
	hovered: string | null;
	status: "idle" | "loading" | "ready" | "error";
	message: string;
	cords: number;
	knots: number;
	viewport: { x: number; y: number; zoom: number };
}

function normalizeMode(value: unknown): DiagramMode | null {
	return typeof value === "string" &&
		(MODES as readonly string[]).includes(value)
		? (value as DiagramMode)
		: null;
}

function overlayList(value: string | null | undefined): OverlayName[] {
	return parseOverlays(value);
}

function overlayString(list: readonly OverlayName[]): string {
	return OVERLAY_NAMES.filter((name) => list.includes(name)).join(",");
}

function expandCid(id: string, cid: string): string {
	return cid.includes(":") ? cid : `${id}:${cid}`;
}

function exportLabelOf(source: KhipuSource | null): DiagramExportLabel | null {
	const id = source?.id ?? "";
	if (id === "") return null;
	const meta = (
		source as unknown as { meta?: { investigator_num?: unknown } } | null
	)?.meta;
	const catalog =
		typeof meta?.investigator_num === "string" ? meta.investigator_num : "";
	return { id, catalog };
}

function emptyModel(): DiagramModel {
	return layoutKhipu({ cords: [] }, {}, "schematic");
}

function formatCordLine(geom: CordGeom, knots: number): string {
	const length =
		geom.lengthCm == null ? "unrecorded" : `${geom.lengthCm.toFixed(1)} cm`;
	const depth = geom.depth === 1 ? "attached" : `subsidiary L${geom.depth}`;
	return `${geom.path} · ${geom.kind} · ${depth} · ${length} · ${knots} knots${geom.approxX ? " · position estimated" : ""}`;
}

export interface DiagramSummary {
	id: string;
	mode: DiagramMode;
	status: DiagramState["status"];
	cords: number;
	knots: number;
	pendants: number;
	subsidiaries: number;
	tops: number;
	primaryCm: number | null;
	selected: string | null;
	overlays: OverlayName[];
	message: string;
}

export interface DiagramApi {
	load(id: string): Promise<boolean>;
	setId(id: unknown): boolean | Promise<boolean>;
	setMode(value: unknown): boolean;
	toggleMode(): boolean;
	describeCord(value?: unknown): string;
	getSummary(): DiagramSummary;
	setOverlays(value: unknown): boolean;
	toggleOverlay(name: unknown): boolean;
	setValue(value: unknown): boolean;
	focusCord(value: unknown): boolean;
	fit(): boolean;
	zoomBy(factor: unknown): boolean;
	exportPng(options?: DiagramExportOptions): Promise<Blob>;
	select(cid: unknown): boolean;
	handleKey(event: KeyboardEvent): boolean;
	cordItems(): { value: string; label: string }[];
	getModel(): DiagramModel | null;
	getRecord(): KhipuSource | null;
	viewport: ReturnType<typeof createViewport>;
	attachWorld(el: HTMLElement): () => void;
	attachInspector(el: HTMLElement): () => void;
	attachStatus(el: HTMLElement): () => void;
}

export const khipuDiagram = definePrimitive({
	name: "khipu-diagram",
	options: {
		khipu: "string",
		mode: "string",
		overlays: "string",
		selected: "string",
		compact: "boolean",
		onModeChange: "callback",
		onSelectedChange: "callback",
		onOverlaysChange: "callback",
		onStatusChange: "callback",
	},
	state: (options: DiagramOptions): DiagramState => ({
		id: typeof options.khipu === "string" ? options.khipu : "",
		mode: normalizeMode(options.mode) ?? "schematic",
		overlays: overlayString(overlayList(options.overlays ?? "diffs,links")),
		selected:
			typeof options.selected === "string" && options.selected !== ""
				? options.selected
				: null,
		hovered: null,
		status: "idle",
		message: "No khipu loaded",
		cords: 0,
		knots: 0,
		viewport: { x: 0, y: 0, zoom: 1 },
	}),
	live: ["viewport"],
	sync: (options: DiagramOptions): Partial<DiagramState> => {
		const next: Partial<DiagramState> = {};
		if (typeof options.khipu === "string") next.id = options.khipu;
		const mode = normalizeMode(options.mode);
		if (mode != null) next.mode = mode;
		if (typeof options.overlays === "string") {
			next.overlays = overlayString(overlayList(options.overlays));
		}
		next.selected =
			typeof options.selected === "string" && options.selected !== ""
				? options.selected
				: null;
		return next;
	},
	api: (context): DiagramApi => {
		prepareAnnouncements(document);
		const change = createChange(context);
		const notify = (message: string) => {
			change("message", message, { reason: "message" });
		};
		let model: DiagramModel | null = null;
		let overlaysData: OverlayData | null = null;
		let engine: DiagramHandle | null = null;
		let inspectorEl: HTMLElement | null = null;
		let statusEl: HTMLElement | null = null;
		let loadedId = "";
		let worldEl: HTMLElement | null = null;
		let palette: Record<string, string> = {};
		let record: KhipuSource | null = null;
		let links: LinkSource[] = [];
		let loadSeq = 0;
		const recordCache = new Map<
			string,
			{
				record: KhipuRecord;
				links: LinkSource[];
				palette: Record<string, string>;
			}
		>();
		const modelCache = new Map<
			string,
			{ model: DiagramModel; data: OverlayData }
		>();

		const viewport = createViewport(context, {
			key: "viewport",
			surface: () => context.element("surface"),
			minZoom: () => 0.05,
			maxZoom: () => 200,
			set: (value, details) =>
				change("viewport", value, {
					reason: details.reason,
					event: details.event,
				}),
		});

		const state = () => context.store.get();

		const setText = (el: HTMLElement | null, value: string) => {
			if (el && el.textContent !== value) el.textContent = value;
		};

		const knotsOf = (cid: string): number =>
			model ? model.knots.filter((knot) => knot.cid === cid).length : 0;

		const describe = (geom: CordGeom | null): string => {
			if (!geom)
				return "No cord focused. Use the arrow keys to walk the cords.";
			return formatCordLine(geom, knotsOf(geom.cid));
		};

		const renderInspector = () => {
			const current = state();
			const pinned =
				current.selected != null && model != null
					? (model.byCid.get(current.selected) ?? null)
					: null;
			const hovered =
				current.hovered != null && model != null
					? (model.byCid.get(current.hovered) ?? null)
					: null;
			if (pinned != null) {
				setText(inspectorEl, describe(pinned));
			} else if (hovered != null) {
				setText(inspectorEl, `Hover · ${describe(hovered)} (click to pin)`);
			} else {
				setText(
					inspectorEl,
					"Hover or click any cord, drag to pan, scroll to zoom, or use arrow keys.",
				);
			}
			setText(statusEl, current.message);
		};

		const overlaysState = () => overlayStateFrom(overlayList(state().overlays));

		const applyEngine = () => {
			if (engine == null) return;
			engine.setOverlays(overlaysState());
			engine.setSelected(state().selected);
			engine.setHovered(state().hovered);
			engine.setViewport(state().viewport);
		};

		const mountEngine = (nextModel: DiagramModel): void => {
			if (worldEl == null) return;
			engine?.destroy();
			engine = mountDiagram(worldEl, nextModel, {
				overlays: overlaysState(),
				selected: state().selected,
				compact: context.options().compact === true,
				exportLabel: exportLabelOf(record),
				onSelect: (cid) => {
					select(cid, "pointer");
				},
				onHover: (cid) => {
					if (state().hovered === cid) return;
					change("hovered", cid, { reason: "hover" });
					renderInspector();
				},
				onViewportChange: (viewport) => {
					const current = state().viewport;
					if (
						Math.abs(current.x - viewport.x) < 0.5 &&
						Math.abs(current.y - viewport.y) < 0.5 &&
						Math.abs(current.zoom - viewport.zoom) < 1e-4
					) {
						return;
					}
					change("viewport", viewport, { reason: "drag" });
				},
			});
			lastApplied = null;
			engine.setAuxiliary({
				diffByCid: overlaysData?.diffByCid,
				linkByCid: overlaysData?.linkByCid,
				spacings: overlaysData?.spacings,
			});
			applyEngine();
		};

		const rebuild = (nextMode: DiagramMode): void => {
			if (record == null) return;
			const key = `${record.id}:${nextMode}`;
			const cached = modelCache.get(key);
			if (cached != null) {
				model = cached.model;
				overlaysData = cached.data;
			} else {
				const nextModel = layoutKhipu(record, palette, nextMode);
				const nextData = buildOverlayData(record, links, nextModel);
				modelCache.delete(key);
				modelCache.set(key, { model: nextModel, data: nextData });
				if (modelCache.size > 12) {
					const oldest = modelCache.keys().next().value;
					if (oldest != null) modelCache.delete(oldest);
				}
				model = nextModel;
				overlaysData = nextData;
			}
			if (engine != null && engine.engine !== engineFor(model)) {
				mountEngine(model);
			} else {
				engine?.setAuxiliary({
					diffByCid: overlaysData.diffByCid,
					linkByCid: overlaysData.linkByCid,
					spacings: overlaysData.spacings,
				});
				engine?.setModel(model);
				engine?.setSelected(state().selected);
			}
			const fitted = engine?.fit();
			if (fitted) change("viewport", fitted, { reason: "fit" });
			engine?.setExportLabel(exportLabelOf(record));
			change("cords", model.cords.length, { reason: "load" });
			change("knots", model.knots.length, { reason: "load" });
			renderInspector();
		};

		const applyRecord = (
			nextRecord: KhipuRecord,
			scopedLinks: LinkSource[],
			nextPalette: Record<string, string>,
		): void => {
			palette = nextPalette;
			record = nextRecord;
			links = scopedLinks;
			loadedId = nextRecord.id;
			const nextMode = defaultMode(nextRecord);
			change("mode", nextMode, { reason: "load" });
			rebuild(nextMode);
			change("status", "ready", { reason: "load" });
			notify(
				`${nextRecord.id}: ${model?.cords.length ?? 0} cords, ${model?.knots.length ?? 0} knots.`,
			);
			announce(`${nextRecord.id} loaded. ${model?.cords.length ?? 0} cords.`);
			renderInspector();
		};

		const load = (rawId: string): Promise<boolean> => {
			const id = rawId.trim();
			if (!KHIPU_ID.test(id)) {
				loadSeq += 1;
				loadedId = "";
				record = null;
				model = null;
				engine?.setModel(emptyModel());
				change("status", "error", { reason: "validate-id", id });
				notify(`Invalid khipu id "${id}": expected four digits after KH.`);
				renderInspector();
				return Promise.resolve(false);
			}
			if (id === loadedId && model != null) return Promise.resolve(true);
			loadSeq += 1;
			const seq = loadSeq;
			const cached = recordCache.get(id);
			if (cached != null) {
				applyRecord(cached.record, cached.links, cached.palette);
				return Promise.resolve(true);
			}
			change("status", "loading", { reason: "load", id });
			notify(`Loading ${id}.`);
			return (async () => {
				try {
					const [meta, nextRecord, allLinks] = await Promise.all([
						fetchMeta(),
						fetchKhipu(id),
						fetchLinks(),
					]);
					if (seq !== loadSeq) return false;
					const nextPalette = meta?.palette ?? {};
					const scoped = allLinks.filter(
						(link) => link.a === nextRecord.id || link.b === nextRecord.id,
					);
					recordCache.set(nextRecord.id, {
						record: nextRecord,
						links: scoped,
						palette: nextPalette,
					});
					if (recordCache.size > 12) {
						const oldest = recordCache.keys().next().value;
						if (oldest != null) recordCache.delete(oldest);
					}
					applyRecord(nextRecord, scoped, nextPalette);
					return true;
				} catch (error) {
					if (seq !== loadSeq) return false;
					change("status", "error", { reason: "load" });
					notify(
						error instanceof Error
							? `Could not load ${id}: ${error.message}`
							: `Could not load ${id}.`,
					);
					renderInspector();
					return false;
				}
			})();
		};

		const revealCord = (cid: string) => {
			const geom = model?.byCid.get(cid);
			if (!geom) return;
			viewport.reveal(geom.anchor, { padding: 36 });
		};

		const select = (cid: string | null, reason: string): boolean => {
			if (cid === state().selected) {
				renderInspector();
				return true;
			}
			if (!change("selected", cid, { reason })) return false;
			engine?.setSelected(cid);
			const geom = cid != null ? (model?.byCid.get(cid) ?? null) : null;
			announce(describe(geom));
			if (geom) revealCord(geom.cid);
			renderInspector();
			return true;
		};

		const resolveCid = (raw: unknown): string => {
			if (typeof raw !== "string" || raw.trim() === "") {
				notify("A cord id is required, like p7 or KH0002:p7.");
				throw new Error("Expected a cord id like p7.");
			}
			const cid = expandCid(state().id, raw.trim());
			if (model == null || !model.byCid.has(cid)) {
				notify(`Unknown cord "${raw}".`);
				throw new Error(
					`Unknown cord "${raw}" in ${state().id || "this khipu"}.`,
				);
			}
			return cid;
		};

		const setMode = (value: unknown): boolean => {
			const next = normalizeMode(value);
			if (next == null) {
				notify(`Unknown mode "${String(value)}": use physical or schematic.`);
				renderInspector();
				return false;
			}
			if (next === state().mode) return true;
			if (!change("mode", next, { reason: "set-mode" })) return false;
			rebuild(next);
			announce(`Layout: ${next}.`);
			return true;
		};

		const setOverlays = (value: unknown): boolean => {
			const list = Array.isArray(value)
				? value
				: typeof value === "string"
					? value.split(",")
					: null;
			if (list == null) {
				notify(
					"setOverlays expects a comma list or an array of overlay names.",
				);
				return false;
			}
			const tokens = list.map((entry) => String(entry).trim()).filter(Boolean);
			const unknown = tokens.filter(
				(entry) => !(OVERLAY_NAMES as readonly string[]).includes(entry),
			);
			if (unknown.length > 0) {
				notify(`Unknown overlay "${unknown[0]}".`);
				renderInspector();
				return false;
			}
			const next = overlayString(tokens as OverlayName[]);
			if (!change("overlays", next, { reason: "set-overlays" })) return false;
			engine?.setOverlays(overlaysState());
			return true;
		};

		const toggleOverlay = (name: unknown): boolean => {
			if (
				typeof name !== "string" ||
				!(OVERLAY_NAMES as readonly string[]).includes(name)
			) {
				notify(`Unknown overlay "${String(name)}".`);
				renderInspector();
				return false;
			}
			const current = overlayList(state().overlays);
			const target = name as OverlayName;
			const next = current.includes(target)
				? current.filter((entry) => entry !== target)
				: [...current, target];
			return setOverlays(next);
		};

		const fit = (): boolean => {
			const fitted = engine?.fit();
			if (!fitted) return false;
			change("viewport", fitted, { reason: "fit" });
			announce("Fitted to view.");
			return true;
		};

		const zoomBy = (factor: unknown): boolean => {
			const value = typeof factor === "number" ? factor : Number(factor);
			if (!Number.isFinite(value) || value <= 0) {
				notify("zoomBy expects a positive factor.");
				renderInspector();
				return false;
			}
			return viewport.zoomBy(value);
		};

		const siblingsOf = (geom: CordGeom | null): CordGeom[] => {
			if (model == null) return [];
			if (geom == null || geom.parent == null) return model.attached;
			return model.childrenOf.get(geom.parent) ?? [];
		};

		const moveTo = (cid: string | undefined | null): boolean => {
			if (cid == null) return false;
			return select(cid, "keyboard");
		};

		const spatial = (
			geom: CordGeom | null,
			direction: [number, number],
		): boolean => {
			if (model == null) return false;
			const from = geom?.anchor ?? {
				left: model.bbox.left,
				top: 0,
				right: model.bbox.left,
				bottom: 0,
			};
			const candidates = model.cords
				.filter((entry) => entry.cid !== geom?.cid)
				.map((entry) => ({ key: entry.cid, rect: entry.anchor }));
			return moveTo(nearestInDirection(from, candidates, direction));
		};

		const jumpGroup = (delta: number): boolean => {
			if (model == null || model.groups.length === 0) return false;
			const currentGroup = model.groups.findIndex((group) =>
				state().selected != null && model
					? (model.byCid.get(state().selected as string)?.group ?? "") ===
						group.gid
					: false,
			);
			const index = Math.min(
				model.groups.length - 1,
				Math.max(0, (currentGroup < 0 ? 0 : currentGroup) + delta),
			);
			const group = model.groups[index];
			const first = model.cords.find((entry) => entry.group === group.gid);
			return moveTo(first?.cid);
		};

		const cycleSibling = (geom: CordGeom | null, delta: number): boolean => {
			const list = siblingsOf(geom);
			if (list.length === 0) return false;
			const index = geom
				? list.findIndex((entry) => entry.cid === geom.cid)
				: -1;
			const next = list[(index + delta + list.length) % list.length];
			return moveTo(next?.cid);
		};

		const handleKey = (event: KeyboardEvent): boolean => {
			if (event.metaKey || event.ctrlKey || event.altKey) {
				if (event.key === "0") return fit();
				if (event.key === "+" || event.key === "=") return zoomBy(1.25);
				if (event.key === "-") return zoomBy(0.8);
				return false;
			}
			const current =
				state().selected != null
					? (model?.byCid.get(state().selected as string) ?? null)
					: null;
			switch (event.key) {
				case "ArrowRight":
					return cycleSibling(current, 1) || spatial(current, [1, 0]);
				case "ArrowLeft":
					return cycleSibling(current, -1) || spatial(current, [-1, 0]);
				case "ArrowDown": {
					const children = current
						? (model?.childrenOf.get(current.cid) ?? [])
						: [];
					return children.length > 0
						? moveTo(children[0]?.cid)
						: spatial(current, [0, 1]);
				}
				case "ArrowUp":
					return moveTo(current?.parent) || spatial(current, [0, -1]);
				case "Home":
					return moveTo(siblingsOf(current)[0]?.cid);
				case "End": {
					const list = siblingsOf(current);
					return moveTo(list[list.length - 1]?.cid);
				}
				case "PageDown":
					return jumpGroup(1);
				case "PageUp":
					return jumpGroup(-1);
				case "Enter":
				case " ":
					return current != null ? select(current.cid, "keyboard") : false;
				case "Escape":
					return select(null, "keyboard");
				case "m":
					return setMode(
						state().mode === "physical" ? "schematic" : "physical",
					);
				case "+":
				case "=":
					return zoomBy(1.25);
				case "-":
					return zoomBy(0.8);
				case "0":
					return fit();
				case "f":
					return fit();
				default:
					return false;
			}
		};

		const cordItems = () =>
			model == null
				? []
				: model.cords.map((geom) => ({
						value: geom.cid,
						label: `${geom.path} (${geom.kind})`,
					}));

		const setValue = (value: unknown): boolean => {
			const cid = resolveCid(value);
			return select(cid, "set-value");
		};

		const focusCord = (value: unknown): boolean => {
			const cid = resolveCid(value);
			const ok = select(cid, "focus-cord");
			if (ok) revealCord(cid);
			return ok;
		};

		const toggleMode = (): boolean =>
			setMode(state().mode === "physical" ? "schematic" : "physical");

		const describeCord = (value?: unknown): string => {
			let cid: string | null = state().selected;
			if (value != null && value !== "") {
				const candidate = expandCid(state().id, String(value).trim());
				cid = model?.byCid.has(candidate) ? candidate : null;
			}
			const geom = cid != null ? (model?.byCid.get(cid) ?? null) : null;
			return describe(geom);
		};

		const getSummary = (): DiagramSummary => {
			const current = state();
			return {
				id: current.id,
				mode: current.mode,
				status: current.status,
				cords: current.cords,
				knots: current.knots,
				pendants: model?.stats.pendants ?? 0,
				subsidiaries: model?.stats.subsidiaries ?? 0,
				tops: model?.stats.tops ?? 0,
				primaryCm: model?.primary.lengthCm ?? null,
				selected: current.selected,
				overlays: overlayList(current.overlays),
				message: current.message,
			};
		};

		context.onOptions((options) => {
			const id = typeof options.khipu === "string" ? options.khipu.trim() : "";
			if (id !== "" && id !== loadedId) void load(id);
		});

		let lastApplied: {
			overlays: string;
			selected: string | null;
			hovered: string | null;
			viewport: DiagramState["viewport"];
		} | null = null;

		context.store.subscribe(() => {
			const current = context.store.get();
			if (engine != null) {
				const previous = lastApplied;
				if (previous == null || previous.overlays !== current.overlays) {
					engine.setOverlays(overlayStateFrom(overlayList(current.overlays)));
				}
				if (previous == null || previous.selected !== current.selected) {
					engine.setSelected(current.selected);
				}
				if (previous == null || previous.hovered !== current.hovered) {
					engine.setHovered(current.hovered);
				}
				if (
					previous == null ||
					previous.viewport.x !== current.viewport.x ||
					previous.viewport.y !== current.viewport.y ||
					previous.viewport.zoom !== current.viewport.zoom
				) {
					engine.setViewport(current.viewport);
				}
				lastApplied = {
					overlays: current.overlays,
					selected: current.selected,
					hovered: current.hovered,
					viewport: current.viewport,
				};
			}
			renderInspector();
		});

		return {
			load,
			setId: (id: unknown) => {
				if (typeof id !== "string") {
					notify("setId expects a string like KH0002.");
					return false;
				}
				change("id", id, { reason: "set-id" });
				return load(id);
			},
			// #region-methods
			attachWorld: (el: HTMLElement) => {
				worldEl = el;
				mountEngine(model ?? emptyModel());
				engine?.fit();
				return () => {
					engine?.destroy();
					engine = null;
					worldEl = null;
					lastApplied = null;
				};
			},
			attachInspector: (el: HTMLElement) => {
				inspectorEl = el;
				renderInspector();
				return () => {
					inspectorEl = null;
				};
			},
			attachStatus: (el: HTMLElement) => {
				statusEl = el;
				renderInspector();
				return () => {
					statusEl = null;
				};
			},
			setMode,
			toggleMode,
			describeCord,
			getSummary,
			setOverlays,
			toggleOverlay,
			setValue,
			focusCord,
			fit,
			zoomBy,
			exportPng: (options?: DiagramExportOptions) =>
				engine == null
					? Promise.reject(new Error("The diagram is not mounted."))
					: engine.exportPng(options),
			select: (cid: unknown) =>
				select(
					typeof cid === "string" ? expandCid(state().id, cid) : null,
					"imperative",
				),
			handleKey,
			cordItems,
			viewport,
			getModel: () => model,
			getRecord: () => record,
		};
	},
	agent: {
		actions: [
			"setMode",
			"setOverlays",
			"toggleOverlay",
			"setValue",
			"focusCord",
			"fit",
			"zoomBy",
			"exportPng",
		],
		items: (api) => api.cordItems(),
	},
	slots: (slot) => ({
		root: slot({
			attrs: (state) => ({
				tabindex: "0",
				"data-status": state.status,
				"data-mode": state.mode,
				"data-cords": String(state.cords),
				"data-overlays": state.overlays,
			}),
			on: {
				keydown: (event, { api }) => {
					if (event.defaultPrevented) return;
					if (api.handleKey(event)) event.preventDefault();
				},
			},
			bind: (_el, part) => {
				const id = part.store.get().id;
				if (id !== "" && part.store.get().status === "idle") {
					void part.api.load(id);
				}
			},
		}),
		surface: slot({
			attrs: () => ({
				style: css({
					position: "relative",
					display: "block",
					width: "100%",
					height: "100%",
					overflow: "hidden",
					"touch-action": "none",
					"user-select": "none",
					"-webkit-user-select": "none",
					cursor: "grab",
				}),
			}),
			on: {
				wheel: (event, { api }) => {
					api.viewport.wheel(event);
				},
			},
		}),
		world: slot({
			attrs: () => ({
				style: css({ position: "absolute", inset: "0", display: "block" }),
			}),
			bind: (el, part) => part.api.attachWorld(el),
		}),
		inspector: slot({
			attrs: () => ({
				style: css({
					display: "block",
					"font-family": "var(--font-mono, ui-monospace, monospace)",
					"font-size": "0.75rem",
					"line-height": "1.4",
				}),
			}),
			bind: (el, part) => part.api.attachInspector(el),
		}),
		status: slot({
			role: "status",
			attrs: () => ({
				style: css({
					display: "block",
					"font-size": "0.75rem",
					opacity: "0.72",
				}),
			}),
			bind: (el, part) => part.api.attachStatus(el),
		}),
	}),
});

export type KhipuDiagramPrimitive = typeof khipuDiagram;
