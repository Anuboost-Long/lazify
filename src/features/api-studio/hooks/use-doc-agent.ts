import { useCallback, useEffect, useRef, useState } from "react";

const COLS = 100;
const ROWS = 28;

export function useDocAgent(projectPath: string) {
	const [runId, setRunId] = useState<string | null>(null);
	const [pending, setPending] = useState<string | null>(null);
	const [picking, setPicking] = useState(false);
	const starting = useRef(false);
	const running = useRef<string | null>(null);
	/** Counts up when a start is no longer wanted, so a session that opens after that is ended. */
	const attempt = useRef(0);

	const end = useCallback(() => {
		attempt.current += 1;

		if (running.current) void globalThis.lazify.stopScript(running.current).catch(() => undefined);

		running.current = null;
	}, []);

	useEffect(() => end, [end]);

	const stop = useCallback(() => {
		end();
		starting.current = false;
		setRunId(null);
		setPending(null);
		setPicking(false);
	}, [end]);

	return {
		runId,
		pending,
		picking,
		ask: (prompt: string) => {
			setPending(prompt);

			if (!runId) setPicking(true);
		},
		start: async (agentId: string, resumeSessionId?: string) => {
			attempt.current += 1;
			starting.current = true;
			setPicking(false);

			const wanted = attempt.current;

			try {
				const started = await globalThis.lazify.openAgentTerminal(
					agentId,
					projectPath,
					COLS,
					ROWS,
					resumeSessionId,
					true,
				);

				if (wanted !== attempt.current) {
					void globalThis.lazify.stopScript(started.runId).catch(() => undefined);
					return;
				}

				running.current = started.runId;
				setRunId(started.runId);
			} catch {
				if (wanted === attempt.current) setPending(null);
			} finally {
				if (wanted === attempt.current) starting.current = false;
			}
		},
		sent: () => setPending(null),
		/** The picker closes itself on choosing one, so a start in flight keeps its prompt. */
		cancelPicking: () => {
			setPicking(false);

			if (!starting.current) setPending(null);
		},
		stop,
	};
}

export type DocAgentApi = ReturnType<typeof useDocAgent>;
