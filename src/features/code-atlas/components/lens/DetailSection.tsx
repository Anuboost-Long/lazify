import type { ReactNode } from "react";

import { Chevron } from "./Chevron";

interface DetailSectionProps {
	title: string;
	count: number;
	/** Said when there is nothing to list, so an empty section is an answer and not a gap. */
	empty: string;
	children: ReactNode;
	/** Starts closed, for a section that backs up the others rather than answering first. */
	folded?: boolean;
}

const HEADING = "flex items-baseline gap-2 text-[11px] font-semibold uppercase tracking-wide text-muted";

export function DetailSection({ title, count, empty, children, folded = false }: Readonly<DetailSectionProps>) {
	if (folded && count)
		return (
			<details className="group border-b border-border py-3 last:border-b-0">
				<summary className={`${HEADING} cursor-pointer focus-visible:outline-2 focus-visible:outline-accent`}>
					<Chevron />
					{title}
					<span className="tabular-nums font-normal">{count}</span>
				</summary>
				<div className="mt-1.5">{children}</div>
			</details>
		);
	return (
		<section className="border-b border-border py-3 last:border-b-0">
			<h3 className={`mb-1.5 ${HEADING}`}>
				{title}
				<span className="tabular-nums font-normal">{count}</span>
			</h3>
			{count ? children : <p className="text-xs text-muted">{empty}</p>}
		</section>
	);
}

/** The heading of a detail pane: the thing's name, then where it lives. */
export function DetailHeader({ title, children }: Readonly<{ title: string; children?: ReactNode }>) {
	return (
		<header className="border-b border-border pb-3">
			<h2 className="break-all font-mono text-sm font-semibold text-text">{title}</h2>
			{children}
		</header>
	);
}
