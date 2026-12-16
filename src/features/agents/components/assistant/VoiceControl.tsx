import clsx from "clsx";
import type { KeyboardEvent, PointerEvent, Ref } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import UiIcon from "@/shared/ui/icons/UiIcon";

import type { VoiceState } from "../../hooks/use-voice-input";

interface VoiceControlProps {
	state: VoiceState;
	onPress: () => void;
	onRelease: () => void;
	buttonRef?: Ref<HTMLButtonElement>;
}

const HOLD_KEYS = new Set([" ", "Enter"]);

function formatElapsed(elapsedMs: number) {
	const seconds = Math.floor(elapsedMs / 1000);
	return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export function VoiceControl({ state, onPress, onRelease, buttonRef }: Readonly<VoiceControlProps>) {
	const { t } = useTranslation();
	const recording = state.phase === "recording";
	const disabled = state.phase !== "idle" && !recording;

	const handlePointerDown = (event: PointerEvent<HTMLButtonElement>) => {
		event.currentTarget.setPointerCapture(event.pointerId);
		onPress();
	};

	const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
		if (!HOLD_KEYS.has(event.key)) return;
		event.preventDefault();
		if (!event.repeat) onPress();
	};

	const handleKeyUp = (event: KeyboardEvent<HTMLButtonElement>) => {
		if (HOLD_KEYS.has(event.key)) onRelease();
	};

	let label = t(translation.Agents.VoiceRecord);
	if (recording) label = t(translation.Agents.VoiceRecording);
	if (state.phase === "transcribing") label = t(translation.Agents.VoiceTranscribing);

	return (
		<button
			ref={buttonRef}
			type="button"
			disabled={disabled}
			aria-pressed={recording}
			onPointerDown={handlePointerDown}
			onPointerUp={onRelease}
			onPointerCancel={onRelease}
			onPointerLeave={onRelease}
			onKeyDown={handleKeyDown}
			onKeyUp={handleKeyUp}
			onBlur={onRelease}
			onContextMenu={(event) => event.preventDefault()}
			className={clsx(
				"inline-flex h-11 select-none items-center gap-2 rounded-xl",
				"border px-4 text-sm font-medium",
				recording ? "border-error bg-error/10 text-error" : "border-border bg-soft text-text",
				!disabled && !recording && "hover:border-accent/50",
				"disabled:cursor-not-allowed disabled:text-muted",
				"touch-none transition-colors",
				"focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
			)}
		>
			<UiIcon name="record" filled={recording} className={clsx("h-4 w-4", recording && "motion-safe:animate-pulse")} />
			<span>{label}</span>
			{recording ? <span className="tabular-nums">{formatElapsed(state.elapsedMs)}</span> : null}
		</button>
	);
}
