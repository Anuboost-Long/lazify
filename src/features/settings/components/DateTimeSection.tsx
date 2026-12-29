import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { useClockStyle } from "@/shared/hooks/use-clock-style";
import { useDateTimeFormat } from "@/shared/hooks/use-date-time-format";

import { SectionLabel } from "./SectionLabel";
import { SelectChip } from "./SelectChip";
import { SettingRow } from "./SettingRow";
import type { ClockStyleId, DateFormatId, TimeFormatId } from "./settings-config";
import { CLOCK_STYLE_OPTIONS, DATE_FORMAT_OPTIONS, TIME_FORMAT_OPTIONS } from "./settings-config";
import { SETTINGS_PANEL } from "./settings-layout";

export function DateTimeSection() {
	const { t } = useTranslation();
	const { dateFormat, setDateFormat, timeFormat, setTimeFormat } = useDateTimeFormat();
	const { clockStyle, setClockStyle } = useClockStyle();

	return (
		<div>
			<SectionLabel>{t(translation.Settings.DateTime)}</SectionLabel>
			<div className={SETTINGS_PANEL}>
				<div>
					<SettingRow label={t(translation.Settings.DateFormat)} description={t(translation.Settings.DateFormatDesc)}>
						<SelectChip
							options={DATE_FORMAT_OPTIONS}
							value={dateFormat}
							onChange={(id) => setDateFormat(id as DateFormatId)}
						/>
					</SettingRow>
				</div>
				<div>
					<SettingRow label={t(translation.Settings.TimeFormat)} description={t(translation.Settings.TimeFormatDesc)}>
						<SelectChip
							options={TIME_FORMAT_OPTIONS}
							value={timeFormat}
							onChange={(id) => setTimeFormat(id as TimeFormatId)}
						/>
					</SettingRow>
				</div>
				<div>
					<SettingRow label={t(translation.Settings.ClockStyle)} description={t(translation.Settings.ClockStyleDesc)}>
						<SelectChip
							options={CLOCK_STYLE_OPTIONS}
							value={clockStyle}
							onChange={(id) => setClockStyle(id as ClockStyleId)}
						/>
					</SettingRow>
				</div>
			</div>
		</div>
	);
}
