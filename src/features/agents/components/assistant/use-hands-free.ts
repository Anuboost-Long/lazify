import { useEffect } from "react";

import type { useVoiceInput } from "../../hooks/use-voice-input";

const SENT_VISIBLE_MS = 900;

export function useHandsFree(
	{ state, press, confirm, discard }: ReturnType<typeof useVoiceInput>,
	listening: boolean,
	stopListening: () => void,
) {
	const failure = state.phase === "failed" ? state.failure.kind : null;

	useEffect(() => {
		if (!listening) return;
		switch (state.phase) {
			case "idle":
				press();
				return;
			case "review":
				confirm();
				return;
			case "sent": {
				const timer = setTimeout(discard, SENT_VISIBLE_MS);
				return () => clearTimeout(timer);
			}
			case "failed":
				if (failure === "nothing-heard") discard();
				else stopListening();
		}
	}, [listening, state.phase, failure, press, confirm, discard, stopListening]);
}
