import clsx from "clsx";
import type { ReactNode } from "react";

interface CatalogRowProps {
	selected: boolean;
	onSelect: () => void;
	children: ReactNode;
}

/** One selectable line of a catalog. */
export function CatalogRow({ selected, onSelect, children }: Readonly<CatalogRowProps>) {
	return (
		<button
			type="button"
			onClick={onSelect}
			aria-current={selected ? "true" : undefined}
			className={clsx(
				"flex w-full items-baseline gap-2 px-3 py-1.5 text-left text-xs",
				"focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent",
				selected ? "bg-accent/12 text-text" : "text-text hover:bg-text/5",
			)}
		>
			{children}
		</button>
	);
}

/** A case-blind "does any of these contain what was typed". */
export function matchesQuery(query: string, ...texts: (string | null | undefined)[]) {
	const needle = query.trim().toLowerCase();
	return !needle || texts.some((text) => text?.toLowerCase().includes(needle));
}
