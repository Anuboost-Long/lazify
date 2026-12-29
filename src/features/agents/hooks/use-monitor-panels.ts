import { atom, useAtom, useStore } from "jotai";
import { useCallback, useEffect, useRef } from "react";

import { sendWorkerInput } from "@/features/agents/lib/swarm/swarm-input";
import {
	isCurrentLeader,
	isHiddenAssistant,
	leaderFor,
	matchingPanel,
	reconcileLeaders,
	revokeLeader,
	type LeadLaunch,
} from "@/features/agents/lib/swarm/swarm-leaders";
import type { WorkerReady } from "@/features/agents/lib/swarm/swarm-plan";
import { adoptSwarms, trackedSwarm } from "@/features/agents/lib/swarm/swarm-runs";
import { translation } from "@/i18n/translation";
import { errorMessage } from "@/platform/error-message";
import type { AgentDescriptor } from "@/shared/lib/agents/agent-registry";
import { scriptLabel } from "@/shared/lib/environment/sub-projects";
import {
	announceReplacement,
	beginRestart,
	disposeRun,
	endRestart,
	isRestarting,
	onRunReplaced,
	rebindRun,
} from "@/shared/terminal";
import { overflowScreens, readingShape, routineWork } from "@/shared/terminal/terminal-pool";
import { reportFailure } from "@/shared/ui/toast/failure-toast";

import { useLeadership } from "../components/swarm/LeaderContact";
import {
	loadWallLayout,
	nextWallOrder,
	panelWorkspaceId,
	placePanels,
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

	sessionId?: string;
}

const layoutAtom = atom<MonitorWallLayout>(loadWallLayout());
const panelsAtom = atom<MonitorPanel[]>([]);
// The page and SwarmBridge can list concurrently against the same wall.
const retiredRunsAtom = atom<readonly string[]>([]);
const latestListingAtom = atom<{ id: number; done?: Promise<void> }>({ id: 0 });

const closingRuns = new Map<string, Promise<void>>();

function toPanel(
	session: { runId: string; scriptName: string; projectPath: string; projectName: string; sessionId?: string },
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
		sessionId: session.sessionId,
	};
}

// A listing can land before the restarted session shows up, or be dropped for a newer one.
const LISTING_ATTEMPTS = 6;
const LISTING_RETRY_MS = 300;

const EMPTY_TAB_GRACE_MS = 10 * 60 * 1000;
const EMPTY_TAB_RECHECK_MS = 30_000;

function dropEmptyWorkspaces(layout: MonitorWallLayout) {
	const placed = new Set(Object.values(layout.refs).map((ref) => ref.workspaceId));
	for (const workspace of Object.values(layout.workspaces ?? {})) {
		const age = Date.now() - Date.parse(workspace.createdAt);
		if (placed.has(workspace.id) || trackedSwarm(workspace.id) || !(age > EMPTY_TAB_GRACE_MS)) continue;
		delete layout.workspaces?.[workspace.id];
		if (layout.activeWorkspaceId === workspace.id) layout.activeWorkspaceId = null;
	}
}

