import clsx from "clsx";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { useResolvedTheme } from "@/shared/hooks/use-theme";
import { Typography } from "@/shared/typography";
import UiIcon, { type UiIconName } from "@/shared/ui/icons/UiIcon";

import { ThemePreview } from "./ThemePreview";

interface ThemeOptionCardProps {
	id: string;
	label: string;
	icon: UiIconName;
	selected: boolean;
	onSelect: (themeId: string) => void;
}

export function ThemeOptionCard({ id, label, icon, selected, onSelect }: Readonly<ThemeOptionCardProps>) {
	const { t } = useTranslation();
	const resolved = useResolvedTheme();

	return (
		<button
			type="button"
			aria-pressed={selected}
			onClick={() => onSelect(id)}
			className={clsx(
				"relative flex min-w-0 flex-col items-center gap-2 rounded-xl pb-2",
				"transition-colors",
				"hover:bg-soft",
			)}
		>
			<ThemePreview themeId={selected && id === "system" ? resolved : id} />

			<div className="flex max-w-full items-center gap-2">
				<UiIcon name={icon} className="size-4 shrink-0 text-muted" />
				<Typography
					as="span"
					variant="body"
					title={t(label)}
					className={clsx("truncate font-semibold", selected ? "text-text" : "text-muted")}
				>
					{t(label)}
					{selected && id === "system" && (
						<span aria-hidden="true">
							{" "}
							· {t(resolved === "dark" ? translation.Settings.Dark : translation.Settings.Light)}
						</span>
					)}
				</Typography>
			</div>

			{selected && (
				<span className="absolute right-2 top-2 rounded-md bg-bg p-0.5">
					<UiIcon name="check-circle" className="h-4 w-4 text-accent" />
				</span>
			)}
		</button>
	);
}
