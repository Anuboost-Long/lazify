import clsx from "clsx";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";

import type { SavedRoute } from "../types";
import { MethodBadge } from "./MethodBadge";

interface RouteRowProps {
	route: SavedRoute;
	selected: boolean;
	foundByLastScan: boolean;
	onSelect: (routeId: string) => void;
}

export function RouteRow({ route, selected, foundByLastScan, onSelect }: Readonly<RouteRowProps>) {
	const { t } = useTranslation();

	return (
		<button
			type="button"
			onClick={() => onSelect(route.id)}
			className={clsx(
				"flex w-full items-baseline gap-2 pointer-coarse:min-h-11 rounded-lg px-2 py-1.5 text-left",
				"transition-colors",
				selected ? "bg-accent/10" : "hover:bg-text/4",
			)}
		>
			<MethodBadge method={route.method} className="min-w-12" />
			<span className="min-w-0 flex-1">
				<span
					title={route.path}
					className={clsx("block truncate font-mono text-xs", selected ? "font-semibold text-text" : "text-text")}
				>
					{route.path}
				</span>
				{foundByLastScan ? (
					<span className="mr-1 text-[11px] font-semibold text-success">{t(translation.ApiStudio.NewRoute)}</span>
				) : null}
				{route.summary || route.source.filePath ? (
					<span
						title={route.summary || route.source.filePath || undefined}
						className="block truncate text-[11px] leading-4 text-muted"
					>
						{route.summary || <span aria-hidden>{route.source.filePath?.split("/").pop()}</span>}
					</span>
				) : null}
			</span>
		</button>
	);
}
