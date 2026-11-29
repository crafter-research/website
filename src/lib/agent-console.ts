import "@ui-sdk/web/drawer";
import "@ui-sdk/web/select";
import { DOMAIN_TOOLS } from "./atlas/webmcp-tools";
import { getAgent, runDomainTool, startWebMcp, webMcpStatus } from "./webmcp";

interface ConsoleHandle {
	open(): void;
	close(): void;
	destroy(): void;
}

type DrawerElement = HTMLElement & { open?: boolean; side?: string };
type SelectElement = HTMLElement & {
	items?: { value: string; label: string }[];
	value?: string | null;
};

let instance: ConsoleHandle | null = null;

function section(title: string): { root: HTMLElement; body: HTMLElement } {
	const root = document.createElement("section");
	root.className = "atl-agent__section";
	const head = document.createElement("h3");
	head.textContent = title;
	head.style.margin = "0 0 0.35rem";
	head.style.fontSize = "0.78rem";
	head.style.letterSpacing = "0.06em";
	head.style.textTransform = "uppercase";
	head.style.opacity = "0.7";
	const body = document.createElement("div");
	body.style.display = "grid";
	body.style.gap = "0.35rem";
	body.style.fontSize = "0.78rem";
	root.append(head, body);
	return { root, body };
}

function line(text: string, tone?: "muted" | "warn" | "ok"): HTMLElement {
	const node = document.createElement("p");
	node.textContent = text;
	node.style.margin = "0";
	if (tone === "muted") node.style.opacity = "0.7";
	if (tone === "warn") node.style.color = "var(--atl-disc, #e07a68)";
	if (tone === "ok") node.style.color = "var(--atl-signal, #9fd7c0)";
	return node;
}

