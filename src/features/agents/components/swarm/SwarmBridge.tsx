import clsx from "clsx";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import { sendWorkerInput } from "@/features/agents/lib/swarm/swarm-input";
import { leaderFor } from "@/features/agents/lib/swarm/swarm-leaders";
import { translation } from "@/i18n/translation";
import { listAccountSignIns } from "@/platform/agents";
import type { SyncedWorkspaceProject } from "@/shared/types/lazify";
import { CaptionText, OverlineText, SectionTitle } from "@/shared/typography";
import { BaseModal } from "@/shared/ui/modal/BaseModal";

import { useMonitorPanels } from "../../hooks/use-monitor-panels";
import { useTaskCompletion } from "../../hooks/use-task-completion";
import { createAppControl } from "../../lib/app-control/controller";
import { createSessionPort, taskPort } from "../../lib/assistant/bridge-ports";
import {
	answerApproval,
	pendingApprovals,
	subscribeApprovals,
	type ApprovalRequest,
} from "../../lib/swarm/swarm-approval";
import { closableWhenSettled, markReleased, onSwarmSettled, resumeSwarms, reusable } from "../../lib/swarm/swarm-runs";
import { setSwarmHost } from "../../lib/swarm/swarm-server";
import { AgentCursorLayer } from "../assistant/agent-cursor/AgentCursorLayer";

const SETTLED_CLOSE_MS = 10_000;

const approveLabel: Record<ApprovalRequest["kind"], string> = {
	start: "Approve and start",
	message: "Send message",
	app: "Allow",
};

interface SwarmBridgeProps {
	projects: SyncedWorkspaceProject[];
}

function ApprovalBody({ request }: Readonly<{ request: ApprovalRequest }>) {
	if (request.kind === "app")
		return (
			<>
				<SectionTitle className="mt-1 text-xl">Let the assistant do this?</SectionTitle>
				<CaptionText tone="muted" className="mt-2 block">
					An agent connected to Lazify asks to operate the app for you.
				</CaptionText>
				<p className="mt-3 max-h-48 overflow-y-auto whitespace-pre-wrap rounded-lg border border-border bg-bg p-3 text-sm text-text">
					{request.message}
				</p>
			</>
		);
	if (request.kind === "message")
		return (
			<>
				<SectionTitle className="mt-1 text-xl">Send a message to {request.workerName}?</SectionTitle>
				<CaptionText tone="muted" className="mt-2 block">
					An agent connected to Lazify asks to type this into the worker in {request.projectName}.
				</CaptionText>
				<p className="mt-3 max-h-48 overflow-y-auto whitespace-pre-wrap rounded-lg border border-border bg-bg p-3 font-mono text-xs text-text">
					{request.message}
				</p>
			</>
		);
	const mixed = new Set(request.workers.map((worker) => `${worker.agentLabel}/${worker.accountLabel}`)).size > 1;
	return (
		<>
			<SectionTitle className="mt-1 text-xl">Start “{request.operation}”?</SectionTitle>
			<CaptionText tone="muted" className="mt-2 block">
				An agent connected to Lazify asks to start a swarm in {request.projectName} with {request.agentLabel}
				{request.accountLabel ? ` on the ${request.accountLabel} account` : ""}.
			</CaptionText>
			<p className="mt-3 text-sm text-text">{request.objective}</p>
			{request.reportsCompletion ? (
				<CaptionText tone="muted" className="mt-2 block">
					Each worker is also asked to print a completion line when it finishes.
				</CaptionText>
			) : null}
			<ul className="mt-3 divide-y divide-border border-y border-border">
				{request.workers.map((worker) => (
					<li key={worker.name} className="flex items-baseline justify-between gap-4 py-2 text-sm">
						<span className="min-w-0 wrap-break-word text-text">
							{worker.name}
							{worker.task && <span className="block whitespace-pre-wrap text-muted">{worker.task}</span>}
						</span>
						<span className="max-w-[50%] text-right text-xs text-muted">
							<span className="block break-all font-mono">{worker.scope}</span>
							{mixed && (
								<span className="mt-1 block">
									{[worker.agentLabel, worker.accountLabel].filter(Boolean).join(" · ")}
								</span>
							)}
						</span>
					</li>
				))}
			</ul>
		</>
	);
}

/**
 * Lets the swarm server drive the Live Monitor from any page, and asks the user
 * before anything it was asked to start or send. Mounted by the shell so the
 * question appears wherever the user is.
 */
