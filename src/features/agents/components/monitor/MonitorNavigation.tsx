import clsx from "clsx";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { MonitorWorkspace } from "@/features/agents/hooks/monitor-session-registry";
import type { MonitorPanels } from "@/features/agents/hooks/use-monitor-panels";
import { translation } from "@/i18n/translation";
import UiIcon from "@/shared/ui/icons/UiIcon";

import { monitorLabels } from "./monitor-labels";

type Project = Pick<MonitorWorkspace, "projectPath" | "projectName">;

export function monitorProjects(projects: Project[], panels: Project[]) {
	const byPath = new Map<string, Project>();
	const present = new Set(panels.map((panel) => panel.projectPath));
	for (const item of [...projects.filter((project) => present.has(project.projectPath)), ...panels]) {
		if (item.projectPath && !byPath.has(item.projectPath)) byPath.set(item.projectPath, item);
	}
	return [...byPath.values()];
}

const choice = (selected: boolean, project = false) =>
	clsx(
		"shrink-0 rounded-md px-2.5 py-1.5 text-xs font-medium focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent",
		!selected && "text-muted hover:bg-text/5 hover:text-text",
		selected && (project ? "bg-accent/15 text-accent" : "bg-text/10 text-text"),
	);

export function MonitorProjects({
	projects,
	path,
	select,
}: {
	projects: Project[];
	path?: string;
	select: MonitorPanels["setActiveWorkspace"];
}) {
	const { t, i18n } = useTranslation();
	return (
		<nav
			aria-label={t(translation.Agents.Projects)}
			className="flex shrink-0 items-center gap-1 border-b border-border bg-soft px-3"
		>
			<span className="mr-2 shrink-0 text-xs font-medium text-muted">{t(translation.Agents.Projects)}</span>
			<div className="flex min-w-0 items-center gap-1 overflow-x-auto py-1.5">
				<button type="button" className={choice(!path, true)} aria-pressed={!path} onClick={() => select(null)}>
					{monitorLabels(i18n.resolvedLanguage).all}
				</button>
				{projects.map(({ projectPath, projectName }) => {
					const sameName = projects.some(
						(other) => other.projectPath !== projectPath && other.projectName === projectName,
					);
					return (
						<button
							type="button"
							key={projectPath}
							title={projectPath}
							className={choice(path === projectPath, true)}
							aria-pressed={path === projectPath}
							onClick={() => select(null, projectPath)}
						>
							{projectName || projectPath}{" "}
							{sameName && <span className="ml-1 font-normal opacity-80">{projectPath}</span>}
						</button>
					);
				})}
			</div>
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
}: {
	project: Project;
	panels: MonitorPanels["panels"];
	workspaces: MonitorWorkspace[];
	active: MonitorWorkspace | null;
	select: MonitorPanels["setActiveWorkspace"];
	remove: MonitorPanels["removeWorkspace"];
	create: MonitorPanels["createWorkspace"];
}) {
	const { t, i18n } = useTranslation();
	const labels = monitorLabels(i18n.resolvedLanguage);
	const [editing, setEditing] = useState(false);
	const { projectPath, projectName } = project;
	const tasks = workspaces.filter((task) => task.projectPath === projectPath);
	const titles = taskTitles(tasks, [labels.allAgents, labels.newTask]);
	const solos = panels.filter(
		(panel) => panel.projectPath === projectPath && !panel.workspaceId && panel.swarmRole !== "leader",
	);
	return (
		<>
			<div className="flex min-w-0 shrink-0 flex-wrap items-center gap-x-2 border-b border-border px-3 py-1">
				<span className="text-xs font-medium text-muted">{t(translation.Agents.MonitorView)}</span>
				<fieldset aria-label={labels.tasks} className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
					<button
						type="button"
						className={choice(!active)}
						aria-pressed={!active}
						onClick={() => select(null, projectPath)}
					>
						{labels.allAgents}
					</button>
					{tasks.map((task) => (
						<div key={task.id} className="flex shrink-0 items-center">
							<button
								type="button"
								aria-pressed={active?.id === task.id}
								className={choice(active?.id === task.id)}
								onClick={() => select(task.id)}
							>
								{titles.get(task.id)}
							</button>
							<button
								type="button"
								aria-label={labels.remove + " · " + titles.get(task.id)}
								title={labels.remove + " · " + titles.get(task.id)}
								className="p-1.5 text-muted hover:text-error focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
								onClick={() => remove(task.id)}
							>
								<UiIcon name="xmark" className="size-3" />
							</button>
						</div>
					))}
				</fieldset>
				<button
					type="button"
					aria-expanded={editing}
					className="inline-flex shrink-0 items-center gap-1 px-2 py-1 text-xs font-medium text-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent"
					onClick={() => setEditing(!editing)}
				>
					<UiIcon name="plus" className="size-3" />
					{labels.newTask}
				</button>
			</div>
			{editing && (
				<form
					className="flex max-h-36 shrink-0 flex-wrap items-center gap-3 overflow-y-auto border-b border-border bg-soft px-3 py-2 text-xs"
					onSubmit={(event) => {
						event.preventDefault();
						const data = new FormData(event.currentTarget);
						const name = String(data.get("name") ?? "").trim();
						if (!name) return;
						create({ kind: "task", projectPath, projectName, name }, data.getAll("panel").map(String));
						setEditing(false);
					}}
				>
					<input
						autoFocus
						required
						pattern=".*\S.*"
						name="name"
						aria-label={labels.taskName}
						placeholder={labels.taskName}
						className="min-w-0 max-w-full rounded-md border border-border bg-bg px-2 py-1.5 text-text"
					/>
					{solos.map((panel) => (
						<label key={panel.runId} className="inline-flex items-center gap-1 text-text">
							<input type="checkbox" name="panel" value={panel.runId} />
							{panel.displayName} <span className="text-muted">{panel.runId}</span>
						</label>
					))}
					<button type="submit" className="rounded-md bg-accent px-3 py-1.5 font-semibold text-bg">
						{labels.createTask}
					</button>
					<button type="button" className="text-muted hover:text-text" onClick={() => setEditing(false)}>
						{t(translation.GlobalTerm.Cancel)}
					</button>
				</form>
			)}
		</>
	);
}
