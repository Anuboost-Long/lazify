import type { SwarmCall } from "../../lib/swarm/swarm-mcp";

const OUTCOME_CLASS = { done: "text-success", refused: "text-warning", failed: "text-error" } as const;
const OUTCOME_LABEL = { done: "Done", refused: "Refused", failed: "Failed" } as const;

const time = (at: number) =>
	new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });

export function SwarmActivity({ calls }: Readonly<{ calls: SwarmCall[] }>) {
	if (!calls.length)
		return <p className="text-xs text-muted">No calls yet. Every call an agent makes is listed here.</p>;

	return (
		<ul className="divide-y divide-border border-y border-border">
			{calls.map((call, index) => (
				<li key={`${call.at}:${call.tool}:${index}`} className="flex min-h-10 items-baseline gap-3 py-2 text-xs">
					<span className="tabular-nums text-muted">{time(call.at)}</span>
					<span
						title={call.project ? `${call.tool} · ${call.project}` : call.tool}
						className="min-w-0 flex-1 truncate font-mono text-text"
					>
						{call.tool}
						{call.project ? <span className="text-muted"> · {call.project.split("/").pop()}</span> : null}
					</span>
					<span className={OUTCOME_CLASS[call.outcome]} title={call.detail}>
						{OUTCOME_LABEL[call.outcome]}
					</span>
				</li>
			))}
		</ul>
	);
}
