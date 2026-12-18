import clsx from "clsx";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";

import type { VoiceState } from "../../hooks/use-voice-input";

export type NoticeState = Extract<VoiceState, { phase: "sent" | "failed" }>;

interface VoiceNoticeProps {
	state: NoticeState;
	onDismiss: () => void;
}

export function useNoticeText(state: NoticeState) {
	const { t } = useTranslation();
	if (state.phase === "sent") return t(translation.Agents.VoiceSent);
	const { failure } = state;
	switch (failure.kind) {
		case "microphone-refused":
			return t(translation.Agents.VoiceErrorMicRefused);
		case "speech-refused":
			return failure.setting === "dictation"
				? t(translation.Agents.VoiceErrorDictation)
				: t(translation.Agents.VoiceErrorSpeechRecognition);
		case "locale-unsupported":
			return t(translation.Agents.VoiceErrorLocale, { locale: failure.locale });
		case "model-download":
			return t(translation.Agents.VoiceErrorModelDownload);
		case "busy":
			return t(translation.Agents.VoiceErrorBusy);
		case "no-input-device":
			return t(translation.Agents.VoiceErrorNoInput);
		case "nothing-heard":
			return t(translation.Agents.VoiceErrorNothingHeard);
		case "assistant-missing":
			return t(translation.Agents.VoiceErrorAssistantMissing);
		case "failed":
			return t(translation.Agents.VoiceErrorFailed);
	}
}

export function VoiceNotice({ state, onDismiss }: Readonly<VoiceNoticeProps>) {
	const { t } = useTranslation();
	const text = useNoticeText(state);
	const failed = state.phase === "failed";
	const textClass = clsx("min-w-0 flex-1 text-sm", failed ? "text-error" : "text-text");

	return (
		<div className="flex items-center gap-3 rounded-xl border border-border bg-soft px-3 py-2">
			{failed ? (
				<p role="alert" className={textClass}>
					{text}
				</p>
			) : (
				<output className={textClass}>{text}</output>
			)}
			<button
				type="button"
				onClick={onDismiss}
				className={clsx(
					"inline-flex h-11 shrink-0 items-center rounded-xl px-3",
					"text-sm font-medium text-muted hover:text-text",
					"focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
				)}
			>
				{t(translation.Agents.VoiceDismiss)}
			</button>
		</div>
	);
}
