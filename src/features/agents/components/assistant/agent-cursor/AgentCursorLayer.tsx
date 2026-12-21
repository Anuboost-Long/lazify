import { useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";

import { cursorAway, cursorView, subscribeCursor, takeOverFromAgent } from "../../../lib/app-control/cursor";
import { leadershipVersion, liveLeaders, subscribeLeadership } from "../../../lib/swarm/swarm-leaders";
import { AgentCursor } from "./AgentCursor";

export function AgentCursorLayer() {
	const { target, caption } = useSyncExternalStore(subscribeCursor, cursorView);
	const { t } = useTranslation();
	const away = useSyncExternalStore(subscribeCursor, cursorAway);
	useSyncExternalStore(subscribeLeadership, leadershipVersion);
	return (
		<AgentCursor
			caption={caption}
			name={t(translation.Agents.AssistantName)}
			started={!away && liveLeaders().length > 0}
			target={target}
			onTakeover={takeOverFromAgent}
		/>
	);
}
