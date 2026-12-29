import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { CaptionText, MonoText, SmallText } from "@/shared/typography";
import { IconButton } from "@/shared/ui/IconButton";

interface EnvSummaryBarProps {
	/** The file being shown, or null when the project has none. */
	selected: string | null;
	showName: boolean;
	enabledCount: number;
	disabledCount: number;
	revealed: boolean;
	loading: boolean;
	onToggleReveal: () => void;
	onRefresh: () => void;
	onAdd: () => void;
}

/** Which file is open, how much is in it, and the three things to do to it. */
export function EnvSummaryBar({
	selected,
	showName,
	enabledCount,
	disabledCount,
	revealed,
	loading,
	onToggleReveal,
	onRefresh,
	onAdd,
}: Readonly<EnvSummaryBarProps>) {
	const { t } = useTranslation();

	if (!selected) {
		return loading ? (
			<SmallText tone="muted" className="p-3 leading-relaxed">
				{t(translation.GlobalTerm.Loading)}
			</SmallText>
		) : null;
	}

	const summary =
		disabledCount > 0
			? t(translation.EnvPane.SummaryWithDisabled, {
					count: enabledCount,
					disabled: disabledCount,
				})
			: t(translation.EnvPane.Summary, { count: enabledCount });
	const reveal = revealed ? t(translation.EnvPane.HideValues) : t(translation.EnvPane.ShowValues);

	return (
		<div className="flex shrink-0 items-center gap-1 border-b border-border px-3 py-2 [&_button]:size-7">
			<MonoText
				as="span"
				title={selected}
				className={showName ? "min-w-0 truncate font-semibold text-text!" : "sr-only"}
			>
				{selected}
			</MonoText>

			<CaptionText tone="muted" className={loading ? "min-w-0 truncate" : "sr-only"}>
				{loading ? t(translation.GlobalTerm.Loading) : summary}
			</CaptionText>

			<IconButton
				className="ml-auto"
				icon={revealed ? "shield-check" : "shield-off"}
				title={reveal}
				aria-label={reveal}
				onClick={onToggleReveal}
			/>
			<IconButton
				icon="refresh-circle"
				title={t(translation.GlobalTerm.Refresh)}
				aria-label={t(translation.GlobalTerm.Refresh)}
				iconClassName={loading ? "motion-safe:animate-spin" : undefined}
				onClick={onRefresh}
			/>
			<IconButton
				icon="plus"
				title={t(translation.EnvPane.AddVariable)}
				aria-label={t(translation.EnvPane.AddVariable)}
				onClick={onAdd}
				className="bg-accent/10 text-accent!"
			/>
		</div>
	);
}
