import { useEffect, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";

import {
	addVoice,
	cancelVoiceDownload,
	chooseVoice,
	deleteVoice,
	importVoiceFiles,
	importVoiceFolder,
	importVoicePack,
	refreshVoices,
	spokenReplies,
	subscribeSpokenReplies,
	turnOffSpokenReplies,
	turnOnSpokenReplies,
	type VoiceStatus,
} from "@/features/agents/lib/assistant/say/spoken-replies";
import type { PackProblem } from "@/features/agents/lib/assistant/say/voice-pack";
import { translation } from "@/i18n/translation";
import { listVoices, onVoiceFilesDragging, onVoiceFilesDropped } from "@/platform/tts";
import { SmallText } from "@/shared/typography";
import { LabelButton } from "@/shared/ui/LabelButton";

import { AssistantPersonalitySettings } from "./AssistantPersonalitySettings";
import { AssistantAgentSettings, AssistantReplySettings } from "./AssistantReplySettings";
import { ImportVoiceModal } from "./ImportVoiceModal";
import { SectionLabel } from "./SectionLabel";
import { SettingRow } from "./SettingRow";
import { ToggleSwitch } from "./ToggleSwitch";

const FAILURE_TEXT = {
	download: translation.Settings.VoiceDownloadFailed,
	changed: translation.Settings.VoiceChanged,
};

const PACK_PROBLEM_TEXT = {
	"no-manifest": translation.Settings.VoicePackNoManifest,
	unreadable: translation.Settings.VoicePackUnreadable,
	unsupported: translation.Settings.VoicePackUnsupported,
	incomplete: translation.Settings.VoicePackIncomplete,
	"no-reference": translation.Settings.VoicePackNoReference,
	"bad-reference": translation.Settings.VoicePackBadReference,
	"bad-model": translation.Settings.VoicePackBadModel,
	"trained-needs-folder": translation.Settings.VoicePackTrainedNeedsFolder,
	failed: translation.Settings.VoicePackFailed,
};

function VoiceActions({ voiceId, status, inUse }: Readonly<{ voiceId: string; status?: VoiceStatus; inUse: boolean }>) {
	const { t } = useTranslation();
	if (status === "installed")
		return (
			<div className="flex items-center gap-2">
				{inUse ? (
					<SmallText tone="accent" className="font-semibold">
						{t(translation.Settings.VoiceInUse)}
					</SmallText>
				) : (
					<LabelButton variant="accent" label={translation.Settings.VoiceUse} onClick={() => chooseVoice(voiceId)} />
				)}
				<LabelButton
					label={translation.Settings.VoiceRemove}
					onClick={() => void deleteVoice(voiceId).catch(() => undefined)}
				/>
			</div>
		);
	if (status && "percent" in status)
		return (
			<div className="flex items-center gap-3">
				<SmallText role="status" className="tabular-nums">
					{t(translation.Settings.VoiceDownloading, { percent: status.percent })}
				</SmallText>
				<LabelButton
					label={translation.GlobalTerm.Cancel}
					onClick={() => void cancelVoiceDownload(voiceId).catch(() => undefined)}
				/>
			</div>
		);
	return <LabelButton label={translation.Settings.VoiceDownload} onClick={() => void addVoice(voiceId)} />;
}

export function AssistantSection() {
	const { t, i18n } = useTranslation();
	const { enabled, setup, voiceId, voices } = useSyncExternalStore(subscribeSpokenReplies, spokenReplies);
	const languageNames = new Intl.DisplayNames(i18n.language, { type: "language" });
	const hasVoice = voices[voiceId] === "installed";
	const [importProblem, setImportProblem] = useState<PackProblem | "failed" | null>(null);

	const [importOpen, setImportOpen] = useState(false);
	const [dragging, setDragging] = useState(false);

	const finishImport = (outcome: PackProblem | "failed" | "cancelled" | null) => {
		if (outcome === "cancelled") return;
		setImportProblem(outcome);
		setImportOpen(outcome !== null);
	};

	const chooseFiles = async () => {
		setImportProblem(null);
		finishImport(await importVoicePack().catch(() => "failed" as const));
	};

	const chooseFolder = async () => {
		setImportProblem(null);
		finishImport(await importVoiceFolder().catch(() => "failed" as const));
	};

	useEffect(() => {
		const stopDrop = onVoiceFilesDropped(async (files, folderId) => {
			setImportProblem(null);
			finishImport(files ? await importVoiceFiles(files, folderId).catch(() => "failed" as const) : "failed");
		});
		const stopDrag = onVoiceFilesDragging(setDragging);
		return () => {
			stopDrop();
			stopDrag();
		};
	}, []);

	useEffect(() => {
		void refreshVoices().catch(() => undefined);
	}, []);

	return (
		<div className="flex flex-col gap-8">
			<div>
				<div className="rounded-2xl border border-border bg-soft px-5">
					<SettingRow
						label={t(translation.Settings.SpokenReplies)}
						description={t(
							hasVoice ? translation.Settings.SpokenRepliesDesc : translation.Settings.SpokenRepliesNeedVoice,
						)}
					>
						<ToggleSwitch
							enabled={enabled}
							disabled={!hasVoice}
							onChange={(on) => (on ? void turnOnSpokenReplies() : turnOffSpokenReplies())}
						/>
					</SettingRow>
					{setup?.step === "failed" && setup.reason === "voice" ? (
						<SmallText role="alert" tone="error" className="pb-4">
							{t(translation.Agents.AssistantSpeakUnavailable)}
						</SmallText>
					) : null}
				</div>
			</div>

			<AssistantReplySettings />
			<AssistantAgentSettings />
			<AssistantPersonalitySettings />

			<div className="border-t border-border pt-6">
				<SectionLabel
					action={
						<LabelButton
							label={translation.Settings.VoiceImport}
							onClick={() => {
								setImportProblem(null);
								setImportOpen(true);
							}}
						/>
					}
				>
					{t(translation.Settings.Voices)}
				</SectionLabel>
				<ul className="divide-y divide-border rounded-2xl border border-border bg-soft">
					{listVoices().map((voice) => {
						const status = voices[voice.id];
						return (
							<li key={voice.id} className="px-5">
								<SettingRow
									label={voice.name}
									description={t(translation.Settings.VoiceMeta, {
										language: languageNames.of(voice.language),
										size: Math.round(voice.sizeBytes / 1_000_000),
									})}
								>
									<VoiceActions voiceId={voice.id} status={status} inUse={voice.id === voiceId} />
								</SettingRow>
								{voice.credit ? <SmallText className="pb-4">{voice.credit}</SmallText> : null}
								{typeof status === "object" && "failed" in status ? (
									<SmallText role="alert" tone="error" className="pb-4">
										{t(FAILURE_TEXT[status.failed])}
									</SmallText>
								) : null}
							</li>
						);
					})}
				</ul>
			</div>
			<ImportVoiceModal
				open={importOpen}
				dragging={dragging}
				problem={importProblem ? t(PACK_PROBLEM_TEXT[importProblem]) : null}
				onChoose={() => void chooseFiles()}
				onChooseFolder={() => void chooseFolder()}
				onClose={() => setImportOpen(false)}
			/>
		</div>
	);
}
