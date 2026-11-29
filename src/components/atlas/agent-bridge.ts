import { getAgent, startWebMcp } from "../../lib/webmcp";

type AtlasAgent = NonNullable<ReturnType<typeof startWebMcp>>;

interface ApiCarrier extends HTMLElement {
	api?: Record<string, unknown>;
}

interface Target {
	agent: AtlasAgent;
	component: string;
	ref: string;
}

let target: Target | null = null;

function liveAgent(): AtlasAgent | null {
	return getAgent() ?? startWebMcp();
}

function callDirect(
	component: string,
	action: string,
	args: unknown[],
): boolean {
	const element = document.querySelector<ApiCarrier>(component);
	const method = element?.api?.[action];
	if (typeof method !== "function") return false;
	try {
		(method as (...values: unknown[]) => unknown).apply(element?.api, args);
	} catch {
		// A rejected value is the component's answer; do not retry through the agent.
	}
	return true;
}

function refOf(agent: AtlasAgent, component: string): string | null {
	for (const entry of agent.snapshot()) {
		if (entry.component === component && typeof entry.ref === "string") {
			return entry.ref;
		}
	}
	return null;
}

function resolve(agent: AtlasAgent, component: string): string | null {
	if (
		target != null &&
		target.agent === agent &&
		target.component === component
	) {
		return target.ref;
	}
	const ref = refOf(agent, component);
	if (ref != null) target = { agent, component, ref };
	return ref;
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function runAtlasAction(
	component: string,
	action: string,
	args: unknown[] = [],
): Promise<boolean> {
	if (callDirect(component, action, args)) return true;
	const agent = liveAgent();
	if (agent == null) return false;
	for (let attempt = 0; attempt < 2; attempt += 1) {
		const ref = resolve(agent, component);
		if (ref == null) {
			await pause(60);
			continue;
		}
		try {
			const result = await agent.act({
				steps: [{ ref, action, args }],
			});
			if (result.ok) return true;
		} catch {
			// The component may have remounted; look it up again once.
		}
		target = null;
		await pause(60);
	}
	return false;
}
