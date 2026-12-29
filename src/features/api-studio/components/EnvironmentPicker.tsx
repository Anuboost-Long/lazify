import clsx from "clsx";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { SelectInput } from "@/shared/ui/form/SelectInput";
import UiIcon from "@/shared/ui/icons/UiIcon";

import type { ApiEnvironment } from "../types";

interface EnvironmentPickerProps {
	environments: ApiEnvironment[];
	activeId: string;
	missingCount: number;
	onSelect: (id: string) => void;
	onManage: () => void;
}

export function EnvironmentPicker({
	environments,
	activeId,
	missingCount,
	onSelect,
	onManage,
}: Readonly<EnvironmentPickerProps>) {
	const { t } = useTranslation();

	return (
		<div
			className={clsx(
				"flex h-10 min-w-0 max-w-full items-center rounded-lg border border-border",
				"bg-soft transition-colors focus-within:border-accent",
			)}
		>
			<SelectInput
				variant="bare"
				icon="key"
				value={activeId}
				onChange={onSelect}
				aria-label={t(translation.ApiStudio.SwitchEnvironment)}
				className="h-full w-fit! rounded-r-none! font-medium"
				options={environments.map((environment) => ({ value: environment.id, label: environment.name }))}
			/>

			<button
				type="button"
				onClick={onManage}
				title={t(translation.ApiStudio.Environment)}
				aria-label={t(translation.ApiStudio.Environment)}
				className={clsx(
					"flex h-full items-center gap-1.5 rounded-r-lg border-l border-border px-2.5",
					"text-muted transition-colors hover:text-accent",
				)}
			>
				<UiIcon name="settings" className="h-3.5 w-3.5" />
				{missingCount > 0 ? (
					<span aria-hidden className="rounded-full bg-warning/15 px-1.5 text-[11px] font-semibold text-warning">
						{missingCount}
					</span>
				) : null}
			</button>
		</div>
	);
}
