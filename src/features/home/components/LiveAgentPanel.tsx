import { useTranslation } from "react-i18next";

import type { LiveAgentSession } from "@/features/agents/hooks/use-live-agent-sessions";
import { XTermPanel } from "@/features/workspace/components/XTermPanel";
import { translation } from "@/i18n/translation";
import { CaptionText } from "@/shared/typography";
import { IconButton } from "@/shared/ui/IconButton";
import UiIcon from "@/shared/ui/icons/UiIcon";

interface LiveAgentPanelProps {
	session: LiveAgentSession | null;
	onOpenAgents: (projectPath: string) => void;
}

export function LiveAgentPanel({ session, onOpenAgents }: Readonly<LiveAgentPanelProps>) {
	const { t } = useTranslation();

	if (!session) {
		return (
			<div className="flex items-center gap-3 px-4 py-4">
				<UiIcon name="radar" className="size-5 shrink-0 text-muted" />
				<CaptionText tone="muted">{t(translation.Home.AgentSessionEnded)}</CaptionText>
			</div>
		);
	}

	return (
		<div className="flex h-full min-h-0 flex-col">
			<div className="flex shrink-0 items-center gap-2 border-b border-border px-2.5 py-1.5">
				<CaptionText tone="muted" title={session.projectName} className="min-w-0 flex-1 truncate">
					{session.projectName}
				</CaptionText>

				{session.waiting ? (
					<span className="flex shrink-0 items-center gap-1.5">
						<span aria-hidden className="h-1.5 w-1.5 rounded-full bg-accent motion-safe:animate-pulse" />
						<CaptionText className="text-accent!">{t(translation.Agents.NeedsAttention)}</CaptionText>
					</span>
				) : null}

				<IconButton
					icon="open-new-window"
					title={t(translation.Home.OpenInAgents)}
					aria-label={t(translation.Home.OpenInAgents)}
					onClick={() => onOpenAgents(session.projectPath)}
				/>
			</div>

			<div className="min-h-0 flex-1 bg-terminal p-1.5">
				<XTermPanel runId={session.runId} isActive />
			</div>
		</div>
	);
}
