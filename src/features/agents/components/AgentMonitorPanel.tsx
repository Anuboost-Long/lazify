import clsx from "clsx";
import { memo, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { useTranslation } from "react-i18next";

import { HandoffMenu } from "@/features/agents/components/handoff/HandoffMenu";
import { monitorLabels } from "@/features/agents/components/monitor/monitor-labels";
import { useMonitorAccount } from "@/features/agents/hooks/use-monitor-account";
import { XTermPanel } from "@/features/workspace/components/XTermPanel";
import { translation } from "@/i18n/translation";
import { IconButton } from "@/shared/ui/IconButton";
import UiIcon from "@/shared/ui/icons/UiIcon";
import { Tooltip } from "@/shared/ui/Tooltip";

import type { MonitorPanel, MonitorPanelSize } from "../hooks/use-monitor-panels";
import { AgentGlyph } from "./AgentGlyph";
import { AgentStarting } from "./AgentStarting";
import { AgentThemeNotice } from "./AgentThemeNotice";

const STATE_ICON = { working: "play", standby: "pause", waiting: "bell", stopped: "stop-circle" } as const;

const SIZE_LABEL: Record<MonitorPanelSize, string> = {
	default: translation.Agents.MonitorSizeDefault,
	wide: translation.Agents.MonitorSizeWide,
	tall: translation.Agents.MonitorSizeTall,
	large: translation.Agents.MonitorSizeLarge,
};

interface AgentMonitorPanelProps {
	panel: MonitorPanel;
	leader?: boolean;
	workspaceName?: string;
	task?: boolean;
	selected: boolean;
	waiting: boolean;
	busy?: boolean;
	placement: CSSProperties;
	dragging: boolean;
	dropTarget: boolean;
	onSelect: (runId: string) => void;
	onPickSize: (runId: string) => void;
	onRename: (runId: string) => void;
	onClear: (runId: string) => void;
	onDragStart: (runId: string, event: ReactPointerEvent) => void;
	onResizeStart: (runId: string, event: ReactPointerEvent) => void;
}

export const AgentMonitorPanel = memo(function AgentMonitorPanel({
	panel,
	leader,
	workspaceName,
	task,
	selected,
	waiting,
	busy,
	placement,
	onSelect,
	onPickSize,
	onRename,
	onClear,
	dragging,
	dropTarget,
	onDragStart,
	onResizeStart,
}: Readonly<AgentMonitorPanelProps>) {
	const { t, i18n } = useTranslation();
	const { runId } = panel;
	const labels = monitorLabels(i18n.resolvedLanguage);
	const account = useMonitorAccount(panel.kind === "agent" ? runId : null, t(translation.Agents.AccountDefault));
	const state = panel.exited ? "stopped" : waiting ? "waiting" : busy ? "working" : "standby";
	const identity = [panel.label, account].filter(Boolean).join(" · ");
	const scope = leader
		? `Verified leader · ${runId}`
		: panel.swarmRole === "leader"
			? "Leader unavailable"
			: workspaceName
				? `${task ? labels.task : labels.swarm} · ${workspaceName}`
				: labels.solo;
	const project = panel.projectName || panel.projectPath;
	const heading = panel.title ? `${project} / ${panel.title}` : project;
	const detail = [heading, identity, scope].join(" — ");

	return (
		<div
			data-panel-run-id={runId}
			role="group"
			aria-label={selected ? `${detail} — ${t(translation.Agents.MonitorTarget)}` : detail}
			onMouseDownCapture={() => onSelect(runId)}
			onFocusCapture={() => onSelect(runId)}
			style={placement}
			className={clsx(
				"@container relative flex min-h-0 min-w-0 flex-col overflow-hidden rounded-lg bg-terminal",
				"ring-1 ring-inset transition-opacity duration-150",
				dropTarget ? "ring-2 ring-accent" : selected ? "ring-accent/60" : "ring-border",
				dragging && "opacity-40",
			)}
		>
			<div
				onPointerDown={(event) => {
					if ((event.target as HTMLElement).closest("button:not([data-drag-through])")) return;
					onDragStart(runId, event);
				}}
				title={t(translation.Agents.MonitorReorder)}
				className={clsx(
					"grid shrink-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-1 gap-y-0.5 border-b border-border px-2 py-1.5 @md:px-3",
					"cursor-grab touch-none select-none active:cursor-grabbing",
					selected ? "bg-accent/10 border-l-[3px] border-l-accent pl-[5px] @md:pl-[9px]" : "bg-text/[0.045]",
				)}
			>
				<Tooltip
					side="bottom"
					content={
						<>
							{detail}
							<br />
							{t(translation.Agents.MonitorRename)} · {t(translation.Agents.MonitorReorder)}
						</>
					}
				>
					<button
						type="button"
						data-drag-through
						onClick={() => onRename(runId)}
						aria-label={`${t(translation.Agents.MonitorRename)} — ${detail}`}
						className="flex min-w-0 items-center gap-1.5 rounded px-1 text-left text-sm font-semibold text-text hover:bg-text/10 focus-visible:outline-accent"
					>
						{selected && <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-accent" />}
						<span className="truncate">{heading}</span>
					</button>
				</Tooltip>
				<div className="row-span-2 flex items-center gap-1 whitespace-nowrap">
					<span
						role="status"
						className={clsx(
							"flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium",
							state === "waiting"
								? "bg-warning/15 text-warning"
								: state === "working"
									? "text-success"
									: state === "standby"
										? "bg-accent/10 text-accent"
										: "bg-text/5 text-muted",
						)}
					>
						<UiIcon name={STATE_ICON[state]} className="size-3 shrink-0" />
						{labels[state]}
					</span>
					<IconButton
						icon={panel.size === "large" ? "collapse" : "expand"}
						title={t(translation.Agents.MonitorResize, {
							size: t(SIZE_LABEL[panel.size]),
						})}
						aria-label={t(translation.Agents.MonitorResize, {
							size: t(SIZE_LABEL[panel.size]),
						})}
						onClick={() => onPickSize(runId)}
					/>

					{panel.kind === "agent" && panel.sessionId && ["claude", "codex"].includes(panel.sourceId) ? (
						<HandoffMenu
							runId={runId}
							agentId={panel.sourceId}
							sessionId={panel.sessionId}
							projectPath={panel.projectPath}
						/>
					) : null}
					<IconButton
						icon="xmark"
						title={t(translation.Agents.MonitorClearPanel)}
						aria-label={t(translation.Agents.MonitorClearPanel)}
						onClick={() => onClear(runId)}
					/>
				</div>
				<div className="col-start-1 flex min-w-0 items-center gap-1.5 px-1 text-xs leading-4 text-muted">
					{panel.kind === "agent" ? (
						<AgentGlyph agentId={panel.sourceId} className="size-3.5 shrink-0" />
					) : (
						<UiIcon name="terminal" className="size-3.5 shrink-0" />
					)}
					<span className="truncate font-medium text-text/90">{identity}</span>
					<span aria-hidden className="mx-0.5 h-3 w-px shrink-0 bg-border" />
					<span className="truncate">{scope}</span>
				</div>
			</div>

			<div className="flex min-h-0 flex-1 flex-col bg-terminal">
				{panel.swarmRole !== "leader" && <AgentThemeNotice session={panel} label={panel.displayName} compact />}

				<div className="relative mx-1 my-1 min-h-0 flex-1 @sm:mx-2 @sm:my-1.5">
					<XTermPanel runId={panel.runId} isActive />
					{panel.kind === "agent" && !panel.exited ? <AgentStarting runId={panel.runId} agent={panel.label} /> : null}
				</div>
			</div>

			<button
				type="button"
				data-drag-through
				onPointerDown={(event) => onResizeStart(runId, event)}
				onClick={() => onPickSize(runId)}
				title={t(translation.Agents.MonitorResize, {
					size: t(SIZE_LABEL[panel.size]),
				})}
				aria-label={t(translation.Agents.MonitorResize, {
					size: t(SIZE_LABEL[panel.size]),
				})}
				className={clsx(
					"absolute bottom-0 right-0 z-20 flex h-7 w-7 items-end justify-end p-1",
					"touch-none cursor-nwse-resize text-muted/50 transition-colors hover:text-accent",
					"focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent",
				)}
			>
				<span aria-hidden className="h-2.5 w-2.5 border-b-2 border-r-2 border-current" />
			</button>
		</div>
	);
});