export function mountAgentConsole(host: HTMLElement): ConsoleHandle {
	if (instance != null) return instance;
	const drawer = document.createElement("ui-drawer") as DrawerElement;
	drawer.setAttribute("side", "right");
	drawer.setAttribute("data-agent-hidden", "");
	const backdrop = document.createElement("ui-drawer-backdrop");
	backdrop.setAttribute("hidden", "");
	const content = document.createElement("ui-drawer-content");
	content.setAttribute("hidden", "");
	const title = document.createElement("ui-drawer-title");
	title.textContent = "Agent console";
	const description = document.createElement("ui-drawer-description");
	description.textContent =
		"Live view of this page through WebMCP: the components an agent sees, the read-only domain tools, and every change with its source.";

	const statusSection = section("WebMCP");
	const toolsSection = section("Tools");
	const snapshotSection = section("Page snapshot");
	const logSection = section("Change log");
	const runnerSection = section("Read-only tool runner");

	const statusBody = statusSection.body;
	const toolsBody = toolsSection.body;
	const snapshotBody = snapshotSection.body;
	const logBody = logSection.body;
	const runnerBody = runnerSection.body;

	const select = document.createElement("ui-select") as SelectElement;
	select.setAttribute("aria-label", "Domain tool");
	select.items = DOMAIN_TOOLS.map((tool) => ({
		value: tool.name,
		label: tool.name,
	}));
	const selectLabel = document.createElement("ui-select-label");
	selectLabel.textContent = "Tool";
	const trigger = document.createElement("ui-select-trigger");
	const triggerButton = document.createElement("button");
	triggerButton.type = "button";
	const value = document.createElement("ui-select-value");
	value.textContent = "Choose a tool";
	triggerButton.appendChild(value);
	trigger.appendChild(triggerButton);
	const selectContent = document.createElement("ui-select-content");
	selectContent.setAttribute("hidden", "");
	select.append(selectLabel, trigger, selectContent);

	const argsLabel = document.createElement("label");
	argsLabel.textContent = "Arguments (JSON)";
	argsLabel.style.display = "grid";
	argsLabel.style.gap = "0.25rem";
	const textarea = document.createElement("textarea");
	textarea.rows = 3;
	textarea.value = "{}";
	textarea.setAttribute("aria-label", "Tool arguments as JSON");
	textarea.style.fontFamily = "var(--font-mono, ui-monospace, monospace)";
	textarea.style.fontSize = "0.75rem";
	argsLabel.appendChild(textarea);

	const run = document.createElement("button");
	run.type = "button";
	run.textContent = "Run read-only tool";
	const output = document.createElement("pre");
	output.style.margin = "0";
	output.style.whiteSpace = "pre-wrap";
	output.style.fontSize = "0.72rem";
	output.style.maxHeight = "12rem";
	output.style.overflow = "auto";
	output.textContent = "";
	runnerBody.append(select, argsLabel, run, output);

	const close = document.createElement("ui-drawer-close");
	const closeButton = document.createElement("button");
	closeButton.textContent = "Close";
	close.appendChild(closeButton);

	content.append(
		title,
		description,
		statusSection.root,
		toolsSection.root,
		snapshotSection.root,
		logSection.root,
		runnerSection.root,
		close,
	);
	drawer.append(backdrop, content);
	host.appendChild(drawer);

	const log: string[] = [];

	const renderStatus = () => {
		const status = webMcpStatus();
		statusBody.textContent = "";
		statusBody.appendChild(
			line(
				status.supported
					? "This browser exposes document.modelContext."
					: "This browser has no WebMCP bridge; the console still inspects the page locally.",
				status.supported ? "ok" : "muted",
			),
		);
		statusBody.appendChild(
			line(
				`Bridge: ${status.started ? "started" : "idle"} · ${status.registered.length} registered domain tools`,
				"muted",
			),
		);
		if (status.failures.length > 0) {
			statusBody.appendChild(
				line(`Refused: ${status.failures.join(", ")}`, "warn"),
			);
		}
		toolsBody.textContent = "";
		for (const tool of DOMAIN_TOOLS) {
			toolsBody.appendChild(
				line(
					`${tool.name} · read-only · untrusted content · ${status.registered.includes(tool.name) ? "registered" : "not registered"}`,
					"muted",
				),
			);
		}
		for (const name of status.agentTools) {
			toolsBody.appendChild(line(`${name} · UI bridge`, "muted"));
		}
	};

	const renderSnapshot = () => {
		const agent = getAgent();
		snapshotBody.textContent = "";
		if (agent == null) {
			snapshotBody.appendChild(
				line("The agent bridge is not running yet.", "muted"),
			);
			return;
		}
		const components = agent.snapshot();
		if (components.length === 0) {
			snapshotBody.appendChild(
				line("No components expose an agent surface yet.", "muted"),
			);
			return;
		}
		for (const component of components.slice(0, 40)) {
			const value = "value" in component ? ` · ${String(component.value)}` : "";
			snapshotBody.appendChild(
				line(
					`${component.component} ${component.label ?? component.ref}${value}`,
					"muted",
				),
			);
		}
	};

	const renderLog = () => {
		logBody.textContent = "";
		if (log.length === 0) {
			logBody.appendChild(line("No changes yet.", "muted"));
			return;
		}
		for (const entry of log.slice(-12).reverse())
			logBody.appendChild(line(entry, "muted"));
	};

	run.addEventListener("click", () => {
		const tool = typeof select.value === "string" ? select.value : "";
		if (tool === "") {
			output.textContent = "Choose a tool first.";
			return;
		}
		let args: unknown = {};
		try {
			args = JSON.parse(textarea.value || "{}");
		} catch (error) {
			output.textContent =
				error instanceof Error ? error.message : "Invalid JSON.";
			return;
		}
		output.textContent = "Running…";
		runDomainTool(tool, args).then(
			(result) => {
				output.textContent = JSON.stringify(result, null, 2);
			},
			(error: unknown) => {
				output.textContent =
					error instanceof Error ? error.message : "Tool failed.";
			},
		);
	});

	const subscribe = () => {
		const agent = getAgent();
		if (agent == null) return () => {};
		return agent.subscribe((change) => {
			const source =
				typeof change.source === "string" ? change.source : "person";
			log.push(
				`${source} · ${change.component} ${change.key} → ${String(change.value)}`,
			);
			renderLog();
			renderSnapshot();
		});
	};

	let unsubscribe: () => void = () => {};

	const open = () => {
		startWebMcp();
		unsubscribe();
		unsubscribe = subscribe();
		renderStatus();
		renderSnapshot();
		renderLog();
		drawer.open = true;
	};

	const handle: ConsoleHandle = {
		open,
		close: () => {
			drawer.open = false;
		},
		destroy: () => {
			unsubscribe();
			drawer.remove();
			instance = null;
		},
	};
	instance = handle;
	renderStatus();
	return handle;
}

export function openAgentConsole(host?: HTMLElement): void {
	if (instance != null) {
		instance.open();
		return;
	}
	const target = host ?? document.body;
	mountAgentConsole(target).open();
}
