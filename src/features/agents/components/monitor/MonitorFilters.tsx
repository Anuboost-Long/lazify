import clsx from "clsx";
import { type ReactNode, useId, useLayoutEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

import type { MonitorPanels } from "@/features/agents/hooks/use-monitor-panels";
import { IconButton } from "@/shared/ui/IconButton";
import UiIcon from "@/shared/ui/icons/UiIcon";

import { monitorLabels } from "./monitor-labels";

export type RunActivity = {
	waitingRunIds?: readonly string[];
	busyRunIds?: ReadonlySet<string>;
};

export const target =
	"min-h-7 min-w-7 any-pointer-coarse:min-h-11 any-pointer-coarse:min-w-11 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent";

export function FilterStrip({ selected, children }: Readonly<{ selected?: string; children: ReactNode }>) {
	const strip = useRef<HTMLDivElement>(null);

	useLayoutEffect(() => {
		const row = strip.current!;
		const content = row.firstElementChild!;
		function reveal() {
			const tab = content.querySelector('[aria-pressed="true"]')?.parentElement;
			if (tab && row.clientWidth) tab.scrollIntoView?.({ block: "nearest", inline: "nearest" });
		}
		reveal();
		if (typeof ResizeObserver === "undefined") return;
		const observer = new ResizeObserver(reveal);
		observer.observe(row);
		return () => observer.disconnect();
	}, [selected]);

	return (
		<div
			ref={strip}
			className="min-w-0 flex-1 overflow-x-auto overscroll-x-contain"
			style={{
				backgroundImage: [
					"linear-gradient(var(--strip-bg), var(--strip-bg))",
					"linear-gradient(var(--strip-bg), var(--strip-bg))",
					"linear-gradient(to right, rgb(var(--lz-text) / .18), transparent)",
					"linear-gradient(to left, rgb(var(--lz-text) / .18), transparent)",
				].join(","),
				backgroundPosition: "left, right, left, right",
				backgroundSize: "16px 100%, 16px 100%, 12px 100%, 12px 100%",
				backgroundRepeat: "no-repeat",
				backgroundAttachment: "local, local, scroll, scroll",
			}}
		>
			<div className="flex w-max items-center gap-1">{children}</div>
		</div>
	);
}

type FilterProps = RunActivity & {
	name: string;
	parent?: string;
	title?: string;
	selected: boolean;
	onSelect: () => void;
	panels?: MonitorPanels["panels"];
	kind?: "task" | "swarm";
	project?: boolean;
	close?: { label: string; hint: string; action: () => void };
};

export function MonitorFilter({
	name,
	parent,
	title,
	selected,
	onSelect,
	panels,
	waitingRunIds,
	busyRunIds,
	kind,
	project,
	close,
}: Readonly<FilterProps>) {
	const { i18n } = useTranslation();
	const descriptionId = useId();
	const labels = monitorLabels(i18n.resolvedLanguage);
	const live = panels?.filter((panel) => !panel.exited);
	const status = live?.some(({ runId }) => waitingRunIds?.includes(runId))
		? "waiting"
		: live?.some(({ runId }) => busyRunIds?.has(runId))
			? "working"
			: panels?.length && !live?.length
				? "stopped"
				: "standby";
	const description = [
		parent,
		kind && labels[kind],
		panels && (panels.length === 1 ? labels.onePanel : labels.panelCount.replace("{count}", String(panels.length))),
		panels && labels[status],
	]
		.filter(Boolean)
		.join(" · ");

	return (
		<div
			className={clsx(
				"group flex shrink-0 items-center rounded-md",
				selected
					? project
						? "bg-accent/15 text-accent ring-1 ring-accent/40 ring-inset"
						: "bg-text/10 text-text"
					: "text-muted hover:bg-text/5 hover:text-text",
			)}
		>
			<button
				type="button"
				title={title ?? name}
				aria-label={parent ? name + " " + title : name}
				aria-describedby={description ? descriptionId : undefined}
				aria-pressed={selected}
				onClick={onSelect}
				className={clsx(
					target,
					"flex items-center gap-1.5 rounded-md px-2 text-xs leading-khmer",
					project ? "min-h-8 font-semibold" : "font-medium",
				)}
			>
				{description && (
					<span hidden id={descriptionId}>
						{description}
					</span>
				)}
				{kind && <UiIcon name={kind === "task" ? "page" : "network"} className="size-3.5" />}
				<span className="max-w-[min(12rem,30vw)] truncate">{name}</span>
				{parent && <span className="max-w-[min(9rem,20vw)] truncate font-normal text-muted">{parent}</span>}
				{panels && (
					<span aria-hidden="true" title={description} className="flex items-center gap-1 text-[11px] tabular-nums">
						{panels.length}
						<span className="grid size-3.5 shrink-0 place-items-center">
							{status === "waiting" ? (
								<UiIcon name="warning-triangle" className="size-3.5 text-warning" />
							) : status === "working" ? (
								<UiIcon name="activity" className="size-3.5 text-success" />
							) : (
								<span
									className={clsx("size-2", status === "stopped" ? "bg-muted" : "rounded-full border border-current")}
								/>
							)}
						</span>
					</span>
				)}
			</button>
			{close && (
				<IconButton
					icon="xmark"
					title={close.hint}
					aria-label={close.label}
					onClick={close.action}
					className={clsx(
						target,
						"hover:text-error! motion-reduce:transition-none",
						!selected &&
							"opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 any-pointer-coarse:opacity-100 [@media(hover:none)]:opacity-100",
					)}
				/>
			)}
		</div>
	);
}
