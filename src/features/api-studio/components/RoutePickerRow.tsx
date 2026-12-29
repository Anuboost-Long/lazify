import clsx from "clsx";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import UiIcon from "@/shared/ui/icons/UiIcon";

import type { SavedRoute } from "../types";
import { MethodBadge } from "./MethodBadge";

interface RoutePickerRowProps {
	route: SavedRoute;
	picked: boolean;
	held: boolean;
	onToggle: () => void;
}

export function RoutePickerRow({ route, picked, held, onToggle }: Readonly<RoutePickerRowProps>) {
	const { t } = useTranslation();
	const marked = held || picked;

	return (
		<label
			className={clsx(
				"flex w-full pointer-coarse:min-h-11 items-center gap-2 rounded-lg px-2 py-1.5 text-left",
				"transition-colors focus-within:ring-2 focus-within:ring-accent/40",
				picked ? "bg-text/4" : null,
				held ? "cursor-not-allowed opacity-55" : "cursor-pointer hover:bg-text/5",
			)}
		>
			<input type="checkbox" checked={marked} disabled={held} onChange={onToggle} className="sr-only" />
			{marked ? (
				<UiIcon name="check-circle" filled className="h-4 w-4 shrink-0 text-accent" />
			) : (
				<span className="h-4 w-4 shrink-0 rounded-full border border-border" />
			)}
			<MethodBadge method={route.method} className="min-w-12" />
			<span title={route.path} className="min-w-0 flex-1 truncate font-mono text-xs text-text">
				{route.path}
			</span>
			{held ? (
				<span className="shrink-0 text-[11px] text-muted">{t(translation.ApiStudio.AlreadyInFolder)}</span>
			) : null}
			{!held && route.summary ? (
				<span title={route.summary} className="min-w-0 w-2/5 truncate text-[11px] text-muted">
					{route.summary}
				</span>
			) : null}
		</label>
	);
}
