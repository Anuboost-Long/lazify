import clsx from "clsx";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { useAccentColor } from "@/shared/hooks/use-accent-color";
import type { AccentColor } from "@/shared/hooks/use-accent-color";
import { Tooltip } from "@/shared/ui/Tooltip";

import { SectionLabel } from "./SectionLabel";
import { SettingRow } from "./SettingRow";
import { accentOptions } from "./settings-config";
import { SETTINGS_PANEL } from "./settings-layout";

export function AccentColorSection() {
	const { t } = useTranslation();
	const { accentColor, setAccentColor } = useAccentColor();
	const current = accentOptions.find((option) => option.id === accentColor);

	return (
		<div>
			<SectionLabel>{t(translation.Settings.AccentColor)}</SectionLabel>
			<div className={SETTINGS_PANEL}>
				<SettingRow label={t(translation.Settings.Color)} description={t(translation.Settings.AccentColorDesc)}>
					<div className="flex flex-wrap items-center gap-2">
						{current && <span className="mr-1 text-sm text-text">{t(current.label)}</span>}
						{accentOptions.map((accent) => (
							// The swatch is colour and nothing else, so its name lives here.
							<Tooltip key={accent.id} content={t(accent.label)} side="top">
								<button
									type="button"
									aria-label={t(accent.label)}
									aria-pressed={accentColor === accent.id}
									onClick={() => setAccentColor(accent.id as AccentColor)}
									className={clsx(
										"size-6 rounded-full transition-opacity duration-100",
										accent.color,
										accentColor === accent.id
											? "ring-2 ring-accent ring-offset-2 ring-offset-soft"
											: "opacity-60 hover:opacity-100",
									)}
								/>
							</Tooltip>
						))}
					</div>
				</SettingRow>
			</div>
		</div>
	);
}
