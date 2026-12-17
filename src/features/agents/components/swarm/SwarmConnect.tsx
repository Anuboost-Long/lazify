import { CopyButton } from "@/shared/ui/CopyButton";

import { claudeSwarmCommand } from "../../lib/swarm/swarm-server";

function Command({ persistent, note }: Readonly<{ persistent: boolean; note: string }>) {
	return (
		<div className="flex flex-col gap-2">
			<div className="flex items-start gap-2">
				<code className="min-w-0 flex-1 break-all rounded-lg border border-border bg-bg px-3 py-2 font-mono text-[11px] text-text">
					{claudeSwarmCommand(persistent)}
				</code>
				<CopyButton value={() => claudeSwarmCommand(persistent, true)} label="Copy" copiedLabel="Copied" />
			</div>
			<p className="text-[11px] leading-relaxed text-muted">{note}</p>
		</div>
	);
}

export function SwarmConnect({ running }: Readonly<{ running: boolean }>) {
	if (!running) return <p className="text-xs text-muted">Start swarm access to get a connection command.</p>;

	return (
		<div className="flex flex-col gap-5">
			<p className="text-xs leading-relaxed text-muted">
				For an agent you start yourself in another terminal. A lead launched from the Lead tab is connected for you.
			</p>
			<div className="flex flex-col gap-2">
				<span className="text-xs font-medium text-text">This session only</span>
				<Command persistent={false} note="Claude Code. Nothing is saved; it ends with that session." />
			</div>
			<div className="flex flex-col gap-2">
				<span className="text-xs font-medium text-text">Keep it registered</span>
				<Command persistent note="Saved in your Claude Code config until you run claude mcp remove lazify-swarm." />
			</div>
		</div>
	);
}
