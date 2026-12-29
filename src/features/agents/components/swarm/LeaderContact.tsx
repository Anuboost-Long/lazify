import { useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";

import type { MonitorWorkspace } from "../../hooks/monitor-session-registry";
import type { MonitorPanel } from "../../hooks/use-monitor-panels";
import { sendWorkerInput } from "../../lib/swarm/swarm-input";
import {
	isCurrentLeader,
	leaderFor,
	matchingPanel,
	leadershipVersion,
	subscribeLeadership,
	type Leader,
} from "../../lib/swarm/swarm-leaders";
import { hasMultipleWorkspaces, trackedSwarm } from "../../lib/swarm/swarm-runs";
import { monitorLabels } from "../monitor/monitor-labels";

function verifiedPanel(panels: MonitorPanel[], leader?: Leader) {
	if (!leader || !isCurrentLeader(leader)) return;
	return matchingPanel(panels, leader);
}

export function useLeadership(panels: MonitorPanel[], workspace: MonitorWorkspace | null) {
	useSyncExternalStore(subscribeLeadership, leadershipVersion);
	const owner = workspace && trackedSwarm(workspace.id)?.leader;
	const contact = owner && verifiedPanel(panels, owner);
	const leaders = new Set(panels.filter((panel) => verifiedPanel(panels, leaderFor(panel.runId))));
	return { contact, leaders };
}

export function LeaderContact({ workspace, panel }: { workspace: MonitorWorkspace; panel?: MonitorPanel }) {
	const { i18n } = useTranslation();
	const [message, setMessage] = useState("");
	const [undelivered, setUndelivered] = useState(false);
	const owner = trackedSwarm(workspace.id)?.leader;
	if (!panel || !owner || !verifiedPanel([panel], owner)) {
		return (
			<p role="status" className="border-b border-border bg-soft px-3 py-2 text-xs text-warning">
				Leader unavailable · No verified conversation. Reattachment required. A new lead cannot take over this swarm.
			</p>
		);
	}
	const summary = trackedSwarm(workspace.id)?.summary;
	const valid = () => isCurrentLeader(owner) && trackedSwarm(workspace.id)?.leader === owner;
	return (
		<form
			className="flex flex-wrap items-center gap-2 border-b border-border bg-soft px-3 py-2 text-xs"
			onSubmit={(event) => {
				event.preventDefault();
				if (!valid() || !message.trim()) return;
				const context = hasMultipleWorkspaces(owner) ? `[Swarm workspaceId=${workspace.id}] ` : "";
				setMessage("");
				setUndelivered(false);
				void sendWorkerInput(owner.runId, context + message.trim(), false, valid).then((sent) => {
					if (sent) return;
					setMessage((typed) => typed || message);
					setUndelivered(true);
				});
			}}
		>
			<span className="font-semibold text-accent">
				Leader · {panel.label} · {panel.runId}
			</span>
			<span className="text-muted">Follow-ups and results in the first terminal</span>
			<input
				aria-label="Message leader"
				value={message}
				onChange={(event) => setMessage(event.target.value)}
				placeholder="Message the leader"
				className="min-w-32 flex-1 rounded-md border border-border bg-bg px-2 py-1.5 text-text"
			/>
			<button disabled={!message.trim()} className="rounded-md bg-accent px-3 py-1.5 text-white disabled:opacity-50">
				Send to leader
			</button>
			{undelivered && (
				<p role="alert" className="basis-full text-error">
					{monitorLabels(i18n.resolvedLanguage).leaderNotTold}
				</p>
			)}
			{summary && (
				<details className="basis-full text-text" open>
					<summary className="cursor-pointer font-semibold">Latest leader report</summary>
					<p className="mt-1 max-h-32 overflow-auto whitespace-pre-wrap break-words">{summary}</p>
				</details>
			)}
		</form>
	);
}