export function SwarmBridge({ projects }: Readonly<SwarmBridgeProps>) {
	const monitor = useMonitorPanels();
	useTaskCompletion();
	const navigate = useNavigate();
	const { t } = useTranslation();
	const latest = useRef({ projects, monitor, navigate, t });
	latest.current = { projects, monitor, navigate, t };
	const approvals = useSyncExternalStore(subscribeApprovals, pendingApprovals);
	const current = approvals[0] ?? null;
	// The next request takes this one's place, so the rest of a double click must not answer it.
	const answer = (clicks: number, verdict: "approved" | "declined") => {
		if (current && clicks <= 1) answerApproval(current.id, verdict);
	};

	useEffect(() => {
		const appControl = createAppControl({
			root: () => document.body,
			selectProject: (path) => {
				const { monitor } = latest.current;
				if (monitor.target?.projectPath === path) return true;
				const panel = monitor.panels.find((item) => {
					const lead = leaderFor(item.runId);
					return item.projectPath === path && (!lead?.assistant || lead.revealed || item.exited);
				});
				if (!panel) return false;
				monitor.setTarget(panel.runId);
				return true;
			},
			tasksLabel: (path) => {
				const { monitor, t } = latest.current;
				return monitor.target?.projectPath === path
					? `${t(translation.Tasks.Title)} — ${monitor.target.projectName}`
					: undefined;
			},
			goTo: (path) => latest.current.navigate(path),
		});
		const sessionPort = createSessionPort(
			() => latest.current.monitor.panels,
			(input) => latest.current.monitor.start(input),
		);
		setSwarmHost({
			appControl: () => appControl,
			sessions: () => sessionPort,
			tasks: () => taskPort,
			projects: () => latest.current.projects,
			agents: () => globalThis.lazify.listAgents(),
			accounts: listAccountSignIns,
			launcher: {
				createWorkspace: (input) => latest.current.monitor.createWorkspace(input),
				start: (input) => latest.current.monitor.start(input),
			},
			// The tool appends one LF. Submit with a separate Enter instead.
			write: (runId, text, valid) => sendWorkerInput(runId, text.replace(/\n$/, ""), false, valid),
			stop: (runId) => globalThis.lazify.stopScript(runId),
			release: (runId) => latest.current.monitor.clear(runId),
		});
		return () => setSwarmHost(null);
	}, []);

	const resumed = useRef(false);
	useEffect(() => {
		if (resumed.current || !monitor.panels.length) return;
		resumed.current = true;
		const live = new Set(monitor.panels.filter((panel) => !panel.exited).map((panel) => panel.runId));
		void resumeSwarms(
			(runId) => live.has(runId),
			async (runId) => (await globalThis.lazify.ptyBacklog(runId)).data,
		);
	}, [monitor.panels]);

	useEffect(
		() =>
			onSwarmSettled((workspaceId) => {
				setTimeout(() => {
					for (const run of closableWhenSettled(workspaceId)) {
						const sessionEnded = !reusable(run);
						run.stopping = true;
						latest.current.monitor
							.clear(run.runId)
							.catch((error: unknown) => {
								if (!sessionEnded) throw error;
							})
							.then(() => markReleased(run))
							.catch(() => undefined)
							.finally(() => {
								delete run.stopping;
							});
					}
				}, SETTLED_CLOSE_MS);
			}),
		[],
	);

	return (
		<>
			<AgentCursorLayer />
			<BaseModal open={current !== null} onClose={() => current && answerApproval(current.id, "declined")}>
				{current ? (
					<div
						key={current.id}
						className="w-130 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-border bg-soft shadow-panel"
					>
						<div className="max-h-[65vh] overflow-y-auto px-5 py-4">
							<OverlineText className="text-muted">Swarm access</OverlineText>
							<ApprovalBody request={current.request} />
						</div>
						<footer className="flex items-center justify-end gap-2 border-t border-border px-5 py-3">
							<button
								type="button"
								onClick={(event) => answer(event.detail, "declined")}
								className="rounded-lg border border-border px-4 py-2 text-sm text-text transition-colors hover:bg-text/5"
							>
								Decline
							</button>
							<button
								type="button"
								onClick={(event) => answer(event.detail, "approved")}
								className={clsx(
									"rounded-lg border border-accent/50 bg-accent px-4 py-2 text-sm font-semibold text-bg",
									"transition-colors hover:bg-accent/85",
								)}
							>
								{approveLabel[current.request.kind]}
							</button>
						</footer>
					</div>
				) : (
					<div />
				)}
			</BaseModal>
		</>
	);
}
