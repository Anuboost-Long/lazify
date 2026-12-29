import clsx from "clsx";
import { useTranslation } from "react-i18next";

import { SmallText } from "@/shared/typography";
import UiIcon, { type UiIconName } from "@/shared/ui/icons/UiIcon";
import { Tooltip } from "@/shared/ui/Tooltip";

export interface SegmentedTab<TId extends string> {
	id: TId;
	/** Translation key — the control calls t() itself. */
	label: string;
	/** Omit it where the label says it all. */
	icon?: UiIconName;
	/** Shown as a count beside the label, when there is one worth showing. */
	badge?: number;
	/** Already translated; shown on hover, for a segment whose label alone does not explain it. */
	hint?: string;
	/** Stays in the control and keeps its hint, but can't be chosen. aria-disabled rather than disabled, so the hint still shows on hover. */
	disabled?: boolean;
}

interface SegmentedTabsProps<TId extends string> {
	tabs: SegmentedTab<TId>[];
	active: TId;
	onSelect: (id: TId) => void;
	/** "compact" is 28px tall, to sit in the shell's top bar beside its other controls. */
	size?: "regular" | "compact";
}

/**
 * A segmented control that reads as one object rather than a row of buttons:
 * the track is a single pill, and the active segment lifts out of it with the
 * app's accent and a filled icon.
 */
export function SegmentedTabs<TId extends string>({
	tabs,
	active,
	onSelect,
	size = "regular",
}: Readonly<SegmentedTabsProps<TId>>) {
	const { t } = useTranslation();

	return (
		<div
			className={clsx(
				"flex min-w-0 items-center rounded-full border border-border bg-soft",
				size === "compact" ? "gap-0.5 p-0.5" : "gap-1 p-1",
			)}
		>
			{tabs.map((tab) => {
				const selected = tab.id === active;

				const button = (
					<button
						key={tab.id}
						type="button"
						onClick={() => {
							if (!tab.disabled) onSelect(tab.id);
						}}
						aria-pressed={selected}
						aria-disabled={tab.disabled || undefined}
						className={clsx(
							"flex min-w-0 items-center rounded-full pointer-coarse:min-h-11 pointer-coarse:min-w-11 focus-visible:outline-2 focus-visible:outline-accent motion-safe:transition-colors",
							size === "compact" ? "gap-1.5 px-3 py-0.5" : "gap-2 px-4 py-1.5",
							selected ? "bg-accent/14 font-semibold text-text" : "text-muted hover:bg-text/4 hover:text-text",
							tab.disabled && "cursor-not-allowed opacity-50 hover:bg-transparent! hover:text-muted!",
						)}
					>
						{tab.icon ? <UiIcon name={tab.icon} filled={selected} className="h-3.5 w-3.5 shrink-0" /> : null}
						<SmallText as="span" title={tab.hint ? undefined : t(tab.label)} className="truncate text-inherit!">
							{t(tab.label)}
						</SmallText>

						{tab.badge ? (
							<span
								className={clsx(
									"shrink-0 rounded-full px-1.5 text-[11px] font-semibold leading-4",
									"bg-text/8 text-muted tabular-nums",
								)}
							>
								{tab.badge}
							</span>
						) : null}
					</button>
				);

				return tab.hint ? (
					<Tooltip key={tab.id} content={tab.hint} side="bottom">
						{button}
					</Tooltip>
				) : (
					button
				);
			})}
		</div>
	);
}
