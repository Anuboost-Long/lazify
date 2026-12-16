import clsx from "clsx";
import type { ComponentPropsWithoutRef } from "react";

import UiIcon, { type UiIconName } from "./icons/UiIcon";
import { Tooltip, type TooltipSide } from "./Tooltip";

interface IconButtonProps extends ComponentPropsWithoutRef<"button"> {
	icon: UiIconName;
	iconClassName?: string;
	/** Which way the tooltip opens. Toolbar buttons usually want the default. */
	tooltipSide?: TooltipSide;
}

/**
 * An icon-only button, which is exactly the kind that needs a label somewhere.
 *
 * `title` is honoured as a real tooltip rather than the native one: every caller
 * already passes it, and the native attribute ignored the *Show tooltips*
 * setting and took a second to appear. The attribute itself is dropped so the
 * two do not both fire.
 */
export function IconButton({
	icon,
	iconClassName,
	className,
	title,
	tooltipSide,
	"aria-label": label,
	...props
}: IconButtonProps) {
	return (
		<Tooltip content={title ?? label} side={tooltipSide}>
			<button
				type="button"
				aria-label={label ?? (props["aria-labelledby"] ? undefined : title)}
				className={clsx(
					"flex items-center justify-center rounded-sm p-1 transition-colors",
					"text-muted hover:bg-black/6 hover:text-text",
					"dark:hover:bg-white/8",
					"disabled:cursor-not-allowed disabled:opacity-40",
					className,
				)}
				{...props}
			>
				<UiIcon name={icon} className={clsx("h-3.5 w-3.5", iconClassName)} />
			</button>
		</Tooltip>
	);
}
