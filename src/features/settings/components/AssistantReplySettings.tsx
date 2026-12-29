import { useEffect, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";

import {
	ASSISTANT_AGENTS,
	ASSISTANT_MODELS,
	assistantSettings,
	SPEED,
	subscribeAssistantSettings,
	updateAssistantSettings,
	VOLUME,
} from "@/features/agents/lib/assistant/assistant-settings";
import { translation } from "@/i18n/translation";
import { listAgentAccounts, type AgentAccount } from "@/shared/lib/agents/accounts-store";

import { RangeControl } from "./RangeControl";
import { SectionLabel } from "./SectionLabel";
import { SelectChip } from "./SelectChip";
import { SettingRow } from "./SettingRow";
import { SETTINGS_PANEL } from "./settings-layout";
import { ToggleSwitch } from "./ToggleSwitch";

const DEFAULT_CHOICE = "";

export function AssistantReplySettings() {
	const { t } = useTranslation();
	const { speed, volume, textReplies } = useSyncExternalStore(subscribeAssistantSettings, assistantSettings);

	return (
		<div>
			<SectionLabel>{t(translation.Settings.AssistantReplies)}</SectionLabel>
			<div className={SETTINGS_PANEL}>
				<div>
					<SettingRow label={t(translation.Settings.SpeechSpeed)} description={t(translation.Settings.SpeechSpeedDesc)}>
						<RangeControl
							label={t(translation.Settings.SpeechSpeed)}
							value={speed}
							{...SPEED}
							display={`${speed.toFixed(1)}×`}
							onChange={(next) => updateAssistantSettings({ speed: next })}
						/>
					</SettingRow>
				</div>
				<div>
					<SettingRow
						label={t(translation.Settings.SpeechVolume)}
						description={t(translation.Settings.SpeechVolumeDesc)}
					>
						<RangeControl
							label={t(translation.Settings.SpeechVolume)}
							value={volume}
							{...VOLUME}
							display={`${Math.round(volume * 100)}%`}
							onChange={(next) => updateAssistantSettings({ volume: next })}
						/>
					</SettingRow>
				</div>
				<div>
					<SettingRow label={t(translation.Settings.TextReplies)} description={t(translation.Settings.TextRepliesDesc)}>
						<ToggleSwitch enabled={textReplies} onChange={(on) => updateAssistantSettings({ textReplies: on })} />
					</SettingRow>
				</div>
			</div>
		</div>
	);
}

const AGENT_NAMES: Record<string, string> = { claude: "Claude", codex: "Codex" };
const modelName = (id: string) => (id.startsWith("gpt") ? id : id[0].toUpperCase() + id.slice(1));

export function AssistantAgentSettings() {
	const { t } = useTranslation();
	const { agent: chosenAgent, model, accountId } = useSyncExternalStore(subscribeAssistantSettings, assistantSettings);
	const agent = chosenAgent || ASSISTANT_AGENTS[0];
	const [accounts, setAccounts] = useState<AgentAccount[]>([]);
	const [signedIn, setSignedIn] = useState<ReadonlySet<string> | null>(null);

	useEffect(() => {
		let current = true;
		void listAgentAccounts()
			.then((stored) => current && setAccounts(stored.accounts))
			.catch(() => undefined);
		void globalThis.lazify
			.listAccountDetails()
			.then(
				(details) =>
					current &&
					setSignedIn(
						new Set(details.filter((entry) => entry.email).map((entry) => `${entry.agentId}:${entry.accountId}`)),
					),
			)
			.catch(() => undefined);
		return () => {
			current = false;
		};
	}, []);

	const usable = accounts.filter((account) => account.id === accountId || signedIn?.has(`${agent}:${account.id}`));

	return (
		<div>
			<SectionLabel>{t(translation.Settings.AssistantAgent)}</SectionLabel>
			<div className={SETTINGS_PANEL}>
				<div>
					<SettingRow
						label={t(translation.Settings.AssistantAgentChoice)}
						description={t(translation.Settings.AssistantAgentChoiceDesc)}
					>
						<SelectChip
							value={agent}
							onChange={(next) =>
								updateAssistantSettings({
									agent: next,
									model: DEFAULT_CHOICE,
									accountId: !signedIn || signedIn.has(`${next}:${accountId}`) ? accountId : DEFAULT_CHOICE,
								})
							}
							options={ASSISTANT_AGENTS.map((id) => ({ id, label: AGENT_NAMES[id] }))}
						/>
					</SettingRow>
				</div>
				<div>
					<SettingRow
						label={t(translation.Settings.AssistantModel)}
						description={t(translation.Settings.AssistantModelDesc)}
					>
						<SelectChip
							value={ASSISTANT_MODELS[agent].includes(model) ? model : DEFAULT_CHOICE}
							onChange={(next) => updateAssistantSettings({ model: next })}
							options={[
								{ id: DEFAULT_CHOICE, label: t(translation.Settings.AssistantDefault) },
								...ASSISTANT_MODELS[agent].map((id) => ({ id, label: modelName(id) })),
							]}
						/>
					</SettingRow>
				</div>
				<div>
					<SettingRow
						label={t(translation.Settings.AssistantAccount)}
						description={t(translation.Settings.AssistantAccountDesc)}
					>
						<SelectChip
							value={usable.some((account) => account.id === accountId) ? accountId : DEFAULT_CHOICE}
							onChange={(next) => updateAssistantSettings({ accountId: next })}
							options={[
								{ id: DEFAULT_CHOICE, label: t(translation.Settings.AssistantActiveAccount) },
								...usable.map(({ id, label }) => ({ id, label })),
							]}
						/>
					</SettingRow>
				</div>
			</div>
		</div>
	);
}
