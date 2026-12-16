import { atom, useAtom, useStore } from "jotai";
import { useCallback, useEffect, useRef } from "react";

import { sendWorkerInput } from "@/features/agents/lib/swarm/swarm-input";
import {
	isCurrentLeader,
	matchingPanel,
	reconcileLeaders,
	revokeLeader,
	type LeadLaunch,
} from "@/features/agents/lib/swarm/swarm-leaders";
import type { WorkerReady } from "@/features/agents/lib/swarm/swarm-plan";
import { trackedSwarm } from "@/features/agents/lib/swarm/swarm-runs";
import type { AgentDescriptor } from "@/shared/lib/agents/agent-registry";
import { scriptLabel } from "@/shared/lib/environment/sub-projects";
import { isRestarting, onRunReplaced } from "@/shared/terminal";
import { overflowScreens, readingShape, routineWork } from "@/shared/terminal/terminal-pool";

import { useLeadership } from "../components/swarm/LeaderContact";
import {
	loadWallLayout,
	nextWallOrder,
	panelWorkspaceId,
	pruneLayout,
	reconcileSelection,
	registerSession,
	renameSession,
	saveWallLayout,
	type MonitorWorkspace,
	type MonitorWallLayout,
} from "./monitor-session-registry";
import { planTidyUp } from "./tidy-monitor-wall";

export type MonitorPanelSize = "default" | "wide" | "tall" | "large";

export interface MonitorPanelDimensions {
	width: number;
	height: number;
	updatedAt?: number;
}

export const MONITOR_PANEL_SIZES: MonitorPanelSize[] = ["default", "wide", "tall", "large"];

export type MonitorColumns = "auto" | 1 | 2 | 3;

export const MONITOR_COLUMN_CHOICES: MonitorColumns[] = ["auto", 1, 2, 3];

export interface MonitorPanel {
	id: string;
	runId: string;
	projectPath: string;
	projectName: string;

	kind: "agent" | "script";

	sourceId: string;

	label: string;

	title?: string;

	displayName: string;

	exited: boolean;

	size: MonitorPanelSize;

	dimensions?: MonitorPanelDimensions;

	workspaceId?: string;
	swarmRole?: "leader" | "worker";
}

const layoutAtom = atom<MonitorWallLayout>(loadWallLayout());
const panelsAtom = atom<MonitorPanel[]>([]);
// The page and SwarmBridge can list concurrently against the same wall.
const listingVersionAtom = atom(0);

function toPanel(
	session: { runId: string; scriptName: string; projectPath: string; projectName: string },
	agents: AgentDescriptor[],
	size: MonitorPanelSize,
	title: string | undefined,
	dimensions: MonitorPanelDimensions | undefined,
	workspaceId: string | undefined,
	swarmRole: MonitorPanel["swarmRole"],
): MonitorPanel {
	const agent = agents.find((candidate) => candidate.label === session.scriptName);

	return {
		id: session.runId,
		runId: session.runId,
		projectPath: session.projectPath,
		projectName: session.projectName,
		kind: agent ? "agent" : "script",
		sourceId: agent ? agent.id : session.scriptName,
		label: scriptLabel(session.scriptName),
		title,
		displayName: title?.trim() || session.scriptName,

		exited: false,
		size,
		dimensions,
		workspaceId,
		swarmRole,
	};
}

