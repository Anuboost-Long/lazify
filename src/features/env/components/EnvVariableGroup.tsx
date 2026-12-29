import type { ReactNode } from "react";

import { CaptionText } from "@/shared/typography";

interface EnvVariableGroupProps {
	label: string;
	count: number;
	/** Dims the heading for the group that is switched off. */
	muted?: boolean;
	children: ReactNode;
}

/**
 * A titled group of variables.
 *
 * Active and commented-out variables answer different questions — "what is this
 * project running with" versus "what could I turn back on" — so they are read
 * as two lists rather than one list with some rows greyed out. The heading
 * carries the count, which is the number people actually came to check.
 */
export function EnvVariableGroup({ label, count, muted = false, children }: Readonly<EnvVariableGroupProps>) {
	return (
		<section className="border-b border-border last:border-0">
			<header className="sticky top-0 z-10 flex items-center gap-2 border-b border-border bg-bg px-3 py-2">
				<CaptionText tone={muted ? "muted" : "text"} className="font-semibold leading-relaxed">
					{label}
				</CaptionText>

				<span className="rounded-full bg-text/6 px-1.5 text-[11px] leading-4 text-muted tabular-nums">{count}</span>
			</header>

			{/* Rows carry their own padding, so the space between them comes from
          that rather than from a gap — one rhythm instead of two. */}
			<div className="divide-y divide-border">{children}</div>
		</section>
	);
}
