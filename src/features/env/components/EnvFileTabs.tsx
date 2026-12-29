import clsx from "clsx";

import type { EnvFileSummary } from "@/shared/types/lazify";
import { MonoText } from "@/shared/typography";

interface EnvFileTabsProps {
	files: EnvFileSummary[];
	selected: string | null;
	onSelect: (name: string) => void;
}

/**
 * The file switcher, shown only when a project has more than one env file.
 *
 * `.env.local` overriding `.env` is the normal arrangement, and which file a
 * variable lives in decides whether it reaches production — so the name is
 * never implicit, even with a single file (the header says which one).
 */
export function EnvFileTabs({ files, selected, onSelect }: Readonly<EnvFileTabsProps>) {
	if (files.length < 2) return null;

	return (
		<div className="flex shrink-0 gap-1 overflow-x-auto border-b border-border p-1.5">
			{files.map((file) => {
				const active = file.name === selected;

				return (
					<button
						key={file.name}
						type="button"
						onClick={() => onSelect(file.name)}
						className={clsx(
							"flex min-h-7 max-w-full shrink-0 items-center gap-2 rounded-md px-2",
							active ? "bg-accent/10 font-semibold text-accent" : "text-muted hover:bg-text/6 hover:text-text",
						)}
					>
						<MonoText as="span" title={file.name} className="truncate text-inherit!">
							{file.name}
						</MonoText>
						<MonoText as="span" className="shrink-0 tabular-nums">
							{file.variableCount}
						</MonoText>
					</button>
				);
			})}
		</div>
	);
}