export function useMonitorPanels() {
	const store = useStore();
	const invalidateListings = useCallback(() => {
		store.set(listingVersionAtom, (version) => version + 1);
	}, [store]);
	const [layout, setLayout] = useAtom(layoutAtom);
	const [panels, setPanels] = useAtom(panelsAtom);

	const panelsRef = useRef(panels);
	panelsRef.current = panels;

	// Starting a session takes a moment (spinning up an agent, launching a
	// script); its place on the wall must come from when the user pressed
	// "add", not from whichever request happens to resolve first. Reserving
	// the slot up front — and holding it open until the request settles —
	// keeps a run of quick presses in the order they were made.
	const pendingStartsRef = useRef(0);

	const commitLayout = useCallback(
		(next: MonitorWallLayout) => {
			saveWallLayout(next);
			setLayout(next);
		},
		[setLayout],
	);

	const sync = useCallback(async () => {
		invalidateListings();
		const version = store.get(listingVersionAtom);
		const [sessions, agents] = await Promise.all([globalThis.lazify.listSessions(), globalThis.lazify.listAgents()]);
		if (version !== store.get(listingVersionAtom)) return;

		const stored = loadWallLayout();
		const current = store.get(panelsAtom);
		// Before discovery, an empty list cannot distinguish a cold bridge from
		// an empty wall. Keep placements only, never create panels from storage.
		if (!sessions.length && !current.length) {
			setLayout(stored);
			return;
		}

		const live = new Set(sessions.map((session) => session.runId));
		const retained = current.filter((panel) => !live.has(panel.runId) && (panel.exited || isRestarting(panel.runId)));
		for (const panel of retained) live.add(panel.runId);
		for (const id of Object.keys(stored.refs)) {
			if (isRestarting(id)) live.add(id);
		}
		const pruned = pruneLayout(stored, live);
		for (const { runId, projectPath } of sessions) {
			const ref = pruned.refs[runId];
			if (ref?.workspaceId && !panelWorkspaceId(pruned, projectPath, ref.workspaceId)) {
				pruned.refs[runId] = { ...ref, workspaceId: undefined };
			}
		}

		const next = sessions
			.map((session) =>
				toPanel(
					session,
					agents,
					pruned.refs[session.runId]?.size ?? "default",
					pruned.refs[session.runId]?.title,
					pruned.refs[session.runId]?.dimensions,
					pruned.refs[session.runId]?.workspaceId,
					pruned.refs[session.runId]?.swarmRole,
				),
			)
			.concat(retained)
			.sort(
				(left, right) =>
					(pruned.refs[left.runId]?.order ?? Number.MAX_SAFE_INTEGER) -
					(pruned.refs[right.runId]?.order ?? Number.MAX_SAFE_INTEGER),
			);

		reconcileLeaders(next);
		setPanels(next);
		commitLayout(reconcileSelection(pruned, next));
	}, [commitLayout, invalidateListings, setLayout, setPanels, store]);

	useEffect(() => {
		void sync();
	}, [sync]);

	const start = useCallback(
		async (input: {
			projectPath: string;
			kind: "agent" | "script";

			sourceId: string;
			resumeSessionId?: string;
			workspaceId?: string;
			title?: string;
			instruction?: string;
			swarmLead?: LeadLaunch;
			onWorkerReady?: WorkerReady;
		}): Promise<string | null> => {
			const order = nextWallOrder(loadWallLayout()) + pendingStartsRef.current;
			pendingStartsRef.current += 1;

			try {
				const { runId } =
					input.kind === "agent"
						? await globalThis.lazify.openAgentTerminal(
								input.sourceId,
								input.projectPath,
								undefined,
								undefined,
								input.resumeSessionId,
								undefined,
								undefined,
								input.swarmLead,
							)
						: await globalThis.lazify.runScript(input.projectPath, input.sourceId);

				if (input.swarmLead && loadWallLayout().refs[runId]) {
					revokeLeader(runId);
					return null;
				}
				const workerValid = input.onWorkerReady?.(runId);
				if (workerValid === null) return null;
				const role = input.swarmLead ? "leader" : input.workspaceId && input.instruction ? "worker" : undefined;
				// The user can remove the group while the launch is in flight.
				const workspaceId = panelWorkspaceId(loadWallLayout(), input.projectPath, input.workspaceId);
				setLayout(registerSession(runId, order, workspaceId, input.title, role));
				if (input.instruction && !input.swarmLead) {
					void sendWorkerInput(runId, input.instruction, true, workerValid);
				}
				await sync();
				const latest = loadWallLayout();
				// A clear or restart can retire the run while its listing is pending.
				if (input.swarmLead) {
					const found = matchingPanel(store.get(panelsAtom), {
						runId,
						agentId: input.sourceId,
						projectPath: input.projectPath,
					});
					if (!found || latest.refs[runId]?.swarmRole !== "leader") return null;
					const leader = input.swarmLead.attach(runId, input.projectPath);
					if (!leader) return null;
					if (input.instruction) sendWorkerInput(runId, input.instruction, true, () => isCurrentLeader(leader));
				}
				if (!latest.refs[runId]) return runId;
				commitLayout({
					...latest,
					...(input.swarmLead ? { activeWorkspaceId: null, activeProjectPath: undefined } : {}),
					activeRunId: runId,
				});
				return runId;
			} catch {
				await sync();
				return null;
			} finally {
				input.swarmLead?.cancel();
				pendingStartsRef.current -= 1;
			}
		},
		[commitLayout, setLayout, store, sync],
	);

	const removePanel = useCallback(
		(runId: string) => {
			revokeLeader(runId);
			invalidateListings();
			const current = store.get(panelsAtom);
			const remaining = current.filter((panel) => panel.runId !== runId);
			setPanels(remaining);

			const next = loadWallLayout();
			delete next.refs[runId];
			if (next.activeRunId === runId) next.activeRunId = null;

			const workspaceId = current.find((panel) => panel.runId === runId)?.workspaceId;
			const workspace = workspaceId ? next.workspaces?.[workspaceId] : undefined;
			const emptied = workspaceId && !remaining.some((panel) => panel.workspaceId === workspaceId);
			if (emptied && workspace && workspace.kind !== "task" && !trackedSwarm(workspaceId)?.starting) {
				delete next.workspaces?.[workspaceId];
				if (next.activeWorkspaceId === workspaceId) {
					next.activeWorkspaceId = null;
					next.activeProjectPath = workspace.projectPath;
				}
			}
			commitLayout(remaining.length === current.length ? next : reconcileSelection(next, remaining));
		},
		[commitLayout, invalidateListings, setPanels, store],
	);

	const clear = useCallback(
		async (runId: string) => {
			removePanel(runId);
			await globalThis.lazify.stopScript(runId);
		},
		[removePanel],
	);

	/**
	 * A panel holds its place, its size and its name across a restart, whichever
	 * surface asked for it — the wall keeps everything it knows under the run id,
	 * so that record moves with the session.
	 */
	useEffect(
		() =>
			onRunReplaced(({ fromRunId, toRunId }) => {
				revokeLeader(fromRunId);
				invalidateListings();
				if (toRunId) setLayout(renameSession(fromRunId, toRunId));

				setPanels((current) => {
					if (!current.some((panel) => panel.runId === fromRunId)) return current;
					// The replacement may already have appeared in a listing.
					return current
						.filter((panel) => panel.runId !== toRunId)
						.map((panel) =>
							panel.runId === fromRunId
								? {
										...panel,
										id: toRunId ?? panel.id,
										runId: toRunId ?? panel.runId,
										exited: toRunId === null,
									}
								: panel,
						);
				});
			}),
		[invalidateListings, setLayout, setPanels],
	);

	const rename = useCallback(
		(runId: string, title: string) => {
			const trimmed = title.trim();

			setPanels((entries) =>
				entries.map((panel) =>
					panel.runId === runId
						? { ...panel, title: trimmed || undefined, displayName: trimmed || panel.label }
						: panel,
				),
			);

			const stored = loadWallLayout();
			commitLayout({
				...stored,
				refs: {
					...stored.refs,
					[runId]: {
						...stored.refs[runId],
						runId,
						size: stored.refs[runId]?.size ?? "default",
						order: stored.refs[runId]?.order ?? 0,
						title: trimmed || undefined,
					},
				},
			});
		},
		[commitLayout, setPanels],
	);

	const setSize = useCallback(
		(runId: string, size: MonitorPanelSize) => {
			setPanels((entries) =>
				entries.map((panel) => (panel.runId === runId ? { ...panel, size, dimensions: undefined } : panel)),
			);

			const stored = loadWallLayout();
			commitLayout({
				...stored,
				refs: {
					...stored.refs,
					[runId]: {
						...stored.refs[runId],
						runId,
						size,
						order: stored.refs[runId]?.order ?? 0,
						dimensions: undefined,
					},
				},
			});
		},
		[commitLayout, setPanels],
	);

	const setDimensions = useCallback(
		(runId: string, requested: MonitorPanelDimensions) => {
			const dimensions = { ...requested, updatedAt: Date.now() };
			setPanels((entries) => entries.map((panel) => (panel.runId === runId ? { ...panel, dimensions } : panel)));

			const stored = loadWallLayout();
			commitLayout({
				...stored,
				refs: {
					...stored.refs,
					[runId]: {
						...stored.refs[runId],
						runId,
						size: stored.refs[runId]?.size ?? "default",
						order: stored.refs[runId]?.order ?? 0,
						dimensions,
					},
				},
			});
		},
		[commitLayout, setPanels],
	);

	const reorder = useCallback(
		(fromRunId: string, toRunId: string) => {
			if (fromRunId === toRunId) return;

			const from = panels.findIndex((panel) => panel.runId === fromRunId);
			const to = panels.findIndex((panel) => panel.runId === toRunId);
			if (from === -1 || to === -1) return;

			const next = [...panels];
			const [moved] = next.splice(from, 1);
			next.splice(to, 0, moved);
			setPanels(next);

			const stored = loadWallLayout();
			commitLayout({
				...stored,
				refs: Object.fromEntries(
					next.map((panel, index) => [
						panel.runId,
						{ ...stored.refs[panel.runId], runId: panel.runId, size: panel.size, order: index },
					]),
				),
			});
		},
		[commitLayout, panels, setPanels],
	);

	const tidyUp = useCallback(
		(waitingRunIds: string[], columns: number, runIds: string[]) => {
			const visible = new Set(runIds);
			const current = panelsRef.current;
			if (current.length === 0) return;

			const plan = planTidyUp({
				panels: current.filter((panel) => visible.has(panel.runId)),
				waitingRunIds,
				overflowScreens,
				readingShape,
				routineWork,
				columns,
			});

			// Three sessions fit exactly in two rows with a single tall panel.
			if (columns === 2 && plan.order.length === 3) {
				const lead = plan.order.find((id) => plan.sizes[id] === "tall") ?? plan.order[0];
				for (const id of plan.order) plan.sizes[id] = id === lead ? "tall" : "default";
			}

			const next = current.map((panel) =>
				visible.has(panel.runId)
					? { ...panel, size: plan.sizes[panel.runId] ?? "default", dimensions: undefined }
					: panel,
			);

			setPanels(next);

			const stored = loadWallLayout();
			const refs = { ...stored.refs };
			next.forEach((panel, index) => {
				if (!visible.has(panel.runId)) return;
				const previous = refs[panel.runId];
				refs[panel.runId] = {
					...previous,
					order: previous?.order ?? index,
					runId: panel.runId,
					size: panel.size,
					dimensions: undefined,
				};
			});
			commitLayout({ ...stored, refs });
		},
		[commitLayout, setPanels],
	);

	const workspaces = Object.values(layout.workspaces ?? {});
	// Show All during discovery without writing over a saved selection.
	const selection = reconcileSelection(layout, panels);
	const activeWorkspace = workspaces.find((item) => item.id === selection.activeWorkspaceId) ?? null;
	const projectPath = activeWorkspace?.projectPath ?? selection.activeProjectPath;
	const { contact, leaders } = useLeadership(panels, activeWorkspace);
	const members = panels.filter(
		(panel) =>
			(!projectPath || panel.projectPath === projectPath) &&
			(!activeWorkspace || panel.workspaceId === activeWorkspace.id),
	);
	const visiblePanels = contact ? [contact, ...members.filter((panel) => panel !== contact)] : members;
	const target = visiblePanels.find((panel) => panel.runId === layout.activeRunId) ?? visiblePanels[0] ?? null;

	const setTarget = useCallback(
		(runId: string) => {
			// External reveals (activity, notifications) must expose a hidden run.
			const stored = loadWallLayout();
			const panel = panelsRef.current.find((item) => item.runId === runId);
			const hidden = !visiblePanels.some((item) => item.runId === runId);
			commitLayout({
				...stored,
				...(hidden ? { activeWorkspaceId: null, activeProjectPath: panel?.projectPath } : {}),
				activeRunId: runId,
			});
		},
		[commitLayout, visiblePanels],
	);

	const setColumns = useCallback(
		(columns: MonitorColumns) => commitLayout({ ...loadWallLayout(), columns }),
		[commitLayout],
	);

	const setMonitorMode = useCallback(
		(monitorMode: boolean) => commitLayout({ ...loadWallLayout(), monitorMode }),
		[commitLayout],
	);

	const createWorkspace = useCallback(
		(input: Omit<MonitorWorkspace, "id" | "createdAt">, runIds: string[] = []) => {
			const workspace: MonitorWorkspace = {
				...input,
				id: `${input.kind ?? "swarm"}-${crypto.randomUUID()}`,
				createdAt: new Date().toISOString(),
			};
			const stored = loadWallLayout();
			const refs = { ...stored.refs };
			if (input.kind === "task") {
				const selected = new Set(runIds);
				const next = store.get(panelsAtom).map((panel, order) => {
					if (
						!selected.has(panel.runId) ||
						panel.projectPath !== input.projectPath ||
						panel.swarmRole === "leader" ||
						panel.workspaceId ||
						refs[panel.runId]?.workspaceId
					)
						return panel;
					refs[panel.runId] = {
						...(refs[panel.runId] ?? { runId: panel.runId, order, size: panel.size }),
						workspaceId: workspace.id,
					};
					return { ...panel, workspaceId: workspace.id };
				});
				setPanels(next);
			}
			commitLayout({
				...stored,
				refs,
				activeProjectPath: workspace.projectPath,
				workspaces: { ...(stored.workspaces ?? {}), [workspace.id]: workspace },
				activeWorkspaceId: workspace.id,
			});

			return workspace;
		},
		[commitLayout, setPanels, store],
	);

	const setActiveWorkspace = useCallback(
		(workspaceId: string | null, path?: string) => {
			const stored = loadWallLayout();
			commitLayout({
				...stored,
				activeWorkspaceId: workspaceId,
				activeProjectPath: workspaceId ? stored.workspaces?.[workspaceId]?.projectPath : path,
			});
		},
		[commitLayout],
	);

	const removeWorkspace = useCallback(
		(workspaceId: string) => {
			const stored = loadWallLayout();
			const { [workspaceId]: _, ...workspaces } = stored.workspaces ?? {};
			setPanels((current) =>
				current.map((panel) => (panel.workspaceId === workspaceId ? { ...panel, workspaceId: undefined } : panel)),
			);
			commitLayout({
				...stored,
				workspaces,
				activeProjectPath:
					stored.activeWorkspaceId === workspaceId
						? stored.workspaces?.[workspaceId]?.projectPath
						: stored.activeProjectPath,
				activeWorkspaceId: stored.activeWorkspaceId === workspaceId ? null : stored.activeWorkspaceId,
				refs: Object.fromEntries(
					Object.entries(stored.refs).map(([runId, ref]) => [
						runId,
						ref.workspaceId === workspaceId ? { ...ref, workspaceId: undefined } : ref,
					]),
				),
			});
		},
		[commitLayout, setPanels],
	);

	useEffect(() => {
		return globalThis.lazify.onScriptStatus((event) => {
			if (event.status !== "done" && event.status !== "error") return;
			// A restart ends the old session on purpose; the panel is not finished.
			if (isRestarting(event.runId)) return;

			setPanels((current) =>
				current.map((panel) => (panel.runId === event.runId ? { ...panel, exited: true } : panel)),
			);
		});
	}, [setPanels]);

	useEffect(() => {
		return globalThis.lazify.onSessionKilled((event) => {
			// The panel outlives a restart, keeping its size, its order and its name.
			if (isRestarting(event.runId)) return;

			removePanel(event.runId);
		});
	}, [removePanel]);

	return {
		panels,
		sync,
		start,
		clear,
		rename,
		setSize,
		setDimensions,
		reorder,
		tidyUp,
		target,
		setTarget,
		columns: layout.columns,
		setColumns,
		monitorMode: layout.monitorMode,
		setMonitorMode,
		workspaces,
		scope: { projectPath, activeWorkspace, visiblePanels, contact, leaders },
		activeWorkspaceId: layout.activeWorkspaceId ?? null,
		createWorkspace,
		setActiveWorkspace,
		removeWorkspace,
	};
}

export type MonitorPanels = ReturnType<typeof useMonitorPanels>;
