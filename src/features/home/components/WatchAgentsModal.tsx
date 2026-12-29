import clsx from "clsx";
import { useTranslation } from "react-i18next";

import { SetupChoiceRow } from "@/features/agents/components/monitor/SetupChoiceRow";
import type { LiveAgentSession } from "@/features/agents/hooks/use-live-agent-sessions";
import { translation } from "@/i18n/translation";
import { BodyText, CaptionText, SectionTitle } from "@/shared/typography";
import { BaseModal } from "@/shared/ui/modal/BaseModal";

interface WatchAgentsModalProps {
	open: boolean;
	sessions: LiveAgentSession[];
	onWatch: (runId: string) => void;
	onOpenAgents: () => void;
	onClose: () => void;
}

export function WatchAgentsModal({ open, sessions, onWatch, onOpenAgents, onClose }: Readonly<WatchAgentsModalProps>) {
	const { t } = useTranslation();

	return (
		<BaseModal open={open} onClose={onClose}>
			<div
				className={clsx(
					"flex max-h-[min(36rem,88vh)] w-[440px] max-w-[calc(100vw-2rem)] flex-col",
					"overflow-hidden rounded-xl border border-border bg-soft shadow-panel",
				)}
			>
				<header className="shrink-0 border-b border-border px-5 pb-4 pt-5">
					<CaptionText className="text-muted">{t(translation.Navigation.Agents)}</CaptionText>
					<SectionTitle className="mt-1 text-xl">
						{t(translation.Home.AgentsRunning, { count: sessions.length })}
					</SectionTitle>
					<BodyText className="mt-1 text-xs text-muted">{t(translation.Home.AgentsRunningDesc)}</BodyText>
				</header>

				<div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-5">
					<CaptionText className="text-muted">{t(translation.Home.WatchHere)}</CaptionText>

					{sessions.map((session) => {
						const status = t(session.waiting ? translation.Agents.NeedsAttention : translation.Agents.Running);
						return (
							<button
								type="button"
								key={session.runId}
								aria-label={session.label + " " + (session.waiting ? status : session.projectName + " · " + status)}
								title={[session.label, session.projectPath].join("\n")}
								onClick={() => onWatch(session.runId)}
								className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border px-1 py-2 text-left last:border-none hover:bg-text/5 focus-visible:ring-2 focus-visible:ring-accent"
							>
								<span className="min-w-0 grow basis-36">
									<span className="block truncate text-sm font-semibold text-text">{session.label}</span>
									<span title={session.projectName} className="block truncate text-xs leading-5 text-muted">
										{session.projectName}
									</span>
								</span>
								<span
									className={clsx("text-xs leading-5", session.waiting ? "font-semibold text-accent" : "text-muted")}
								>
									{status}
								</span>
							</button>
						);
					})}
				</div>

				<div className="shrink-0 border-t border-border p-5">
					<SetupChoiceRow
						icon="radar"
						title={t(translation.Home.GoToAgents)}
						subtitle={t(translation.Home.GoToAgentsDesc)}
						onClick={onOpenAgents}
					/>
				</div>
			</div>
		</BaseModal>
	);
}
