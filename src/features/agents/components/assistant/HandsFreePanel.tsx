import clsx from "clsx";

import UiIcon from "@/shared/ui/icons/UiIcon";

import type { useVoiceInput } from "../../hooks/use-voice-input";
import { VoiceNotice } from "./VoiceNotice";
import { VoiceReview } from "./VoiceReview";

export function HandsFreePanel({
	voice: { state, confirm, discard },
	listening,
	onToggle,
	said,
}: Readonly<{ voice: ReturnType<typeof useVoiceInput>; listening: boolean; onToggle: () => void; said: string }>) {
	const recording = state.phase === "recording";

	return (
		<div className="flex flex-col gap-3">
			<button
				type="button"
				aria-pressed={listening}
				onClick={onToggle}
				className={clsx(
					"flex min-h-11 items-center justify-center gap-2 rounded-xl border px-4 text-sm font-medium transition-colors",
					listening ? "border-error bg-error/10 text-error" : "border-border bg-bg text-text hover:border-accent/50",
					"focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
				)}
			>
				<UiIcon
					name="record"
					filled={listening}
					className={clsx("h-4 w-4", recording && "motion-safe:animate-pulse")}
				/>
				{listening ? "Stop listening" : "Start listening"}
			</button>

			{listening && said ? (
				<p className="text-xs leading-relaxed text-muted">
					<span className="text-text">Heard</span> · {said}
				</p>
			) : null}
			{!listening && state.phase === "idle" ? (
				<p className="text-xs leading-relaxed text-muted">
					Mic stays on until you stop it. When you pause, what you said goes to the assistant.
				</p>
			) : null}
			{!listening && state.phase === "review" ? (
				<VoiceReview text={state.text} onSend={confirm} onDiscard={discard} />
			) : null}
			{state.phase === "failed" || (!listening && state.phase === "sent") ? (
				<VoiceNotice state={state} onDismiss={discard} />
			) : null}
		</div>
	);
}
