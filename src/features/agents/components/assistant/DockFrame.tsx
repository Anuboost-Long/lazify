import clsx from "clsx";
import type { ReactNode } from "react";

import UiIcon from "@/shared/ui/icons/UiIcon";

import type { Dock } from "./use-dock";

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

export function DockFrame({
	dock,
	title,
	status,
	recording = false,
	children,
}: Readonly<{ dock: Dock; title: string; status: string; recording?: boolean; children: ReactNode }>) {
	const { position, width, open, setOpen, handleProps } = dock;

	return (
		<section
			aria-label={title}
			className={clsx(
				"fixed z-40 flex flex-col overflow-hidden rounded-2xl border bg-soft shadow-panel",
				recording ? "border-error/60" : "border-border",
			)}
			style={{ left: position.x, top: position.y, width }}
		>
			<div className="flex h-12 shrink-0 items-center gap-1 pl-1 pr-1.5">
				<button
					type="button"
					aria-label="Move assistant"
					{...handleProps}
					className={clsx(
						"flex h-10 min-w-0 flex-1 cursor-grab touch-none select-none items-center gap-2.5 rounded-xl px-2.5",
						"text-left active:cursor-grabbing",
						FOCUS,
					)}
				>
					<span
						className={clsx(
							"flex h-7 w-7 shrink-0 items-center justify-center rounded-full",
							recording ? "bg-error/12 text-error" : "bg-accent/12 text-accent",
						)}
					>
						<UiIcon name="sparks" className={clsx("h-4 w-4", recording && "motion-safe:animate-pulse")} />
					</span>
					<span className="min-w-0">
						<span className="block truncate text-sm font-medium leading-4 text-text">{title}</span>
						<span className="block truncate text-[11px] leading-4 text-muted">{status}</span>
					</span>
				</button>
				<button
					type="button"
					aria-label={open ? "Minimize assistant" : "Expand assistant"}
					aria-expanded={open}
					onClick={() => setOpen(!open)}
					className={clsx(
						"flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-muted transition-colors",
						"hover:bg-text/5 hover:text-text",
						FOCUS,
					)}
				>
					<UiIcon name={open ? "minus" : "expand"} className="h-4 w-4" />
				</button>
			</div>

			{open ? (
				<div className="border-t border-border p-4 motion-safe:animate-monitorStageIn motion-reduce:animate-none">
					{children}
				</div>
			) : null}
		</section>
	);
}
