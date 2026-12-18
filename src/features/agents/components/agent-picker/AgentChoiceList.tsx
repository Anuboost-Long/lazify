import clsx from "clsx";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import type { AgentDescriptor } from "@/shared/lib/agents/agent-registry";
import { BodyText, CaptionText, OverlineText } from "@/shared/typography";
import UiIcon from "@/shared/ui/icons/UiIcon";

import { AgentGlyph } from "../AgentGlyph";
import { AccountChoice } from "./AccountChoice";

export interface AgentChoiceListProps {
	agents: AgentDescriptor[];
	projectPath: string;
	onSelect: (agentId: string) => void;
	onDelete: (event: React.MouseEvent, agentId: string) => void;
	onBrowse: () => void;
	onCreate: () => void;
}

export function AgentChoiceList({
	agents,
	projectPath,
	onSelect,
	onDelete,
	onBrowse,
	onCreate,
}: Readonly<AgentChoiceListProps>) {
	const { t } = useTranslation();
	const availableAgents = agents.filter((agent) => agent.available);
	const unavailableAgents = agents.filter((agent) => !agent.available);

	const agentRow = (agent: AgentDescriptor, compact = false) => (
		<div
			key={agent.id}
			className={clsx(
				"group relative flex items-center gap-3 border-b border-border pl-4 pr-3 last:border-b-0",
				compact ? "min-h-12" : "min-h-14",
				agent.available ? "transition-colors hover:bg-accent/5" : "opacity-45",
			)}
		>
			{agent.available ? (
				<span className="absolute inset-y-0 left-0 w-0.5 bg-transparent group-hover:bg-accent" />
			) : null}
			<button
				type="button"
				disabled={!agent.available}
				onClick={() => onSelect(agent.id)}
				className="flex min-w-0 flex-1 items-center justify-between gap-3 py-2 text-left disabled:cursor-not-allowed"
			>
				<div className="flex min-w-0 items-center gap-3">
					<AgentGlyph
						agentId={agent.id}
						image={agent.image}
						className={clsx("shrink-0", compact ? "h-[18px] w-[18px]" : "h-5 w-5")}
					/>
					<BodyText className={clsx("truncate", !agent.available && "text-muted")}>{agent.label}</BodyText>
				</div>

				{agent.available ? (
					<UiIcon
						name="arrow-right"
						className="h-4 w-4 shrink-0 text-muted transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-accent"
					/>
				) : (
					<CaptionText tone="muted" className="shrink-0 text-[11px]">
						{t(translation.Agents.NotInstalled)}
					</CaptionText>
				)}
			</button>

			{agent.custom ? (
				<button
					type="button"
					aria-label={t(translation.Agents.RemoveAgent)}
					onClick={(event) => onDelete(event, agent.id)}
					className={clsx(
						"shrink-0 rounded-md p-1.5 text-muted transition-colors duration-150",
						"hover:bg-error/10 hover:text-error",
					)}
				>
					<UiIcon name="trash" className="h-4 w-4" />
				</button>
			) : null}
		</div>
	);

	return (
		<div className="flex flex-col">
			<div className="border-b border-border px-5 py-3">
				<AccountChoice />
			</div>

			<div className="px-5 pb-2 pt-3">
				<CaptionText tone="muted">{t(translation.Agents.ChooseAgentDesc)}</CaptionText>
			</div>

			<div className="border-y border-border">{availableAgents.map((agent) => agentRow(agent))}</div>

			{unavailableAgents.length > 0 ? (
				<div className="border-b border-border">
					<OverlineText className="px-5 py-2 text-[10px] text-muted">Other agents</OverlineText>
					<div>{unavailableAgents.map((agent) => agentRow(agent, true))}</div>
				</div>
			) : null}

			<div className="grid grid-cols-1 divide-y divide-border sm:grid-cols-2 sm:divide-x sm:divide-y-0">
				{projectPath ? (
					<button
						type="button"
						onClick={() => onBrowse()}
						className="flex items-center justify-center gap-2 px-4 py-3 text-muted transition-colors duration-150 hover:bg-soft hover:text-accent active:scale-[0.98]"
					>
						<UiIcon name="refresh-circle" className="h-4 w-4" />
						<BodyText>{t(translation.Agents.ResumeSession)}</BodyText>
					</button>
				) : null}
				<button
					type="button"
					onClick={() => onCreate()}
					className="flex items-center justify-center gap-2 px-4 py-3 text-muted transition-colors duration-150 hover:bg-soft hover:text-accent active:scale-[0.98]"
				>
					<UiIcon name="plus" className="h-4 w-4" />
					<BodyText>{t(translation.Agents.AddCustomAgent)}</BodyText>
				</button>
			</div>
		</div>
	);
}
