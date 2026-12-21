import type { LeadExtras } from "@/shared/lib/agents/launch-extras";

// Object identity is the ownership boundary. Neither a run ID nor saved layout
// data can reconstruct it. Only the server and explicit launch share the key.
export interface Leader {
	readonly runId: string;
	readonly agentId: string;
	readonly projectPath: string;
	readonly assistant?: boolean;
	readonly revealed?: boolean;
}
export type LeadLaunch = LeadExtras & {
	attach: (runId: string, projectPath: string) => Leader | undefined;
	cancel: () => void;
};

interface Reservation {
	assistant: boolean;
	leader: Leader | null;
	retired: Set<string>;
}
const callers = new Map<string, Reservation>();
const runs = new Map<string, Leader>();
const listeners = new Set<() => void>();
let revision = 0;
export function leadershipChanged() {
	revision++;
	for (const listener of listeners) listener();
}
export const leadershipVersion = () => revision;
export function subscribeLeadership(listener: () => void) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

export function reserveLeader(key: string, agentId: string, assistant = false, revealed = false) {
	if (!key || callers.has(key)) throw new Error("Ambiguous launch.");
	if (assistant && [...callers.values()].some((held) => held.assistant))
		throw new Error("An assistant is already running.");
	const slot: Reservation = { assistant, leader: null, retired: new Set() };
	callers.set(key, slot);
	let pending = true;
	return {
		bind(runId: string, projectPath: string) {
			if (!pending || callers.get(key) !== slot) return;
			pending = false;
			if (!runId || slot.retired.has(runId) || runs.has(runId)) {
				callers.delete(key);
				revokeLeader(runId);
				return;
			}
			const leader = { runId, agentId, projectPath, assistant, revealed };
			slot.retired.clear();
			slot.leader = leader;
			runs.set(runId, leader);
			leadershipChanged();
			return leader;
		},
		cancel() {
			if (pending && callers.get(key) === slot) callers.delete(key);
			pending = false;
		},
	};
}

export const callerFor = (key: string) => callers.get(key)?.leader;
export const leaderFor = (runId: string) => runs.get(runId);
export const liveLeaders = () => [...runs.values()];
export const isHiddenAssistant = (runId: string) => {
	const leader = runs.get(runId);
	return leader?.assistant === true && !leader.revealed;
};
export const isCurrentLeader = (leader: Leader) => runs.get(leader.runId) === leader;

interface ListedPanel {
	runId: string;
	kind: string;
	sourceId: string;
	projectPath: string;
	exited: boolean;
	swarmRole?: string;
}

export function matchingPanel<T extends ListedPanel>(panels: readonly T[], leader: Leader) {
	const matches = panels.filter((panel) => panel.runId === leader.runId);
	const panel = matches[0];
	if (
		matches.length === 1 &&
		!panel.exited &&
		panel.kind === "agent" &&
		panel.sourceId === leader.agentId &&
		panel.projectPath === leader.projectPath &&
		panel.swarmRole === "leader"
	)
		return panel;
}

// A missing or ambiguous listing invalidates authority even if a later list
// contains a similarly named session. Never reattach from persisted hints.
export function reconcileLeaders(panels: readonly ListedPanel[]) {
	for (const leader of runs.values()) {
		if (!matchingPanel(panels, leader)) revokeLeader(leader.runId);
	}
}

export function revokeLeader(runId: string) {
	// An exit may precede the launcher's first listing and bind.
	for (const slot of callers.values()) if (!slot.leader) slot.retired.add(runId);
	if (!runs.delete(runId)) return;
	for (const [key, { leader }] of callers) if (leader?.runId === runId) callers.delete(key);
	leadershipChanged();
}
export function clearLeaders() {
	callers.clear();
	runs.clear();
	leadershipChanged();
}
