import clsx from "clsx";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import UiIcon from "@/shared/ui/icons/UiIcon";

const T = translation.CodeAtlas;

interface HoloPanelProps {
	side: "left" | "right";
	/** Already translated; names the panel in its header and on the button that brings it back. */
	title: string;
	open: boolean;
	onToggle: () => void;
	width: string;
	children: ReactNode;
}

/** A sidebar floating over the hologram: full height while open, a single button on its edge when hidden. */
export function HoloPanel({ side, title, open, onToggle, width, children }: Readonly<HoloPanelProps>) {
	const { t } = useTranslation();
	const edge = side === "left" ? "left-3" : "right-3";
	const label = `${t(open ? T.HidePanel : T.ShowPanel)}: ${title}`;
	const toggle = (
		<button
			type="button"
			onClick={onToggle}
			aria-expanded={open}
			aria-label={label}
			title={label}
			className="grid h-7 w-7 place-items-center rounded-md text-muted hover:bg-text/5 hover:text-text focus-visible:outline-2 focus-visible:outline-accent"
		>
			<UiIcon name={open ? "minus" : "sidebar-expand"} className="h-3.5 w-3.5" />
		</button>
	);

	if (!open)
		return (
			<div className={clsx("absolute top-3 z-20 rounded-lg border border-border bg-bg/80 backdrop-blur-md", edge)}>
				{toggle}
			</div>
		);
	return (
		<section
			aria-label={title}
			className={clsx(
				"absolute inset-y-3 z-20 flex flex-col overflow-hidden rounded-xl border border-border bg-bg/80 backdrop-blur-md",
				edge,
				width,
			)}
		>
			<header className="flex h-8 shrink-0 items-center justify-between border-b border-border pl-3 pr-1">
				<h2 className="text-xs font-semibold text-text">{title}</h2>
				{toggle}
			</header>
			<div className="flex min-h-0 flex-1 flex-col">{children}</div>
		</section>
	);
}
