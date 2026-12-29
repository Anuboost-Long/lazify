import type { ReactNode } from "react";

import UiIcon, { type UiIconName } from "@/shared/ui/icons/UiIcon";

export function PaneHeader({
	icon,
	title,
	summary,
	children,
}: Readonly<{
	icon?: UiIconName;
	/** Leave it out where the surrounding panel already names the pane. */
	title?: string;
	summary?: ReactNode;
	children: ReactNode;
}>) {
	return (
		<div className="flex min-h-12 shrink-0 flex-wrap items-center justify-end gap-2 border-b border-border px-3 py-2">
			{title && (
				<h3 className="mr-auto flex min-w-0 items-center gap-1.5 text-sm font-semibold text-text">
					{icon && <UiIcon name={icon} className="size-3.5 shrink-0 text-muted" />}
					<span className="truncate" title={title}>
						{title}
					</span>
				</h3>
			)}
			{summary && <div className="mr-auto flex min-w-0 flex-wrap items-center gap-2">{summary}</div>}
			{children}
		</div>
	);
}
