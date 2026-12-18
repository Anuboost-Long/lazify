import clsx from "clsx";
import type { ReactNode } from "react";

import UiIcon from "@/shared/ui/icons/UiIcon";
import { Tooltip } from "@/shared/ui/Tooltip";

interface SidePanelProps {
	side: "left" | "right";
	open: boolean;
	title: string;
	/** Already translated, with its shortcut, e.g. "Hide explorer ( [ )". */
	toggleLabel: string;
	onToggle: () => void;
	/** Shown while collapsed: the few controls worth keeping one click away. */
	rail: ReactNode;
	/** Tailwind width of the open panel; its content keeps this width while the panel slides. */
	width: "w-60" | "w-80" | "w-96";
	children: ReactNode;
}

/**
 * A side panel that floats over the map and folds into a slim rail on its own edge
 * instead of vanishing, so the map gets the room and the panel stays one click from coming back.
 */
export function SidePanel({
	side,
	open,
	title,
	toggleLabel,
	onToggle,
	rail,
	width,
	children,
}: Readonly<SidePanelProps>) {
	const icon = open === (side === "left") ? "sidebar-collapse" : "sidebar-expand";

	const toggle = (
		<Tooltip content={toggleLabel} side={side === "left" ? "right" : "left"}>
			<button
				type="button"
				onClick={onToggle}
				aria-label={toggleLabel}
				aria-expanded={open}
				className={clsx(
					"flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted transition-colors",
					"hover:bg-text/8 hover:text-text focus-visible:outline-2 focus-visible:outline-accent",
				)}
			>
				<UiIcon name={icon} className={clsx("h-4 w-4", side === "right" && "-scale-x-100")} />
			</button>
		</Tooltip>
	);

	return (
		<div
			className={clsx(
				"absolute z-20 flex flex-col overflow-hidden rounded-xl border border-accent/25 bg-bg/70 backdrop-blur-md",
				"shadow-[0_0_32px_-12px_var(--color-accent)] transition-[width] duration-200 ease-out motion-reduce:transition-none",
				side === "left" ? "left-3" : "right-3",
				open ? clsx("inset-y-3", width) : "top-3 w-11",
			)}
		>
			{open ? (
				<div className={clsx("flex min-h-0 flex-1 flex-col", width)}>
					<div
						className={clsx(
							"flex h-10 shrink-0 items-center gap-2 border-b border-border px-2",
							side === "right" && "flex-row-reverse",
						)}
					>
						{toggle}
						<span className="min-w-0 flex-1 truncate px-1 text-[11px] font-semibold uppercase tracking-wide text-muted">
							{title}
						</span>
					</div>
					{children}
				</div>
			) : (
				<div className="flex min-h-0 flex-1 flex-col items-center gap-1 py-1.5">
					{toggle}
					<div className="my-1 h-px w-6 bg-border" />
					{rail}
				</div>
			)}
		</div>
	);
}

/** One icon on a collapsed rail; its tooltip names what it opens. */
export function RailButton({
	label,
	active = false,
	color,
	onClick,
	children,
	side,
}: Readonly<{
	label: string;
	active?: boolean;
	color?: string;
	onClick: () => void;
	children: ReactNode;
	side: "left" | "right";
}>) {
	return (
		<Tooltip content={label} side={side === "left" ? "right" : "left"}>
			<button
				type="button"
				onClick={onClick}
				aria-label={label}
				aria-current={active ? "true" : undefined}
				style={{ color }}
				className={clsx(
					"flex h-8 w-8 items-center justify-center rounded-md text-sm transition-colors",
					"focus-visible:outline-2 focus-visible:outline-accent",
					active ? "bg-text/10" : "hover:bg-text/6",
				)}
			>
				{children}
			</button>
		</Tooltip>
	);
}
