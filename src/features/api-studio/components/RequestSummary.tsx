import clsx from "clsx";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { resolveVariable, variablesForRoute } from "@/shared/lib/api-studio/environment";
import UiIcon from "@/shared/ui/icons/UiIcon";

import type { ApiVariable, SavedRoute } from "../types";
import { MethodBadge } from "./MethodBadge";
import { RouteNeedsRow } from "./RouteNeedsRow";

interface RequestSummaryProps {
	route: SavedRoute;
	/** The URL as it will be sent, base included. */
	url: string;
	baseUrl: string;
	variables: ApiVariable[];
	values: Record<string, string>;
	readOnly?: boolean;
	onOpenEnvironment: () => void;
	onOpenSource: () => void;
}

function sourceLabel(route: SavedRoute) {
	const { filePath, line } = route.source;
	if (!filePath) return null;

	return line ? `${filePath}:${line}` : filePath;
}

export function RequestSummary({
	route,
	url,
	baseUrl,
	variables,
	values,
	readOnly = false,
	onOpenEnvironment,
	onOpenSource,
}: Readonly<RequestSummaryProps>) {
	const { t } = useTranslation();
	const needed = variablesForRoute(route);
	const source = sourceLabel(route);

	return (
		<div className="flex flex-col gap-1.5 border-b border-border px-4 pb-3">
			<div className="flex min-w-0 items-center gap-3 rounded-md bg-text/4 px-3 py-2">
				<MethodBadge method={route.method} className="border-r border-border pr-3" />
				<p title={url} className="min-w-0 flex-1 truncate font-mono text-xs text-text">
					<span className="text-muted">{baseUrl}</span>
					{url.slice(baseUrl.length)}
				</p>
			</div>

			{!readOnly && !baseUrl ? (
				<p className="text-xs leading-5 text-muted">{t(translation.ApiStudio.SetBaseUrl)}</p>
			) : null}

			{readOnly ? null : (
				<RouteNeedsRow
					names={needed}
					unset={needed.filter((name) => !resolveVariable(variables, values, name))}
					onOpenEnvironment={onOpenEnvironment}
				/>
			)}

			<div className="flex flex-wrap items-center gap-x-2 gap-y-1 empty:hidden">
				{route.summary ? <span className="wrap-anywhere text-xs leading-5 text-muted">{route.summary}</span> : null}

				{source ? (
					<button
						type="button"
						title={t(translation.ApiStudio.OpenInWorkspace)}
						onClick={onOpenSource}
						className={clsx(
							"flex min-w-0 max-w-full items-center gap-1 rounded-sm font-mono text-[11px] text-muted",
							"underline decoration-dotted underline-offset-2 transition-colors",
							"hover:text-accent",
						)}
					>
						<UiIcon name="page" className="h-3 w-3" />
						<span title={source} className="truncate">
							{source}
						</span>
					</button>
				) : null}
			</div>
		</div>
	);
}
