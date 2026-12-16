import { useEffect, useRef } from "react";

import type { useVoiceInput } from "../../hooks/use-voice-input";
import { VoiceControl } from "./VoiceControl";
import { VoiceNotice } from "./VoiceNotice";
import { VoiceReview } from "./VoiceReview";

type AssistantVoiceProps = ReturnType<typeof useVoiceInput>;

export function AssistantVoice({ state, press, release, confirm, discard }: Readonly<AssistantVoiceProps>) {
	const controlRef = useRef<HTMLButtonElement>(null);
	const wasIdle = useRef(true);

	useEffect(() => {
		if (state.phase === "idle" && !wasIdle.current) controlRef.current?.focus();
		wasIdle.current = state.phase === "idle";
	}, [state.phase]);

	let detail = null;
	switch (state.phase) {
		case "review":
			detail = <VoiceReview text={state.text} onSend={confirm} onDiscard={discard} />;
			break;
		case "sent":
		case "failed":
			detail = <VoiceNotice state={state} onDismiss={discard} />;
			break;
	}

	return (
		<div className="flex flex-col items-start gap-3">
			<VoiceControl buttonRef={controlRef} state={state} onPress={press} onRelease={release} />
			{detail}
		</div>
	);
}
