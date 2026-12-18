import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";

import type { ScreenGroup, ScreenRow } from "../../lib/lens-model";
import { CatalogRow, matchesQuery } from "./CatalogRow";
import { Chevron } from "./Chevron";
import { ConfidenceTag } from "./SourceLink";

const T = translation.CodeAtlas;

interface ScreenListProps {
	query: string;
	selectedId: string | null;
	onSelect: (id: string) => void;
}

function ScreenLine({
	screen,
	selected,
	onSelect,
}: Readonly<{ screen: ScreenRow; selected: boolean; onSelect: () => void }>) {
	const { t } = useTranslation();
	return (
		<CatalogRow selected={selected} onSelect={onSelect}>
			<span className="min-w-0 flex-1 truncate font-mono">{screen.name}</span>
			<ConfidenceTag confidence={screen.confidence} />
			{screen.calls ? (
				<span className="shrink-0 tabular-nums text-muted">{t(T.CallsCount, { count: screen.calls })}</span>
			) : null}
		</CatalogRow>
	);
}

/** Screens grouped by the first part of their route, each group folded away when it has nothing matching. */
export function ScreenCatalog({
	groups,
	query,
	selectedId,
	onSelect,
}: Readonly<ScreenListProps & { groups: ScreenGroup[] }>) {
	return (
		<div className="flex flex-col">
			{groups.map((group) => {
				const screens = group.screens.filter((screen) => matchesQuery(query, screen.name, screen.at.path));
				if (screens.length === 0) return null;
				const title = [group.project, group.segment ?? group.screens[0]?.name].filter(Boolean).join("  ");
				return (
					<details
						key={group.key}
						open={Boolean(query) || screens.some((screen) => screen.id === selectedId) || groups.length === 1}
						className="group border-b border-border"
					>
						<summary className="flex cursor-pointer items-baseline gap-2 bg-soft px-3 py-1.5 text-[11px] font-semibold text-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent">
							<Chevron />
							<span className="min-w-0 flex-1 truncate font-mono">{title}</span>
							<span className="tabular-nums">{screens.length}</span>
						</summary>
						{screens.map((screen) => (
							<ScreenLine
								key={screen.id}
								screen={screen}
								selected={selectedId === screen.id}
								onSelect={() => onSelect(screen.id)}
							/>
						))}
					</details>
				);
			})}
		</div>
	);
}

/** The screens that reach at least one API call, flat. */
export function JourneyList({
	screens,
	query,
	selectedId,
	onSelect,
}: Readonly<ScreenListProps & { screens: ScreenRow[] }>) {
	return (
		<div className="flex flex-col">
			{screens
				.filter((screen) => matchesQuery(query, screen.name, screen.at.path))
				.map((screen) => (
					<ScreenLine
						key={screen.id}
						screen={screen}
						selected={selectedId === screen.id}
						onSelect={() => onSelect(screen.id)}
					/>
				))}
		</div>
	);
}
