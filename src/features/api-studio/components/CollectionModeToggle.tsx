import clsx from "clsx";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";

import type { CollectionMode } from "../custom-collection";

interface CollectionModeToggleProps {
	mode: CollectionMode;
	discoveredCount: number;
	customCount: number;
	onChange: (mode: CollectionMode) => void;
}

const MODES: Array<{ id: CollectionMode; label: string }> = [
	{ id: "discovered", label: translation.ApiStudio.FromProject },
	{ id: "custom", label: translation.ApiStudio.CustomCollection },
];

export function CollectionModeToggle({
	mode,
	discoveredCount,
	customCount,
	onChange,
}: Readonly<CollectionModeToggleProps>) {
	const { t } = useTranslation();

	return (
		<div className="flex min-w-0 items-center gap-1">
			{MODES.map((option) => {
				const selected = option.id === mode;
				const count = option.id === "discovered" ? discoveredCount : customCount;

				return (
					<button
						key={option.id}
						type="button"
						aria-pressed={selected}
						onClick={() => onChange(option.id)}
						className={clsx(
							"flex min-w-0 items-center gap-1.5 border-b-2 px-1 py-1 text-[11px] font-medium",
							"transition-colors",
							selected ? "border-accent text-text" : "border-transparent text-muted hover:text-text",
						)}
					>
						<span title={t(option.label)} className="truncate">
							{t(option.label)}
						</span>
						{count > 0 ? <span className="shrink-0 tabular-nums text-[11px] text-muted">{count}</span> : null}
					</button>
				);
			})}
		</div>
	);
}
