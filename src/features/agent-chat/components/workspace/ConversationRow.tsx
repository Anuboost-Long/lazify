import clsx from "clsx";

import type { ConversationSummary as Row } from "@/shared/lib/agents/chat/contract";
import { IconButton } from "@/shared/ui/IconButton";
import UiIcon from "@/shared/ui/icons/UiIcon";

import { AgentMark } from "../AgentMark";
import { useLabels } from "./labels";

export const attention = (r: Row) => r.status === "needs-you" || r.status === "failed";
function StatusIcon({ status }: Readonly<{ status: Row["status"] }>) {
	if (status === "idle") return null;
	return (
		<span aria-hidden="true" className="grid size-3.5 shrink-0 place-items-center">
			{status === "needs-you" || status === "failed" ? (
				<UiIcon
					name="warning-triangle"
					className={clsx("size-3.5", status === "failed" ? "text-error" : "text-warning")}
				/>
			) : status === "working" ? (
				<UiIcon name="activity" className="size-3.5 text-success" />
			) : (
				<span className="size-2 rounded-full bg-accent" />
			)}
		</span>
	);
}

export function GroupStatus({ rows, showCount = false }: Readonly<{ rows: readonly Row[]; showCount?: boolean }>) {
	const l = useLabels();
	const status = (["needs-you", "failed", "working", "unread"] as const).find((value) =>
		rows.some((row) => row.status === value),
	);
	if (!status) return showCount && <span className="text-[11px] text-muted tabular-nums">{rows.length}</span>;
	const count = rows.filter(attention).length;
	return (
		<span className="flex shrink-0 items-center gap-1 text-xs" title={l[status]}>
			<StatusIcon status={status} />
			<span className="sr-only">{l[status]}</span>
			{count || null}
		</span>
	);
}

export type Menu = { row: Row; x: number; y: number };
export function ConversationRow({
	row,
	active,
	project,
	time,
	busy,
	setMenu,
	open,
}: Readonly<{
	row: Row;
	active: boolean;
	project?: string;
	time: string;
	busy: boolean;
	setMenu: (menu: Menu) => void;
	open: (row: Row) => void;
}>) {
	const l = useLabels();
	const name = row.title || l.untitled;
	const detail = [row.swarm && l[row.swarm.role], row.agentLabel, row.accountLabel].filter(Boolean).join(" · ");
	const description = [
		name,
		row.projectPath,
		row.swarm?.name,
		detail,
		time,
		l[row.status],
		row.terminalOnly && l.terminal,
	]
		.filter(Boolean)
		.join(" · ");
	return (
		<div
			key={row.id}
			className={clsx("group flex items-center rounded-lg hover:bg-soft", active && "bg-soft")}
			onContextMenu={(e) => {
				if (row.key) {
					e.preventDefault();
					setMenu({ row, x: e.clientX, y: e.clientY });
				}
			}}
		>
			<button
				type="button"
				className="flex items-center gap-2 rounded-lg min-w-0 flex-1 px-2 py-2 text-left focus-visible:outline-accent"
				aria-current={active || undefined}
				aria-label={description}
				title={description}
				onClick={() => open(row)}
			>
				<AgentMark agentId={row.agentId} />
				<span className="min-w-0 flex-1">
					<span className="flex items-center gap-1.5">
						<span className={clsx("flex-1 truncate text-sm", row.status === "unread" && "font-semibold")}>{name}</span>
						<StatusIcon status={row.status} />
					</span>
					<span className="flex items-center gap-1 text-[11px] text-muted">
						{attention(row) && (
							<span className={clsx("shrink-0", row.status === "failed" ? "text-error" : "text-warning")}>
								{l[row.status]}
							</span>
						)}
						{row.terminalOnly && <span className="shrink-0">{l.terminal}</span>}
						<span className="flex-1 truncate">
							{project && project + " · "}
							<span className="sr-only">{detail}</span>
							<span aria-hidden="true">
								{[row.swarm && l[row.swarm.role], row.accountLabel || row.agentLabel].filter(Boolean).join(" · ")}
							</span>
						</span>
						<span className="shrink-0 tabular-nums">{time}</span>
					</span>
				</span>
			</button>
			{row.key && (
				<IconButton
					icon="more"
					className="w-0! shrink-0 overflow-hidden px-0! opacity-0 group-hover:w-6! group-hover:opacity-100 group-focus-within:w-6! group-focus-within:opacity-100 any-pointer-coarse:w-6! any-pointer-coarse:opacity-100"
					title={l.more + " · " + name}
					disabled={busy}
					onClick={(e) => {
						const { left, bottom } = e.currentTarget.getBoundingClientRect();
						setMenu({ row, x: left, y: bottom });
					}}
				/>
			)}
		</div>
	);
}
