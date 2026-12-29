import clsx from "clsx";

import UiIcon from "@/shared/ui/icons/UiIcon";

/** Tells agents apart at a glance. Always shown beside the agent's name, so it is hidden from screen readers. */
export function AgentMark({ agentId, className }: Readonly<{ agentId: string; className?: string }>) {
	return (
		<span
			aria-hidden="true"
			className={clsx(
				"grid size-5 shrink-0 place-items-center",
				"rounded-md border border-border bg-soft text-text",
				className,
			)}
		>
			<UiIcon name={agentId === "claude" ? "sparks" : "terminal"} className="size-3" />
		</span>
	);
}
