import clsx from "clsx";

import { MonoText } from "@/shared/typography";

interface ScriptAppTabsProps {
	apps: Array<{ folder: string; label: string; isRunning?: boolean }>;
	selectedFolder: string;
	onSelect: (folder: string) => void;
}

/** One button per app in a multi-app project; the selected app's scripts show below. */
export function ScriptAppTabs({ apps, selectedFolder, onSelect }: Readonly<ScriptAppTabsProps>) {
	return (
		<div className="flex items-center gap-0.5 overflow-x-auto border-b border-border bg-soft px-1 py-1 scrollbar-none">
			{apps.map(({ folder, label, isRunning }) => {
				const isSelected = folder === selectedFolder;

				return (
					<button
						key={folder}
						type="button"
						aria-pressed={isSelected}
						onClick={() => onSelect(folder)}
						className={clsx(
							"flex shrink-0 items-center gap-1.5 border-b-2 px-2 py-1.5 transition-colors",
							"focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-accent/50",
							isSelected
								? "border-accent bg-text/4 text-text"
								: "border-transparent text-muted hover:bg-text/4 hover:text-text",
						)}
					>
						{isRunning && <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-accent" />}
						<MonoText as="span" className="text-[11px] font-semibold">
							{label}
						</MonoText>
					</button>
				);
			})}
		</div>
	);
}
