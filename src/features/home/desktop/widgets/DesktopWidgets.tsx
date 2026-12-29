import clsx from "clsx";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { homeLabels } from "@/features/home/labels";
import { translation } from "@/i18n/translation";
import { formatDate, useDateTimeFormat } from "@/shared/hooks/use-date-time-format";
import { CardTitle } from "@/shared/typography";
import { IconButton } from "@/shared/ui/IconButton";
import UiIcon from "@/shared/ui/icons/UiIcon";

import { useNow } from "../clock/use-now";
import type { DesktopWidgetId } from "../personalize/use-desktop-personalization";
import { FocusLengthPicker } from "./FocusLengthPicker";
import { useDesktopNote } from "./use-desktop-note";
import { formatCountdown, useFocusTimer } from "./use-focus-timer";
import { useGitSummary, type GitSummary } from "./use-git-summary";

export interface DesktopWidgetData {
	openTasks: number;
	doneTasks: number;
	runningAgents: number;
	waitingAgents: number;
	activeProjectPath: string | null;
	activeProjectName?: string;
}

interface DesktopWidgetsProps {
	widgets: DesktopWidgetId[];
	data: DesktopWidgetData;
	onOpenAgents: () => void;
	onOpenProject: (projectPath: string) => void;
}

const icons = {
	date: "journal-page",
	tasks: "check-circle",
	agents: "radar",
	git: "git-branch",
	timer: "history",
} as const;

interface Cell {
	id: keyof typeof icons;
	value: string;
	label: string;
	detail?: string;
	total?: number;
	progress?: number;
	muted?: boolean;
	waiting?: boolean;
	onSelect?: () => void;
	controls?: ReactNode;
}

const focusRing =
	"focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent";

function WidgetCell({ cell, expand }: Readonly<{ cell: Cell; expand: boolean }>) {
	const Tag = cell.onSelect ? "button" : "div";
	return (
		<Tag
			type={cell.onSelect ? "button" : undefined}
			onClick={cell.onSelect}
			aria-label={cell.id === "agents" ? `${cell.value} ${cell.detail ?? cell.label}` : undefined}
			className={clsx(
				"flex min-w-0 items-center gap-3 px-4 py-3 text-left",
				expand && "@min-[39rem]:col-span-2",
				cell.onSelect && ["transition-colors hover:bg-text/5", focusRing],
			)}
		>
			<div className="min-w-0 flex-1 self-start text-xs leading-5 text-muted">
				<span className="flex items-center gap-1.5">
					<UiIcon name={icons[cell.id]} className="size-3.5 shrink-0" />
					<span className="truncate" title={cell.label}>
						{cell.label}
					</span>
				</span>
				<CardTitle as="p" className="truncate tabular-nums" title={cell.value}>
					<span className={cell.muted ? "text-muted" : undefined}>{cell.value}</span>
					{cell.total !== undefined && <span className="text-muted"> / {cell.total}</span>}
				</CardTitle>
				{cell.detail && (
					<div className={clsx("flex items-center gap-2", cell.waiting && "text-accent")}>
						<span className="truncate" title={cell.detail}>
							{cell.detail}
						</span>
						{cell.progress !== undefined && (
							<span className="h-0.5 flex-1 overflow-hidden rounded-full bg-border">
								<span className="block h-full bg-accent" style={{ width: `${cell.progress * 100}%` }} />
							</span>
						)}
					</div>
				)}
			</div>
			{cell.controls}
		</Tag>
	);
}

const MAX_CELLS_PER_ROW = 3;

/** Sized by the widest row, so every row shares one edge and a lone widget is not stretched across the screen. */
const PANEL_WIDTH_CLASS: Record<number, string> = {
	1: "max-w-xs",
	2: "max-w-lg",
	3: "max-w-2xl",
};

/** Splits cells into rows of at most three, as even as possible: 4 → 2 + 2, 5 → 3 + 2, 7 → 3 + 2 + 2. */
export function balancedRows<T>(items: T[]): T[][] {
	const rowCount = Math.ceil(items.length / MAX_CELLS_PER_ROW);
	const rows: T[][] = [];
	let start = 0;

	for (let row = 0; row < rowCount; row++) {
		const size = Math.ceil((items.length - start) / (rowCount - row));
		rows.push(items.slice(start, start + size));
		start += size;
	}

	return rows;
}

function gitCell(
	summary: GitSummary | null | undefined,
	labels: ReturnType<typeof homeLabels>,
	projectPath: string | null,
	t: (key: string, options?: Record<string, unknown>) => string,
): Pick<Cell, "value" | "detail"> {
	if (!projectPath) return { value: "—", detail: t(translation.Home.GitNoProject) };
	if (!summary) return { value: "—", detail: summary === undefined ? labels.loading : labels.unavailable };
	if (!summary.isGitRepo) return { value: "—", detail: t(translation.Home.GitNotRepo) };

	return {
		value: summary.branch ?? "—",
		detail:
			summary.changedFiles === 0
				? t(translation.Home.GitClean)
				: t(translation.Home.GitChanges, { count: summary.changedFiles }),
	};
}

