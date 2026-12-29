import clsx from "clsx";
import { useContext } from "react";
import { useTranslation } from "react-i18next";

import { settingsLabels } from "./labels";
import { SettingLabelId } from "./SettingRow";

interface ToggleSwitchProps {
	enabled: boolean;
	disabled?: boolean;
	onChange?: (value: boolean) => void;
}

export function ToggleSwitch({ enabled, disabled, onChange }: Readonly<ToggleSwitchProps>) {
	const { i18n } = useTranslation();
	const labelId = useContext(SettingLabelId);
	const copy = settingsLabels(i18n.language);
	return (
		<span className="inline-flex items-center gap-3 align-middle text-xs text-muted">
			{enabled ? copy.on : copy.off}
			<button
				type="button"
				role="switch"
				aria-checked={enabled}
				aria-labelledby={labelId}
				disabled={disabled}
				onClick={() => onChange?.(!enabled)}
				className={clsx(
					"relative inline-flex h-6 w-11 items-center pointer-coarse:bg-clip-content pointer-coarse:py-2.5 shrink-0 cursor-pointer rounded-full border-2 border-transparent",
					"transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
					"disabled:cursor-not-allowed disabled:opacity-40",
					enabled ? "bg-accent" : "bg-border",
				)}
			>
				<span
					className={clsx(
						"pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white",
						"transition-transform duration-200 motion-reduce:transition-none",
						enabled ? "translate-x-5" : "translate-x-0",
					)}
				/>
			</button>
		</span>
	);
}
