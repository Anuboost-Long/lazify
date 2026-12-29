import clsx from "clsx";
import type { ReactNode } from "react";

import { BodyText, CardTitle, OverlineText, PillText } from "@/shared/typography";
import UiIcon, { type UiIconName } from "@/shared/ui/icons/UiIcon";

interface EditorPaneShellProps {
	icon: UiIconName;
	title: string;
	subtitle: string;
	/** Right-hand status chip: "Editable", "Read only", … */
	badge: string;
	/** Optional control between the title and the badge. */
	headerAction?: ReactNode;
	/**
	 * Open-file tabs. When given they take the header's width in place of the
	 * title/subtitle block, which the active tab already names.
	 */
	tabs?: ReactNode;
	/**
	 * "card" is the standalone pane: own border, radius, fixed height.
	 * "flush" fills a frame that already provides those — the split workbench —
	 * and drops the inset padding so the code itself gets the room.
	 */
	chrome?: "card" | "flush";
	/** Sits under the body at its own height, e.g. the findings panel. */
	footer?: ReactNode;
	children: ReactNode;
}

/**
 * The framing both editor panes share — header, and the surface behind the
 * body. What goes inside is the panes' own business.
 */
export function EditorPaneShell({
	icon,
	title,
	subtitle,
	badge,
	headerAction,
	tabs,
	chrome = "card",
	footer,
	children,
}: Readonly<EditorPaneShellProps>) {
	const flush = chrome === "flush";

	return (
		<div
			className={clsx(
				"flex flex-col overflow-hidden bg-bg",
				flush ? "h-full" : "h-176 rounded-xl border border-border",
			)}
		>
			<div
				className={clsx(
					"flex min-w-0 shrink-0 border-b border-border bg-soft",
					// Tabs run edge to edge and full height, so the header supplies no
					// padding of its own — each tab owns its own hit area.
					tabs ? "h-9 items-stretch" : clsx("items-center gap-2", flush ? "px-4 py-2.5" : "px-5 py-3.5"),
				)}
			>
				{tabs ? (
					<>
						{tabs}
						<div className="flex shrink-0 items-center gap-1.5 pl-2 pr-2">
							{headerAction}
							<PillText title={badge}>{badge}</PillText>
						</div>
					</>
				) : (
					<>
						<UiIcon name={icon} className="h-4 w-4 shrink-0 text-muted" />
						<div className="min-w-0 flex-1">
							<CardTitle title={title} className="truncate text-sm!">
								{title}
							</CardTitle>
							<OverlineText title={subtitle} className="truncate">
								{subtitle}
							</OverlineText>
						</div>
						{headerAction}
						<PillText title={badge} className="max-w-1/3 truncate">
							{badge}
						</PillText>
					</>
				)}
			</div>

			<div className={clsx("min-h-0 flex-1", flush ? "" : "p-5")}>{children}</div>

			{footer}
		</div>
	);
}

export function EditorPaneNotice({
	title,
	description,
	tone = "neutral",
	chrome = "card",
}: Readonly<{
	title: string;
	description?: string;
	tone?: "neutral" | "error";
	chrome?: "card" | "flush";
}>) {
	const isError = tone === "error";
	const flush = chrome === "flush";

	return (
		<div className={clsx("h-full overflow-auto text-left wrap-anywhere", flush && "p-5")}>
			<div className="max-w-md">
				<CardTitle tone={isError ? "error" : "text"} className="text-base!">
					{title}
				</CardTitle>
				{description ? (
					<BodyText tone="muted" className={clsx("mt-1", isError && "whitespace-pre-wrap")}>
						{description}
					</BodyText>
				) : null}
			</div>
		</div>
	);
}
