import { dangerousParts } from "../assistant/safety/dangerous-text";
import type { SwarmWorker } from "./swarm-plan";

export const APPROVAL_TIMEOUT_MS = 120_000;

const ALLOWED_KEY = "lazify-swarm-allowed-projects";

export type Approval = "approved" | "declined" | "timed out";

export type ApprovalRequest =
	| {
			kind: "start";
			projectPath: string;
			projectName: string;
			operation: string;
			objective: string;
			agentLabel: string;
			accountLabel?: string;
			reportsCompletion: boolean;
			workers: (SwarmWorker & { agentLabel?: string; accountLabel?: string })[];
	  }
	| { kind: "message"; projectPath: string; projectName: string; workerName: string; message: string }
	| { kind: "app"; projectPath: string; projectName: string; message: string };

export interface PendingApproval {
	id: string;
	request: ApprovalRequest;
}

interface Waiting extends PendingApproval {
	settle: (answer: Approval) => void;
}

let waiting: Waiting[] = [];
let pending: PendingApproval[] = [];
const listeners = new Set<() => void>();

function publish() {
	pending = waiting.map(({ id, request }) => ({ id, request }));
	for (const listener of listeners) listener();
}

export const subscribeApprovals = (listener: () => void) => {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
};

export const pendingApprovals = () => pending;

export function allowedProjects(): string[] {
	try {
		const stored: unknown = JSON.parse(localStorage.getItem(ALLOWED_KEY) ?? "[]");
		return Array.isArray(stored) ? stored.filter((path): path is string => typeof path === "string") : [];
	} catch {
		return [];
	}
}

const allowedListeners = new Set<() => void>();
let allowedSnapshot = allowedProjects();

export function setProjectAllowed(projectPath: string, allowed: boolean) {
	const rest = allowedProjects().filter((path) => path !== projectPath);
	const next = allowed ? [...rest, projectPath] : rest;
	try {
		localStorage.setItem(ALLOWED_KEY, JSON.stringify(next));
	} catch {}
	allowedSnapshot = next;
	for (const listener of allowedListeners) listener();
}

export const allowedSnapshotNow = () => allowedSnapshot;
export const subscribeAllowed = (listener: () => void) => {
	allowedListeners.add(listener);
	return () => {
		allowedListeners.delete(listener);
	};
};

/** Waits for the user to answer in the Lazify window. Projects the user allowed skip the question, and only they do. */
export function requestApproval(
	request: ApprovalRequest,
	timeoutMs = APPROVAL_TIMEOUT_MS,
	alwaysAsk = false,
): Promise<Approval> {
	if (!alwaysAsk && allowedProjects().includes(request.projectPath)) return Promise.resolve("approved");

	return new Promise((resolve) => {
		const id = crypto.randomUUID();
		const settle = (answer: Approval) => {
			clearTimeout(timer);
			waiting = waiting.filter((entry) => entry.id !== id);
			publish();
			resolve(answer);
		};
		const timer = setTimeout(() => settle("timed out"), timeoutMs);
		waiting = [...waiting, { id, request, settle }];
		publish();
	});
}

/**
 * The assistant's own start, send and task actions are pre-approved, unless the
 * text they carry looks destructive: then the user is asked, even for a project
 * they marked allowed. The check is a list of patterns, not a guarantee.
 */
export function requestAssistantApproval(
	leader: { assistant?: boolean },
	request: ApprovalRequest,
	carried = "",
): Promise<Approval> {
	const danger = dangerousParts(carried);
	if (danger.length && request.kind === "app")
		return requestApproval(
			{ ...request, message: `Looks destructive (${danger.join(", ")}). ${request.message}` },
			APPROVAL_TIMEOUT_MS,
			true,
		);
	return leader.assistant ? Promise.resolve("approved") : requestApproval(request);
}

export function answerApproval(id: string, answer: "approved" | "declined") {
	waiting.find((entry) => entry.id === id)?.settle(answer);
}

/** Declines everything still waiting, as when the server stops. */
export function declineAllApprovals() {
	for (const entry of [...waiting]) entry.settle("declined");
}
