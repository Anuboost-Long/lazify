import clsx from "clsx";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";

import type { RouteScripts, SavedRoute } from "../types";
import type { RequestTab } from "./RequestDetails";

interface RequestTabsProps {
	route: SavedRoute;
	scripts: RouteScripts;
	active: RequestTab;
	onSelect: (tab: RequestTab) => void;
}

interface TabView {
	id: RequestTab;
	label: string;
	count: number | null;
	marked: boolean;
}

export function tabsFor(route: SavedRoute, scripts: RouteScripts): TabView[] {
	return [
		{
			id: "params",
			label: translation.ApiStudio.Params,
			count: route.parameters?.length ?? 0,
			marked: false,
		},
		{
			id: "headers",
			label: translation.ApiStudio.Headers,
			count: route.headers.length,
			marked: false,
		},
		{
			id: "body",
			label: translation.ApiStudio.Body,
			count: route.requestBody?.variants.length ?? 0,
			marked: false,
		},
		{
			id: "scripts",
			label: translation.ApiStudio.Scripts,
			count: null,
			marked: Boolean(scripts.pre.trim() || scripts.post.trim()),
		},
	];
}

export function RequestTabs({ route, scripts, active, onSelect }: Readonly<RequestTabsProps>) {
	const { t } = useTranslation();

	return (
		<div className="flex overflow-x-auto whitespace-nowrap border-b border-border px-2">
			{tabsFor(route, scripts).map((tab) => (
				<button
					key={tab.id}
					type="button"
					onClick={() => onSelect(tab.id)}
					className={clsx(
						"flex shrink-0 items-center gap-1.5 border-b-2 px-2 py-2 pointer-coarse:min-h-11 focus-visible:-outline-offset-2 text-xs font-medium",
						"transition-colors",
						active === tab.id ? "border-text font-semibold text-text" : "border-transparent text-muted hover:text-text",
					)}
				>
					{t(tab.label)}
					{tab.count ? <span className="tabular-nums text-[11px] text-muted">{tab.count}</span> : null}
					{tab.marked ? <span className="size-1.5 rounded-full bg-accent" aria-hidden /> : null}
				</button>
			))}
		</div>
	);
}
