import clsx from "clsx";
import { useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import type { MonitorWorkspace } from "@/features/agents/hooks/monitor-session-registry";
import type { MonitorPanels } from "@/features/agents/hooks/use-monitor-panels";
import { translation } from "@/i18n/translation";
import { TextInput } from "@/shared/ui/form/FormInput";
import UiIcon from "@/shared/ui/icons/UiIcon";

import { monitorLabels } from "./monitor-labels";
import { FilterStrip, MonitorFilter, type RunActivity, target } from "./MonitorFilters";

type Project = Pick<MonitorWorkspace, "projectPath" | "projectName">;

export function monitorProjects(projects: Project[], panels: Project[]) {
	const byPath = new Map<string, Project>();
	const present = new Set(panels.map((panel) => panel.projectPath));
	for (const item of [...projects.filter((project) => present.has(project.projectPath)), ...panels]) {
		if (item.projectPath && !byPath.has(item.projectPath)) byPath.set(item.projectPath, item);
	}
	return [...byPath.values()];
}

function parentLabel(path: string, siblings: Project[]) {
	if (siblings.length < 2) return;
	const folders = (value: string) =>
		value
			.split(/[\\/]+/)
			.filter(Boolean)
			.slice(0, -1);
	const parts = folders(path);
	const others = siblings.filter((item) => item.projectPath !== path).map((item) => folders(item.projectPath));
	for (let depth = 1; depth <= parts.length; depth++) {
		const suffix = parts.slice(-depth).join("/");
		if (others.every((other) => other.slice(-depth).join("/") !== suffix)) return suffix;
	}
	return others.some((other) => other.join("/") === parts.join("/")) ? path : "/" + parts.join("/");
}

export function MonitorProjects({
	projects,
	path,
	select,
	onCloseAll,
	panels,
	...activity
}: Readonly<
	RunActivity & {
		panels?: MonitorPanels["panels"];
		projects: Project[];
		path?: string;
		select: MonitorPanels["setActiveWorkspace"];
		onCloseAll: (projectPath: string) => void;
	}
>) {
	const { t, i18n } = useTranslation();
	return (
		<nav
			aria-label={t(translation.Agents.Projects)}
			className="flex min-w-0 shrink-0 items-center gap-3 border-b border-border bg-soft px-3 py-1 [--strip-bg:rgb(var(--lz-bg-soft))]"
		>
			<span className="hidden shrink-0 text-xs leading-khmer font-medium text-muted sm:block">
				{t(translation.Agents.Projects)}
			</span>
			<FilterStrip selected={path}>
				<MonitorFilter
					project
					name={monitorLabels(i18n.resolvedLanguage).all}
					selected={!path}
					onSelect={() => select(null)}
					panels={panels}
					{...activity}
				/>
				{projects.map(({ projectPath, projectName }) => {
					const parent = parentLabel(
						projectPath,
						projects.filter((item) => item.projectName === projectName),
					);
					const close = t(translation.Agents.MonitorCloseProject);
					return (
						<MonitorFilter
							key={projectPath}
							project
							name={projectName || projectPath}
							parent={parent}
							title={projectPath}
							selected={path === projectPath}
							onSelect={() => select(null, projectPath)}
							panels={panels?.filter((panel) => panel.projectPath === projectPath)}
							{...activity}
							close={{
								label: close + " · " + (parent ? projectPath : projectName || projectPath),
								hint: close,
								action: () => onCloseAll(projectPath),
							}}
						/>
					);
				})}
			</FilterStrip>
		</nav>
	);
}

// Reserve literal names before numbering duplicates, including names such as "Build (1)".
function taskTitles(tasks: MonitorWorkspace[], controls: string[]) {
	const reserved = new Set([...controls, ...tasks.map((task) => task.name)]);
	const titles = new Map<string, string>();
	const suffix = new Map<string, number>();
	for (const { id, name } of tasks) {
		let title = name;
		if (controls.includes(name) || tasks.some((other) => other.id !== id && other.name === name)) {
			let n = suffix.get(name) ?? 0;
			do title = name + " (" + ++n + ")";
			while (reserved.has(title));
			suffix.set(name, n);
			reserved.add(title);
		}
		titles.set(id, title);
	}
	return titles;
}

export function MonitorTasks({
	project,
	panels,
	workspaces,
	active,
	select,
	remove,
	create,
	...activity
}: Readonly<
	RunActivity & {
		project: Project;
		panels: MonitorPanels["panels"];
		workspaces: MonitorWorkspace[];
		active: MonitorWorkspace | null;
		select: MonitorPanels["setActiveWorkspace"];
		remove: MonitorPanels["removeWorkspace"];
		create: MonitorPanels["createWorkspace"];
	}
>) {
	const { t, i18n } = useTranslation();
	const labels = monitorLabels(i18n.resolvedLanguage);
	const [editing, setEditing] = useState(false);
	const { projectPath, projectName } = project;
	const tasks = workspaces.filter((task) => task.projectPath === projectPath);
	const titles = taskTitles(tasks, [labels.allAgents, labels.newTask]);
	const projectPanels = panels.filter((panel) => panel.projectPath === projectPath);
	const solos = projectPanels.filter((panel) => !panel.workspaceId && panel.swarmRole !== "leader");
	const trigger = useRef<HTMLButtonElement>(null);
	const inputId = useId();
	function closeForm() {
		setEditing(false);
		trigger.current?.focus();
	}
	return (
		<>
			<div className="flex min-w-0 shrink-0 flex-wrap items-center gap-x-2 border-b border-border bg-bg px-3 py-1 [--strip-bg:rgb(var(--lz-bg))]">
				<span className="hidden border-l-2 border-accent/40 pl-2 text-xs leading-khmer text-muted sm:block">
					{labels.tasks}
				</span>
				<fieldset aria-label={labels.tasks} className="flex min-w-28 flex-1">
					<FilterStrip selected={active?.id}>
						<MonitorFilter
							name={labels.allAgents}
							selected={!active}
							panels={projectPanels}
							onSelect={() => select(null, projectPath)}
							{...activity}
						/>
						{tasks.map((task) => (
							<MonitorFilter
								key={task.id}
								name={titles.get(task.id)!}
								kind={task.kind ?? "swarm"}
								selected={active?.id === task.id}
								onSelect={() => select(task.id)}
								panels={projectPanels.filter((panel) => panel.workspaceId === task.id)}
								{...activity}
								close={{
									label: labels.remove + " · " + titles.get(task.id),
									hint: labels.removeHint,
									action: () => remove(task.id),
								}}
							/>
						))}
					</FilterStrip>
				</fieldset>
				<button
					ref={trigger}
					type="button"
					aria-expanded={editing}
					className={clsx(
						target,
						"inline-flex shrink-0 items-center gap-1 rounded-md px-2 text-xs leading-khmer font-medium text-muted hover:bg-soft hover:text-text",
					)}
					onClick={() => (editing ? closeForm() : setEditing(true))}
				>
					<UiIcon name="plus" className="size-3" />
					{labels.newTask}
				</button>
			</div>
			{editing && (
				<form
					aria-label={labels.newTask}
					className="scroll-visible max-h-44 shrink-0 overflow-y-auto border-b border-border bg-soft px-3 py-2 text-xs leading-khmer"
					onKeyDown={(event) => {
						if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
						event.preventDefault();
						event.stopPropagation();
						closeForm();
					}}
					onSubmit={(event) => {
						event.preventDefault();
						const data = new FormData(event.currentTarget);
						const name = String(data.get("name") ?? "").trim();
						if (!name) return;
						create({ kind: "task", projectPath, projectName, name }, data.getAll("panel").map(String));
						closeForm();
					}}
				>
					<div className="flex flex-wrap items-center gap-2">
						<label htmlFor={inputId} className="font-medium">
							{labels.taskName}
						</label>
						<TextInput
							id={inputId}
							size="sm"
							autoFocus
							required
							pattern=".*\S.*"
							name="name"
							wrapperClassName="min-w-0 flex-[1_1_12rem] any-pointer-coarse:min-h-11 motion-reduce:transition-none"
							inputClassName="min-w-0 leading-khmer"
						/>
						<button
							type="submit"
							className={clsx(target, "rounded-md bg-accent px-3 font-semibold text-bg hover:bg-accentHover")}
						>
							{labels.createTask}
						</button>
						<button
							type="button"
							className={clsx(target, "rounded-md px-2 text-muted hover:text-text")}
							onClick={closeForm}
						>
							{t(translation.GlobalTerm.Cancel)}
						</button>
					</div>
					<p className="mt-1 text-muted">{solos.length ? labels.groupPanels : labels.noPanels}</p>
					<div className="flex flex-wrap gap-x-2">
						{solos.map(({ runId, displayName }) => {
							const duplicates = solos.filter((panel) => panel.displayName === displayName && panel.runId !== runId);
							let length = 6;
							while (
								length < runId.length &&
								duplicates.some((panel) => panel.runId.slice(-length) === runId.slice(-length))
							)
								length++;
							return (
								<label
									key={runId}
									title={displayName + " · " + runId}
									className={clsx(
										target,
										"inline-flex max-w-full items-center gap-1.5 rounded-md px-1 text-text hover:bg-text/5",
									)}
								>
									<input
										type="checkbox"
										name="panel"
										value={runId}
										aria-label={displayName + " " + runId}
										className="shrink-0 accent-accent focus-visible:outline-2 focus-visible:outline-accent"
									/>
									<span className="truncate">{displayName}</span>
									{duplicates.length > 0 && (
										<span className="shrink-0 font-mono text-muted">{runId.slice(-length)}</span>
									)}
								</label>
							);
						})}
					</div>
				</form>
			)}
		</>
	);
}
