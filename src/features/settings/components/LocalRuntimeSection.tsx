import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import type { EnvironmentSummary } from "@/shared/types/lazify";

import { RuntimeCard } from "./RuntimeCard";
import { SectionLabel } from "./SectionLabel";
import { SETTINGS_PANEL } from "./settings-layout";

interface LocalRuntimeSectionProps {
	environment: EnvironmentSummary | null;
}

export function LocalRuntimeSection({ environment }: Readonly<LocalRuntimeSectionProps>) {
	const { t } = useTranslation();
	const unavailable = t(translation.GlobalTerm.Unavailable);
	const runtimeItems = [
		{
			label: translation.Settings.NodeRuntime,
			value: environment?.nodeVersion ?? unavailable,
		},
		{
			label: "npm",
			value: environment?.npmVersion ?? unavailable,
		},
		{
			label: "yarn",
			value: environment?.yarnVersion ?? unavailable,
		},
	];

	return (
		<div>
			<SectionLabel>{t(translation.Settings.LocalRuntime)}</SectionLabel>
			<div className={SETTINGS_PANEL}>
				{runtimeItems.map((item) => (
					<RuntimeCard key={item.label} label={item.label} value={item.value} />
				))}
			</div>
		</div>
	);
}
