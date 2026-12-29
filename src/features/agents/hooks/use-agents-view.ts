import { useCallback, useState } from "react";

import type { AgentMode } from "@/features/agent-chat/components/workspace/ModeSwitch";

const STORAGE_KEY = "lazify.agents-view";

export function useAgentsView() {
	const [view, setView] = useState<AgentMode>(() =>
		localStorage.getItem(STORAGE_KEY) === "chat" ? "chat" : "monitor",
	);

	const choose = useCallback((next: AgentMode) => {
		localStorage.setItem(STORAGE_KEY, next);
		setView(next);
	}, []);

	return [view, choose] as const;
}