export function useMonitorPanels() {
	const store = useStore();
	const retireRun = useCallback(
		(runId: string) => {
			store.set(retiredRunsAtom, (retired) => [...retired, runId]);
		},
		[store],
	);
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

	const emptyTabTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
	/** A restart or a late session listing can empty a tab for a moment; only one still empty later is closed. */
	const scheduleEmptyTabCheck = useCallback(() => {
		clearTimeout(emptyTabTimer.current);
		emptyTabTimer.current = setTimeout(async () => {
			const listed = await globalThis.lazify.listSessions().catch(() => null);
			const panels = store.get(panelsAtom);
			if (!listed || pendingStartsRef.current > 0 || panels.some((panel) => isRestarting(panel.runId))) return;
			const stored = loadWallLayout();
			const before = Object.keys(stored.workspaces ?? {}).length;
			const live = new Set([...listed.map((session) => session.runId), ...panels.map((panel) => panel.runId)]);
			const next = pruneLayout(stored, live);
			dropEmptyWorkspaces(next);
			if (Object.keys(next.workspaces ?? {}).length !== before) commitLayout(next);
		}, EMPTY_TAB_RECHECK_MS);
	}, [commitLayout, store]);
	useEffect(() => () => clearTimeout(emptyTabTimer.current), []);

	const list = useCallback(
		async (id: number): Promise<void> => {
			const alreadyRetired = store.get(retiredRunsAtom).length;
			const [listed, agents] = await Promise.all([globalThis.lazify.listSessions(), globalThis.lazify.listAgents()]);
			const latest = store.get(latestListingAtom);
			if (latest.id !== id) return latest.done;
			// Panels closed or replaced meanwhile make this answer too old to drop or revive any, but not to add new ones.
			const retired = store.get(retiredRunsAtom).slice(alreadyRetired);
			const outdated = retired.length > 0;
			const sessions = listed.filter((session) => !retired.includes(session.runId));

			const stored = loadWallLayout();
			const current = store.get(panelsAtom);
			// Before discovery, an empty list cannot distinguish a cold bridge from
			// an empty wall. Keep placements only, never create panels from storage.
			if (!sessions.length && !current.length) {
				setLayout(stored);
				// Still empty after a while means no session survived, so leftover task tabs can go.
				if (Object.keys(stored.workspaces ?? {}).length) scheduleEmptyTabCheck();
				return;
			}

			const live = new Set(sessions.map((session) => session.runId));
			const retained = current.filter(
				(panel) => !live.has(panel.runId) && (outdated || panel.exited || isRestarting(panel.runId)),
			);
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

			if (sessions.length) scheduleEmptyTabCheck();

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
		},
		[commitLayout, scheduleEmptyTabCheck, setLayout, setPanels, store],
	);

	/** Settles once the wall shows a listing at least as new as this call. */
	const sync = useCallback(() => {
		const id = store.get(latestListingAtom).id + 1;
		store.set(latestListingAtom, { id });
		const done = list(id);
		store.set(latestListingAtom, { id, done });
		return done;
	}, [list, store]);

	useEffect(() => {
		sync().catch(() => undefined);
	}, [sync]);

	const start = useCallback(
		async (input: {
			projectPath: string;
			kind: "agent" | "script";

			sourceId: string;
			accountId?: string;
			resumeSessionId?: string;
			workspaceId?: string;
			title?: string;
			instruction?: string;
			swarmLead?: LeadLaunch;
			onWorkerReady?: WorkerReady;
		}): Promise<string | null> => {
			const order = nextWallOrder(placePanels(store.get(panelsAtom))) + pendingStartsRef.current;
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
								input.accountId,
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
				saveWallLayout(placePanels(store.get(panelsAtom).filter((panel) => panel.runId !== runId)));
				setLayout(registerSession(runId, order, workspaceId, input.title, role));
				if (input.instruction && !input.swarmLead) {
					void sendWorkerInput(runId, input.instruction, true, workerValid);
				}
				await sync().catch(() => undefined);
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
				await sync().catch(() => undefined);
				return null;
			} finally {
				input.swarmLead?.cancel();
				pendingStartsRef.current -= 1;
			}
		},
		[commitLayout, setLayout, store, sync],
	);

	const promote = useCallback(
		async (
			runId: string,
			lead: LeadLaunch,
			instruction?: string,
			onRefused?: (reason: string) => void,
		): Promise<string | null> => {
			const refuse = (reason: string) => {
				console.warn(`[swarm] cannot make ${runId} the lead: ${reason}`);
				onRefused?.(reason);
				return null;
			};
			const panel = store.get(panelsAtom).find((candidate) => candidate.runId === runId);
			const sameAgentHere = store
				.get(panelsAtom)
				.filter(
					(candidate) =>
						candidate.kind === "agent" &&
						!candidate.exited &&
						candidate.sourceId === panel?.sourceId &&
						candidate.projectPath === panel.projectPath,
				);
			const ref = loadWallLayout().refs[runId];
			// Only a session whose id Lazify recorded at launch is known to hold a particular
			// conversation; the newest transcript could belong to anything.
			const refusal = !panel
				? "This session is no longer open. Pick another one."
				: panel.kind !== "agent" || panel.exited
					? "This session has ended. Start a new one."
					: panel.sourceId !== lead.agentId
						? "This session runs a different agent than the one chosen to lead."
						: panel.workspaceId
							? "This session is a swarm worker, so it can't lead."
							: ref?.swarmRole && !(ref.swarmRole === "leader" && !leaderFor(runId))
								? ref.swarmRole === "leader"
									? "This session is already leading a swarm."
									: "This session is a swarm worker, so it can't lead."
								: !panel.sessionId
									? "Lazify didn't start this session, so it can't restart it as the lead. Launch a new lead instead."
									: sameAgentHere.some((other) => other.runId !== runId && other.sessionId === panel.sessionId)
										? "Another open session holds this same conversation. Close one of them and try again."
										: undefined;
			if (refusal || !panel) {
				lead.cancel();
				return refuse(refusal ?? "This session is no longer open. Pick another one.");
			}

			beginRestart(runId);
			let stopped = false;
			try {
				const accountId = (await globalThis.lazify.agentRunAccount(runId).catch(() => null)) ?? undefined;
				const transcripts = (
					await globalThis.lazify.listAgentSessions(panel.projectPath, 100, accountId).catch(() => [])
				).filter((found) => found.agentId === panel.sourceId);
				const transcript = transcripts.find((found) => found.sessionId === panel.sessionId);
				if (!transcript) {
					endRestart(runId);
					return refuse(
						`Send this session a first message, then try again. It has no saved conversation to resume yet.`,
					);
				}

				await globalThis.lazify.stopScript(runId);
				stopped = true;
				const { runId: nextRunId } = await globalThis.lazify.openAgentTerminal(
					panel.sourceId,
					panel.projectPath,
					undefined,
					undefined,
					transcript.sessionId,
					undefined,
					accountId,
					lead,
				);
				rebindRun(runId, nextRunId);
				announceReplacement(runId, nextRunId);

				const markLeader = () => {
					const renamed = loadWallLayout();
					if (renamed.refs[nextRunId]?.swarmRole === "leader") return;
					const nextRef = renamed.refs[nextRunId] ?? {
						runId: nextRunId,
						size: "default",
						order: nextWallOrder(renamed),
					};
					commitLayout({ ...renamed, refs: { ...renamed.refs, [nextRunId]: { ...nextRef, swarmRole: "leader" } } });
				};
				const cameBack = () =>
					matchingPanel(store.get(panelsAtom), {
						runId: nextRunId,
						agentId: panel.sourceId,
						projectPath: panel.projectPath,
					});
				for (let attempt = 0; attempt < LISTING_ATTEMPTS; attempt++) {
					if (attempt) await new Promise((resolve) => setTimeout(resolve, LISTING_RETRY_MS));
					markLeader();
					await sync();
					if (cameBack()) break;
				}
				const leader = cameBack() ? lead.attach(nextRunId, panel.projectPath) : undefined;
				if (!leader) return refuse("The session restarted but didn't come back as the lead. Check Live Monitor.");
				adoptSwarms(leader, runId);
				if (instruction)
					void sendWorkerInput(nextRunId, instruction, true, () => isCurrentLeader(leader)).then((sent) => {
						if (!sent && isCurrentLeader(leader))
							reportFailure(translation.Agents.LeadNotTold, translation.Agents.LeadNotToldDesc);
					});
				return nextRunId;
			} catch (error) {
				console.warn(`[swarm] cannot make ${runId} the lead: restart failed`, error);
				onRefused?.(`The session couldn't restart as the lead: ${errorMessage(error)}`);
				if (stopped) {
					endRestart(runId);
					disposeRun(runId);
					announceReplacement(runId, null);
				} else endRestart(runId);
				await sync().catch(() => undefined);
				return null;
			} finally {
				lead.cancel();
			}
		},
		[commitLayout, store, sync],
	);

	const removePanel = useCallback(
		(runId: string) => {
			revokeLeader(runId);
			retireRun(runId);
			const current = store.get(panelsAtom);
			const remaining = current.filter((panel) => panel.runId !== runId);
			setPanels(remaining);

			const next = loadWallLayout();
			delete next.refs[runId];
			if (next.activeRunId === runId) next.activeRunId = null;

			const workspaceId = current.find((panel) => panel.runId === runId)?.workspaceId;
			const workspace = workspaceId ? next.workspaces?.[workspaceId] : undefined;
			const emptied =
				workspaceId &&
				!remaining.some((panel) => panel.workspaceId === workspaceId) &&
				!Object.values(next.refs).some((ref) => ref.workspaceId === workspaceId);
			if (emptied && workspace && !trackedSwarm(workspaceId)?.starting) {
				delete next.workspaces?.[workspaceId];
				if (next.activeWorkspaceId === workspaceId) {
					next.activeWorkspaceId = null;
					next.activeProjectPath = workspace.projectPath;
				}
			}
			commitLayout(remaining.length === current.length ? next : reconcileSelection(next, remaining));
		},
		[commitLayout, retireRun, setPanels, store],
	);

	const clear = useCallback(
		(runId: string) => {
			const close = async () => {
				const alreadyExited = store.get(panelsAtom).find((panel) => panel.runId === runId)?.exited ?? false;
				try {
					await globalThis.lazify.stopScript(runId);
				} catch (error) {
					if (!alreadyExited) throw error;
				}
				removePanel(runId);
			};
			const closing = closingRuns.get(runId) ?? close().finally(() => closingRuns.delete(runId));
			closingRuns.set(runId, closing);
			return closing;
		},
		[removePanel, store],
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
				retireRun(fromRunId);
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
		[retireRun, setLayout, setPanels],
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

			const stored = placePanels(store.get(panelsAtom));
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
		[commitLayout, setPanels, store],
	);

	const setSize = useCallback(
		(runId: string, size: MonitorPanelSize) => {
			setPanels((entries) =>
				entries.map((panel) => (panel.runId === runId ? { ...panel, size, dimensions: undefined } : panel)),
			);

			const stored = placePanels(store.get(panelsAtom));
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
		[commitLayout, setPanels, store],
	);

	const setDimensions = useCallback(
		(runId: string, requested: MonitorPanelDimensions) => {
			const dimensions = { ...requested, updatedAt: Date.now() };
			setPanels((entries) => entries.map((panel) => (panel.runId === runId ? { ...panel, dimensions } : panel)));

			const stored = placePanels(store.get(panelsAtom));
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
		[commitLayout, setPanels, store],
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
			const starting = Object.fromEntries(
				Object.entries(stored.refs).map(([id, ref]) => [id, { ...ref, order: ref.order + next.length }]),
			);
			commitLayout({
				...stored,
				refs: {
					// A session still starting has a saved place before it has a panel.
					...starting,
					...Object.fromEntries(
						next.map((panel, index) => [
							panel.runId,
							{ ...stored.refs[panel.runId], runId: panel.runId, size: panel.size, order: index },
						]),
					),
				},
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
			!isHiddenAssistant(panel.runId) &&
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
		promote,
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
