import clsx from "clsx";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import type { DateFormatId } from "@/features/settings/components/settings-config";
import { translation } from "@/i18n/translation";
import { formatDate, formatTime, useDateTimeFormat } from "@/shared/hooks/use-date-time-format";
import { CaptionText, CardTitle, SmallText } from "@/shared/typography";
import { IconButton } from "@/shared/ui/IconButton";
import UiIcon from "@/shared/ui/icons/UiIcon";
import { useEscapeLayer } from "@/shared/ui/modal/use-escape-layer";

import { useBrowserHistory, type HistoryEntry } from "../hooks/use-browser-history";
import { tabLabel } from "../lib/browser-url";

interface HistoryGroup {
	label: string;
	entries: HistoryEntry[];
}

/** Buckets already-newest-first entries under the day they were visited. */
function groupByDay(
	entries: HistoryEntry[],
	today: string,
	yesterday: string,
	dateFormat: DateFormatId,
): HistoryGroup[] {
	const groups: HistoryGroup[] = [];

	for (const entry of entries) {
		const visited = new Date(entry.visitedAt);
		const dayKey = visited.toDateString();
		const label = dayKey === today ? "today" : dayKey === yesterday ? "yesterday" : formatDate(visited, dateFormat);

		const current = groups.at(-1);
		if (current?.label === label) current.entries.push(entry);
		else groups.push({ label, entries: [entry] });
	}

	return groups;
}

interface HistoryPageProps {
	/** False while the browser is off-screen. */
	surfaceVisible: boolean;
	/** Closes the history tab without acting on anything. */
	onClose: () => void;
	/** Opens the entry's address as a new tab. */
	onOpenUrl: (url: string) => void;
}

/**
 * The full history log, rendered as a tab's own content.
 *
 * A tab rather than an overlay on purpose: a `<webview>` composites above the
 * rest of the window regardless of CSS z-index, so nothing drawn over an
 * active guest is reliably visible. A tab with no guest at all — the same
 * trick the start page uses — sidesteps that entirely.
 */
export function HistoryPage({ surfaceVisible, onClose, onOpenUrl }: Readonly<HistoryPageProps>) {
	const { t } = useTranslation();
	const { dateFormat, timeFormat } = useDateTimeFormat();
	const { history, removeEntry, clearHistory } = useBrowserHistory();
	const [query, setQuery] = useState("");

	useEscapeLayer(surfaceVisible, onClose);

	const filtered = useMemo(() => {
		const needle = query.trim().toLowerCase();
		if (!needle) return history;
		return history.filter(
			(entry) => entry.title.toLowerCase().includes(needle) || entry.url.toLowerCase().includes(needle),
		);
	}, [history, query]);

	const groups = useMemo(() => {
		const today = new Date().toDateString();
		const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toDateString();
		return groupByDay(filtered, today, yesterday, dateFormat);
	}, [filtered, dateFormat]);

	const groupLabel = (label: string) =>
		label === "today"
			? t(translation.Browser.HistoryToday)
			: label === "yesterday"
				? t(translation.Browser.HistoryYesterday)
				: label;

	return (
		<div className="absolute inset-0 z-20 flex flex-col overflow-y-auto bg-bg">
			<div className="sticky top-0 z-10 flex items-center gap-3 border-b border-border bg-bg px-6 py-4">
				<IconButton icon="arrow-left" title={t(translation.GlobalTerm.Back)} onClick={onClose} />
				<CardTitle className="text-base">{t(translation.Browser.History)}</CardTitle>

				<div className="ml-auto flex min-w-0 items-center gap-2">
					<div
						className={clsx(
							"flex min-w-0 items-center gap-2 rounded-lg border bg-soft/50 px-3 py-1.5",
							"border-border focus-within:border-accent",
						)}
					>
						<UiIcon name="search" className="h-3.5 w-3.5 shrink-0 text-muted" />
						<input
							autoFocus
							value={query}
							onChange={(event) => setQuery(event.target.value)}
							placeholder={t(translation.Browser.HistorySearchPlaceholder)}
							aria-label={t(translation.Browser.HistorySearchPlaceholder)}
							spellCheck={false}
							className="w-56 min-w-0 bg-transparent text-[12px] text-text outline-hidden placeholder:text-muted"
						/>
					</div>
					{history.length > 0 ? (
						<IconButton icon="trash" title={t(translation.Browser.HistoryClear)} onClick={clearHistory} />
					) : null}
				</div>
			</div>

			<div className="mx-auto w-full max-w-2xl flex-1 px-6 py-6">
				{filtered.length === 0 ? (
					<CaptionText tone="muted" className="block rounded-xl border border-border bg-soft/50 p-4">
						{t(history.length === 0 ? translation.Browser.HistoryEmpty : translation.Browser.HistoryNoResults)}
					</CaptionText>
				) : (
					groups.map((group) => (
						<div key={group.label} className="mb-6 last:mb-0">
							<SmallText className="text-muted! mb-2 block font-medium">{groupLabel(group.label)}</SmallText>

							<div className="flex flex-col divide-y divide-border overflow-hidden rounded-xl border border-border bg-soft/50">
								{group.entries.map((entry) => (
									<div key={entry.id} className="group flex items-center gap-3 px-4 py-2.5 hover:bg-text/4">
										<CaptionText tone="muted" className="order-1 w-16 shrink-0 text-right tabular-nums">
											{formatTime(new Date(entry.visitedAt), timeFormat)}
										</CaptionText>

										<button type="button" onClick={() => onOpenUrl(entry.url)} className="min-w-0 flex-1 text-left">
											<SmallText
												title={entry.title || tabLabel(entry.url)}
												className="text-text! block truncate font-medium"
											>
												{entry.title || tabLabel(entry.url)}
											</SmallText>
											<CaptionText title={entry.url} tone="muted" className="block truncate">
												{entry.url}
											</CaptionText>
										</button>
										<IconButton
											icon="xmark"
											title={t(translation.Browser.HistoryRemove)}
											onClick={() => removeEntry(entry.id)}
											className="order-2 shrink-0 rounded-md! pointer-coarse:size-11"
										/>
									</div>
								))}
							</div>
						</div>
					))
				)}
			</div>
		</div>
	);
}
