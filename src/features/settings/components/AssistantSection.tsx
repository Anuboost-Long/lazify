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
import { normalizeLanguage } from "@/i18n/i18n";
import { translation } from "@/i18n/translation";
import { listVoices, onVoiceFilesDragging, onVoiceFilesDropped } from "@/platform/tts";
import { SmallText } from "@/shared/typography";
import { LabelButton } from "@/shared/ui/LabelButton";

import { AssistantPersonalitySettings } from "./AssistantPersonalitySettings";
import { AssistantAgentSettings, AssistantReplySettings } from "./AssistantReplySettings";
import { ImportVoiceModal } from "./ImportVoiceModal";
import { settingsLabels } from "./labels";
import { SectionLabel } from "./SectionLabel";
import { SettingRow } from "./SettingRow";
import { SETTINGS_ACTION, SETTINGS_PANEL } from "./settings-layout";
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
			<div className="flex flex-wrap items-center gap-2">
				{inUse ? (
					<SmallText tone="accent" className="font-semibold">
						{t(translation.Settings.VoiceInUse)}
					</SmallText>
				) : (
					<LabelButton
						className={SETTINGS_ACTION}
						variant="accent"
						label={translation.Settings.VoiceUse}
						onClick={() => chooseVoice(voiceId)}
					/>
				)}
				<LabelButton
					className={SETTINGS_ACTION}
					label={translation.Settings.VoiceRemove}
					onClick={() => void deleteVoice(voiceId).catch(() => undefined)}
				/>
			</div>
		);
	if (status && "percent" in status)
		return (
			<div className="flex flex-wrap items-center gap-3">
				<SmallText role="status" className="tabular-nums">
					{t(translation.Settings.VoiceDownloading, { percent: status.percent })}
				</SmallText>
				<LabelButton
					className={SETTINGS_ACTION}
					label={translation.GlobalTerm.Cancel}
					onClick={() => void cancelVoiceDownload(voiceId).catch(() => undefined)}
				/>
			</div>
		);
	return (
		<LabelButton
			className={SETTINGS_ACTION}
			label={translation.Settings.VoiceDownload}
			onClick={() => void addVoice(voiceId)}
		/>
	);
}

const DISPLAY_LOCALES = { en: "en", cn: "zh", kh: "km" };

/** An imported voice's saved language can be anything, and `of` throws on a tag it can't read. */
function languageName(names: Intl.DisplayNames, tag: string) {
	try {
		return names.of(tag) ?? tag;
	} catch {
		return tag;
	}
}

export function AssistantSection() {
	const { t, i18n } = useTranslation();
	const { enabled, setup, voiceId, voices } = useSyncExternalStore(subscribeSpokenReplies, spokenReplies);
	const languageNames = new Intl.DisplayNames(DISPLAY_LOCALES[normalizeLanguage(i18n.language)], { type: "language" });
	const catalog = listVoices();
	const installed = catalog.filter((voice) => voices[voice.id] === "installed");
	const selected = installed.find((voice) => voice.id === voiceId);
	const hasVoice = voices[voiceId] === "installed";
	const [importProblem, setImportProblem] = useState<PackProblem | "failed" | null>(null);

	const [importOpen, setImportOpen] = useState(false);
	const [dragging, setDragging] = useState(false);
	const [importing, setImporting] = useState(false);

	const finishImport = (outcome: PackProblem | "failed" | "cancelled" | null) => {
		if (outcome === "cancelled") return;
		setImportProblem(outcome);
		setImportOpen(outcome !== null);
	};

	const choose = async (importPicked: typeof importVoicePack) => {
		setImportProblem(null);
		setImporting(true);
		finishImport(await importPicked().catch(() => "failed" as const));
		setImporting(false);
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
		<div className="flex flex-col gap-6">
			<div className={SETTINGS_PANEL}>
				<div>
					<SettingRow
						label={t(translation.Settings.SpokenReplies)}
						description={[
							selected?.name,
							t(hasVoice ? translation.Settings.SpokenRepliesDesc : translation.Settings.SpokenRepliesNeedVoice),
						]
							.filter(Boolean)
							.join(" · ")}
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

			<div>
				<SectionLabel
					action={
						<LabelButton
							className={SETTINGS_ACTION}
							label={translation.Settings.VoiceImport}
							onClick={() => {
								setImportProblem(null);
								setImportOpen(true);
							}}
						/>
					}
				>
					{t(translation.Settings.Voices)}
					<span className="ml-3 text-xs font-normal tabular-nums text-muted">
						{settingsLabels(i18n.language).installed} {installed.length} / {catalog.length}
					</span>
				</SectionLabel>
				<ul className={SETTINGS_PANEL}>
					{catalog.map((voice) => {
						const status = voices[voice.id];
						return (
							<li key={voice.id}>
								<SettingRow
									label={voice.name}
									description={t(translation.Settings.VoiceMeta, {
										language: languageName(languageNames, voice.language),
										size: Math.round(voice.sizeBytes / 1_000_000),
									})}
								>
									<VoiceActions voiceId={voice.id} status={status} inUse={voice.id === voiceId} />
								</SettingRow>
								{status && typeof status === "object" && "percent" in status && (
									<progress
										aria-hidden="true"
										className="mb-2 block h-1 w-full accent-accent"
										max={100}
										value={status.percent}
									/>
								)}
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
				importing={importing}
				problem={importProblem ? t(PACK_PROBLEM_TEXT[importProblem]) : null}
				onChoose={() => void choose(importVoicePack)}
				onChooseFolder={() => void choose(importVoiceFolder)}
				onClose={() => setImportOpen(false)}
			/>
		</div>
	);
}
