import clsx from "clsx";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";

import type { AgentRailTab } from "./AgentTabBar";
import { RailButton } from "./AgentToolRail";

interface AgentMonitorRailProps {
	railTab: AgentRailTab | null;
	onToggleRail: (tab: AgentRailTab) => void;

	targetLabel: string | null;

	changeCount: number;
	activityUnread: number;

	onPickPath: (() => void) | null;
	onOpenConsole: () => void;

	vertical?: boolean;
}

export function AgentMonitorRail({
	railTab,
	onToggleRail,
	targetLabel,
	changeCount,
	activityUnread,
	onPickPath,
	onOpenConsole,
	vertical = false,
}: Readonly<AgentMonitorRailProps>) {
	const { t } = useTranslation();
	const scoped = targetLabel !== null;
	const tooltipSide = vertical ? "left" : "bottom";
	const groupBreak = (
		<span aria-hidden className={clsx("shrink-0 bg-border", vertical ? "my-1 h-px w-5" : "mx-1 h-5 w-px")} />
	);

	const forTarget = (label: string) =>
		scoped ? `${label} — ${targetLabel}` : `${label} (${t(translation.Agents.MonitorNoTarget)})`;

	return (
		<div
			data-tour="monitor-tools"
			className={clsx(
				"flex shrink-0 items-center gap-0.5 px-1",
				vertical && "h-full w-10 flex-col border-l border-border py-2",
			)}
		>
			<RailButton
				tooltipSide={tooltipSide}
				icon="journal-page"
				caption={vertical ? undefined : t(translation.Agents.Changes)}
				label={forTarget(t(translation.Agents.Changes))}
				selected={railTab === "changes"}
				badge={changeCount}
				disabled={!scoped}
				onClick={() => onToggleRail("changes")}
			/>

			<RailButton
				tooltipSide={tooltipSide}
				icon="git-branch"
				label={forTarget(t(translation.Agents.GitChanges))}
				selected={railTab === "git"}
				disabled={!scoped}
				onClick={() => onToggleRail("git")}
			/>

			<RailButton
				tooltipSide={tooltipSide}
				icon="folder"
				caption={vertical ? undefined : t(translation.Agents.Files)}
				label={forTarget(t(translation.Agents.Files))}
				selected={railTab === "files"}
				disabled={!scoped}
				onClick={() => onToggleRail("files")}
			/>

			<RailButton
				tooltipSide={tooltipSide}
				icon="key"
				label={forTarget(t(translation.EnvPane.Title))}
				selected={railTab === "env"}
				disabled={!scoped}
				onClick={() => onToggleRail("env")}
			/>

			<RailButton
				tooltipSide={tooltipSide}
				icon="check-circle"
				label={forTarget(t(translation.Tasks.Title))}
				selected={railTab === "tasks"}
				disabled={!scoped}
				onClick={() => onToggleRail("tasks")}
			/>

			{groupBreak}

			<RailButton
				tooltipSide={tooltipSide}
				icon="terminal"
				caption={vertical ? undefined : t(translation.Agents.Console)}
				label={forTarget(t(translation.Agents.Console))}
				selected={false}
				disabled={!scoped}
				onClick={onOpenConsole}
			/>

			<RailButton
				tooltipSide={tooltipSide}
				icon="folder-plus"
				label={forTarget(t(translation.Agents.PathToAgent))}
				selected={false}
				disabled={!onPickPath}
				onClick={() => onPickPath?.()}
			/>

			{groupBreak}

			<RailButton
				tooltipSide={tooltipSide}
				icon="bell"
				caption={vertical ? undefined : t(translation.Agents.Activity)}
				label={t(translation.Agents.Activity)}
				selected={railTab === "activity"}
				badge={activityUnread}
				onClick={() => onToggleRail("activity")}
			/>

			<RailButton
				tooltipSide={tooltipSide}
				icon="activity"
				caption={vertical ? undefined : t(translation.Agents.Usage)}
				label={t(translation.Agents.Usage)}
				selected={railTab === "usage"}
				onClick={() => onToggleRail("usage")}
			/>
		</div>
	);
}
