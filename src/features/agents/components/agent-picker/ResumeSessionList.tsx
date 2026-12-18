import clsx from "clsx";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import type { AgentSessionSummary } from "@/shared/lib/agents/agent-sessions";
import { BodyText, CaptionText } from "@/shared/typography";
import UiIcon from "@/shared/ui/icons/UiIcon";

import { AgentGlyph } from "../AgentGlyph";

export interface ResumeSessionListProps {
	sessions: AgentSessionSummary[] | null;
	resumable: AgentSessionSummary[];
	onSelect: (agentId: string, resumeSessionId?: string) => void;
}

export function ResumeSessionList({ sessions, resumable, onSelect }: Readonly<ResumeSessionListProps>) {
	const { t } = useTranslation();

	const rows = () => {
		if (sessions === null) {
			return <CaptionText tone="muted">{t(translation.GlobalTerm.Loading)}</CaptionText>;
		}

		if (resumable.length === 0) {
			return <CaptionText tone="muted">{t(translation.Agents.ResumeSessionEmpty)}</CaptionText>;
		}

		return resumable.map((session) => (
			<button
				key={`${session.agentId}-${session.sessionId}`}
				type="button"
				onClick={() => onSelect(session.agentId, session.sessionId)}
				className={clsx(
					"group relative flex w-full items-center gap-3 border-b border-border px-4 py-2.5 pl-5 text-left last:border-b-0",
					"transition-colors duration-150 hover:bg-accent/5",
				)}
			>
				<span className="absolute inset-y-0 left-0 w-0.5 bg-transparent group-hover:bg-accent" />
				<AgentGlyph agentId={session.agentId} className="h-5 w-5 shrink-0" />

				<div className="min-w-0 flex-1">
					<BodyText className="truncate">{session.title || t(translation.Agents.ResumeSessionUntitled)}</BodyText>
					<CaptionText tone="muted">
						{new Date(session.updatedAt).toLocaleString([], {
							month: "short",
							day: "numeric",
							hour: "2-digit",
							minute: "2-digit",
						})}
					</CaptionText>
				</div>

				<UiIcon
					name="arrow-right"
					className="h-4 w-4 shrink-0 text-muted transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-accent"
				/>
			</button>
		));
	};

	return (
		<div className="flex max-h-[60vh] flex-col overflow-y-auto">
			<CaptionText tone="muted" className="px-5 py-3">
				{t(translation.Agents.ResumeSessionDesc)}
			</CaptionText>

			<div className="border-y border-border">{rows()}</div>
		</div>
	);
}
