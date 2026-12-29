import { useEffect, useState } from "react";

import type { PtySession } from "@/shared/types/lazify";

/** The running agents, asked for each time `open` turns true. Null until they are known. */
export function useRunningAgents(open: boolean) {
	const [agents, setAgents] = useState<PtySession[] | null>(null);
	const [failed, setFailed] = useState(false);

	useEffect(() => {
		if (!open) return;

		let cancelled = false;
		setAgents(null);
		setFailed(false);

		globalThis.lazify.listSessions().then(
			(sessions) => {
				if (!cancelled) setAgents(sessions.filter((session) => session.isAgent));
			},
			() => {
				if (!cancelled) setFailed(true);
			},
		);

		return () => {
			cancelled = true;
		};
	}, [open]);

	return { agents, failed };
}
