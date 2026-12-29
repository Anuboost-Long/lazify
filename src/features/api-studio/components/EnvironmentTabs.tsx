import clsx from "clsx";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import UiIcon from "@/shared/ui/icons/UiIcon";

import type { ApiEnvironment } from "../types";

interface EnvironmentTabsProps {
	environments: ApiEnvironment[];
	activeId: string;
	onSelect: (id: string) => void;
	onAdd: () => void;
	onDuplicate: () => void;
	onRemove: (id: string) => void;
}

export function EnvironmentTabs({
	environments,
	activeId,
	onSelect,
	onAdd,
	onDuplicate,
	onRemove,
}: Readonly<EnvironmentTabsProps>) {
	const { t } = useTranslation();

	return (
		<div className="flex flex-wrap items-center gap-1.5">
			{environments.map((environment) => (
				<button
					key={environment.id}
					title={environment.name}
					aria-pressed={environment.id === activeId}
					type="button"
					onClick={() => onSelect(environment.id)}
					className={clsx(
						"min-h-8 max-w-full truncate rounded-md pointer-coarse:min-h-11 px-2.5 text-xs font-medium transition-colors",
						environment.id === activeId
							? "bg-accent/10 font-semibold text-text"
							: "text-muted hover:bg-text/4 hover:text-text",
					)}
				>
					{environment.name}
				</button>
			))}

			<button
				type="button"
				onClick={onAdd}
				title={t(translation.ApiStudio.AddEnvironment)}
				className="flex size-8 pointer-coarse:size-11 items-center justify-center rounded-lg text-muted transition-colors hover:text-accent"
			>
				<UiIcon name="plus" className="h-3.5 w-3.5" />
			</button>

			<button
				type="button"
				onClick={onDuplicate}
				title={t(translation.ApiStudio.DuplicateEnvironment)}
				className="flex size-8 pointer-coarse:size-11 items-center justify-center rounded-lg text-muted transition-colors hover:text-accent"
			>
				<UiIcon name="multi-window" className="h-3.5 w-3.5" />
			</button>

			{environments.length > 1 ? (
				<button
					type="button"
					onClick={() => onRemove(activeId)}
					title={t(translation.ApiStudio.DeleteEnvironment)}
					className="flex size-8 pointer-coarse:size-11 items-center justify-center rounded-lg text-muted transition-colors hover:text-error"
				>
					<UiIcon name="trash" className="h-3.5 w-3.5" />
				</button>
			) : null}
		</div>
	);
}
