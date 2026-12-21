import { useSyncExternalStore, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { listVoices } from "@/platform/tts";
import type { ContextMenuItem } from "@/shared/ui/ContextMenu";
import { LabelButton } from "@/shared/ui/LabelButton";

import {
	cancelVoiceSetup,
	downloadVoice,
	spokenReplies,
	subscribeSpokenReplies,
	turnOffSpokenReplies,
	turnOnSpokenReplies,
} from "../../lib/assistant/say/spoken-replies";

const FAILURE_TEXT = {
	download: translation.Agents.AssistantSpeakDownloadFailed,
	changed: translation.Agents.AssistantSpeakVoiceChanged,
	voice: translation.Agents.AssistantSpeakUnavailable,
};

export function useSpokenReplies() {
	const { t } = useTranslation();
	const { enabled, speaking, setup, voiceId } = useSyncExternalStore(subscribeSpokenReplies, spokenReplies);

	let prompt: ReactNode = null;
	let notice: string | null = null;
	switch (setup?.step) {
		case "confirm":
			prompt = (
				<div className="flex flex-col gap-1.5">
					<span>
						{t(translation.Agents.AssistantSpeakDownloadAsk, {
							size: Math.round((listVoices().find((voice) => voice.id === voiceId)?.sizeBytes ?? 0) / 1_000_000),
						})}
					</span>
					<span className="flex gap-2">
						<LabelButton
							variant="accent"
							label={translation.Agents.AssistantSpeakDownload}
							onClick={() => void downloadVoice()}
						/>
						<LabelButton label={translation.GlobalTerm.Cancel} onClick={cancelVoiceSetup} />
					</span>
				</div>
			);
			break;
		case "downloading":
			prompt = t(translation.Agents.AssistantSpeakDownloading, { percent: setup.percent });
			break;
		case "failed":
			notice = t(FAILURE_TEXT[setup.reason]);
	}

	const menuItem: ContextMenuItem = {
		key: "speak",
		label: enabled ? t(translation.Agents.AssistantSpeakOff) : t(translation.Agents.AssistantSpeakOn),
		onSelect: enabled ? turnOffSpokenReplies : () => void turnOnSpokenReplies(),
	};

	return { enabled, speaking, prompt, notice, menuItem };
}
