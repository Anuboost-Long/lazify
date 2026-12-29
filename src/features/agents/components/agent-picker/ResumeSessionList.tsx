import clsx from "clsx";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import type { AgentSessionSummary } from "@/shared/lib/agents/agent-sessions";
import { BodyText, CaptionText } from "@/shared/typography";

import { AgentGlyph } from "../AgentGlyph";

export interface ResumeSessionListProps {
	sessions: AgentSessionSummary[] | null;
	failure: string | null;
	resumable: AgentSessionSummary[];
	onSelect: (agentId: string, resumeSessionId?: string) => void;
}

export function ResumeSessionList({ sessions, failure, resumable, onSelect }: Readonly<ResumeSessionListProps>) {
	const { t } = useTranslation();

	const rows = () => {
		if (failure) {
			return (
				<p role="alert" className="px-5 py-2 text-xs text-error">
					{failure}
				</p>
			);
		}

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
					"flex w-full items-center gap-3 border-b border-border px-4 py-2.5 pl-5 text-left last:border-b-0",
					"transition-colors hover:bg-text/5 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent",
				)}
			>
				<AgentGlyph agentId={session.agentId} className="h-5 w-5 shrink-0" />

				<div className="min-w-0 flex-1">
					<BodyText title={session.title} className="line-clamp-2 wrap-anywhere">
						{session.title || t(translation.Agents.ResumeSessionUntitled)}
					</BodyText>
					<CaptionText tone="muted">
						{new Date(session.updatedAt).toLocaleString([], {
							month: "short",
							day: "numeric",
							hour: "2-digit",
							minute: "2-digit",
						})}
					</CaptionText>
				</div>

				<span aria-hidden title={session.agentId} className="max-w-1/4 truncate text-xs text-muted">
					{session.agentId}
				</span>
			</button>
		));
	};

	return (
		<div className="flex max-h-[60vh] flex-col overflow-y-auto">
			<CaptionText tone="muted" className="px-5 py-3">
				{t(translation.Agents.ResumeSessionDesc)} {sessions && <span aria-hidden>({resumable.length})</span>}
			</CaptionText>

			<div className="border-y border-border">{rows()}</div>
		</div>
	);
}