function TimerControls({ timer }: Readonly<{ timer: ReturnType<typeof useFocusTimer> }>) {
	const { t } = useTranslation();
	const toggleLabel = t(timer.running ? translation.Home.TimerPause : translation.Home.TimerStart);
	const [pickerAnchor, setPickerAnchor] = useState<HTMLElement | null>(null);

	if (timer.idle) {
		return (
			<span className="flex shrink-0 items-center gap-0.5">
				<IconButton
					icon="edit"
					title={t(translation.Home.TimerSetLength)}
					aria-label={t(translation.Home.TimerSetLength)}
					aria-expanded={pickerAnchor !== null}
					onClick={(event) => setPickerAnchor(pickerAnchor ? null : event.currentTarget)}
				/>
				<IconButton
					icon="play"
					title={toggleLabel}
					aria-label={toggleLabel}
					onClick={() => {
						setPickerAnchor(null);
						timer.start();
					}}
				/>
				{pickerAnchor ? (
					<FocusLengthPicker
						minutes={timer.minutes}
						anchor={pickerAnchor}
						onChange={timer.setMinutes}
						onClose={() => setPickerAnchor(null)}
					/>
				) : null}
			</span>
		);
	}

	return (
		<span className="flex shrink-0 items-center gap-0.5">
			{timer.done ? null : (
				<IconButton
					icon={timer.running ? "pause" : "play"}
					title={toggleLabel}
					aria-label={toggleLabel}
					onClick={timer.running ? timer.pause : timer.start}
				/>
			)}
			<IconButton
				icon="refresh-circle"
				title={t(translation.Home.TimerReset)}
				aria-label={t(translation.Home.TimerReset)}
				onClick={timer.reset}
			/>
		</span>
	);
}

function DesktopNote() {
	const { t } = useTranslation();
	const { note, setNote } = useDesktopNote();

	return (
		<textarea
			value={note}
			onChange={(event) => setNote(event.target.value)}
			aria-label={t(translation.Home.WidgetNote)}
			placeholder={t(translation.Home.NotePlaceholder)}
			rows={3}
			className={clsx(
				"block w-full resize-none",
				"bg-transparent",
				"text-sm text-text placeholder:text-muted",
				"px-4 py-3",
				focusRing,
			)}
		/>
	);
}

export function DesktopWidgets({ widgets, data, onOpenAgents, onOpenProject }: Readonly<DesktopWidgetsProps>) {
	const { t, i18n } = useTranslation();
	const { dateFormat } = useDateTimeFormat();
	const now = useNow();
	const timer = useFocusTimer(now);
	const git = useGitSummary(data.activeProjectPath, widgets.includes("git"));
	const { activeProjectPath } = data;

	const totalTasks = data.openTasks + data.doneTasks;

	const progress = totalTasks ? data.doneTasks / totalTasks : 0;
	const language = i18n.resolvedLanguage ?? i18n.language;
	const locale = language === "cn" ? "zh-CN" : language === "kh" ? "km" : language;

	const cells: Cell[] = (
		[
			{
				id: "date",
				value: now.toLocaleDateString(locale, { weekday: "long" }),
				detail: formatDate(now, dateFormat),
				label: t(translation.Home.WidgetDate),
			},
			{
				id: "tasks",
				value: String(data.openTasks),
				total: totalTasks,
				progress,
				detail: `${t(translation.GlobalTerm.Done)} ${progress.toLocaleString(locale, { style: "percent" })}`,
				label: t(translation.Home.WidgetTasks),
			},
			{
				id: "agents",
				value: String(data.runningAgents),
				muted: data.runningAgents === 0,
				waiting: data.waitingAgents > 0,
				label: t(translation.Home.AgentsCellRunning),
				detail:
					data.waitingAgents > 0 ? t(translation.Home.AgentsCellWaiting, { count: data.waitingAgents }) : undefined,
				onSelect: onOpenAgents,
			},
			{
				id: "git",
				label: data.activeProjectName || activeProjectPath?.split("/").at(-1) || t(translation.Home.WidgetGit),
				...gitCell(git, homeLabels(i18n.resolvedLanguage), activeProjectPath, t),
				onSelect: activeProjectPath ? () => onOpenProject(activeProjectPath) : undefined,
			},
			{
				id: "timer",
				value: formatCountdown(timer.remainingMs),
				label: t(timer.done ? translation.Home.TimerDone : translation.Home.TimerFocus),
				controls: <TimerControls timer={timer} />,
			},
		] satisfies Cell[]
	).filter((cell) => widgets.includes(cell.id));

	const showNote = widgets.includes("note");
	const rows = balancedRows(cells);

	if (cells.length === 0 && !showNote) return null;

	const columns = rows[0]?.length ?? 1;
	return (
		<div
			className={clsx(
				"@container mx-auto w-full divide-y divide-border overflow-hidden rounded-xl border border-border bg-soft/50",
				PANEL_WIDTH_CLASS[columns],
			)}
		>
			{rows.map((row) => {
				const wideCell = row.find((cell) => cell.id === "git") ?? row.at(-1);
				return (
					<div
						key={row[0].id}
						className={clsx(
							"grid divide-y divide-border",
							columns === 2 && "@min-[26rem]:grid-cols-2 @min-[26rem]:divide-x @min-[26rem]:divide-y-0",
							columns === 3 && "@min-[39rem]:grid-cols-3 @min-[39rem]:divide-x @min-[39rem]:divide-y-0",
						)}
					>
						{row.map((cell) => (
							<WidgetCell key={cell.id} cell={cell} expand={row.length < columns && cell === wideCell} />
						))}
					</div>
				);
			})}
			{showNote ? <DesktopNote /> : null}
		</div>
	);
}
