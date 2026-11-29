import {
	type AgentAction,
	createAgent,
	registerTools,
} from "@ui-sdk/web/agent";
import {
	DOMAIN_TOOLS,
	type DomainTool,
	findDomainTool,
	toolNames,
} from "./atlas/webmcp-tools";

const SAFE_ACTIONS: ReadonlySet<string> = new Set([
	"setValue",
	"setQuery",
	"setChecked",
	"setOpen",
	"setPressed",
	"clear",
	"setPage",
	"setMode",
	"setOverlays",
	"toggleOverlay",
	"focusCord",
	"fit",
	"zoomBy",
	"setView",
	"setSort",
	"setFilter",
	"clearFilters",
	"setPair",
	"swap",
	"focusPair",
	"setType",
	"setKhipu",
]);

export function allowStep(step: AgentAction): boolean {
	if (step == null || typeof step.action !== "string") return false;
	if (typeof step.confirm === "string" && step.confirm !== "") return false;
	if (step.action === "press") return false;
	return SAFE_ACTIONS.has(step.action);
}

export type Agent = ReturnType<typeof createAgent>;

interface ModelContext {
	registerTool?: (tool: unknown, options?: { signal?: AbortSignal }) => unknown;
}

function modelContext(): ModelContext | null {
	if (typeof document === "undefined") return null;
	const context = (document as Document & { modelContext?: ModelContext })
		.modelContext;
	return context ?? null;
}

function isDev(): boolean {
	const meta = import.meta as ImportMeta & { env?: { DEV?: boolean } };
	return meta.env?.DEV === true;
}

function isIgnorable(error: unknown): boolean {
	if (error == null || typeof error !== "object") return false;
	const name = (error as { name?: string }).name;
	return name === "NotAllowedError" || name === "AbortError";
}

function registration(tool: DomainTool) {
	return {
		name: tool.name,
		description: tool.description,
		inputSchema: tool.inputSchema,
		annotations: tool.annotations,
		async execute(args: unknown) {
			return tool.run(args);
		},
	};
}

let agent: Agent | null = null;
let started = false;
let controller: AbortController | null = null;
let registered: string[] = [];
const failures: string[] = [];

export interface WebMcpStatus {
	supported: boolean;
	started: boolean;
	domainTools: string[];
	registered: string[];
	failures: string[];
	agentTools: string[];
}

export function startWebMcp(): Agent | null {
	if (typeof document === "undefined") return null;
	if (started) return agent;
	started = true;
	agent = createAgent({ allow: allowStep });
	try {
		registerTools(agent, { allow: allowStep });
	} catch (error) {
		if (!isIgnorable(error)) failures.push("registerTools");
	}
	const context = modelContext();
	if (context != null && typeof context.registerTool === "function") {
		controller = new AbortController();
		for (const tool of DOMAIN_TOOLS) {
			try {
				const result = context.registerTool(registration(tool), {
					signal: controller.signal,
				});
				if (
					result != null &&
					typeof (result as Promise<unknown>).catch === "function"
				) {
					(result as Promise<unknown>).catch((error: unknown) => {
						if (!isIgnorable(error)) failures.push(tool.name);
					});
				}
				registered.push(tool.name);
			} catch (error) {
				if (!isIgnorable(error)) failures.push(tool.name);
			}
		}
	}
	if (isDev() && typeof window !== "undefined") {
		(window as Window & { crafterAgent?: Agent }).crafterAgent = agent;
	}
	return agent;
}

export function getAgent(): Agent | null {
	return agent;
}

export function webMcpStatus(): WebMcpStatus {
	const context = modelContext();
	return {
		supported: context != null && typeof context.registerTool === "function",
		started,
		domainTools: toolNames(),
		registered: [...registered],
		failures: [...failures],
		agentTools: agent != null ? agent.tools.map((tool) => tool.name) : [],
	};
}

export async function runDomainTool(
	name: string,
	args: unknown,
): Promise<unknown> {
	const tool = findDomainTool(name);
	if (tool == null) throw new Error(`Unknown tool "${name}".`);
	return tool.run(args);
}

export function stopWebMcp(): void {
	controller?.abort();
	controller = null;
	registered = [];
	agent = null;
	started = false;
}
