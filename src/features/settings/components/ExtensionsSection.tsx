import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { useExtensions } from "@/shared/hooks/use-extensions";
import { CaptionText, SmallText } from "@/shared/typography";
import { LabelButton } from "@/shared/ui/LabelButton";

import { ExtensionCard } from "./ExtensionCard";
import { settingsLabels } from "./labels";
import { SectionLabel } from "./SectionLabel";
import { SETTINGS_ACTION, SETTINGS_PANEL } from "./settings-layout";

export function ExtensionsSection() {
	const { t, i18n } = useTranslation();
	const { extensions, loading, busyId, jobs, error, refresh, install, remove, setEnabled } = useExtensions(true);

	return (
		<div>
			<SectionLabel
				description={t(translation.Extensions.Description)}
				action={
					<LabelButton
						className={SETTINGS_ACTION}
						disabled={loading}
						onClick={refresh}
						label={loading ? translation.Extensions.Checking : translation.Extensions.CheckForUpdates}
					/>
				}
			>
				{t(translation.Extensions.Title)}
			</SectionLabel>
			<div className={SETTINGS_PANEL}>
				{error ? (
					<SmallText role="alert" tone="error" className="py-3">
						{error}
					</SmallText>
				) : null}
				{!extensions.length && !error ? (
					<SmallText role="status" className="py-3">
						{loading ? t(translation.Extensions.Checking) : settingsLabels(i18n.language).extensionsEmpty}
					</SmallText>
				) : null}
				{extensions.map((extension) => (
					<ExtensionCard
						key={extension.entry.id}
						extension={extension}
						busy={busyId === extension.entry.id}
						job={jobs[extension.entry.id]}
						onInstall={() => install(extension.entry.id)}
						onRemove={() => remove(extension.entry.id)}
						onToggle={(enabled) => setEnabled(extension.entry.id, enabled)}
					/>
				))}
			</div>

			<CaptionText tone="muted" className="mt-3 block">
				{t(translation.Extensions.SourceNote)}
			</CaptionText>
		</div>
	);
}
