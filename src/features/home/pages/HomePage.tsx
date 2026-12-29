import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import { appRoute, getAgentsRoute, getWorkspaceProjectRoute } from "@/app/app-routes";
import { translation } from "@/i18n/translation";
import type { Task, TaskInput, TaskStatus } from "@/shared/lib/tasks/types";
import type { SyncedWorkspaceProject } from "@/shared/types/lazify";
import { ProjectPickerModal } from "@/shared/ui/project-picker/ProjectPickerModal";
import { reportFailure } from "@/shared/ui/toast/failure-toast";

import { useLiveAgentSessions } from "../../agents/hooks/use-live-agent-sessions";
import { usePromptPresets } from "../../prompts";
import { DeleteTaskConfirm } from "../../tasks/components/DeleteTaskConfirm";
import { SendTaskModal } from "../../tasks/components/SendTaskModal";
import { TaskDetailModal } from "../../tasks/components/TaskDetailModal";
import { HomeAttention } from "../components/HomeAttention";
import { LiveAgentPanel } from "../components/LiveAgentPanel";
import { ProjectsPanel } from "../components/ProjectsPanel";
import { TasksPanel, type TaskFilter } from "../components/TasksPanel";
import { WatchAgentsModal } from "../components/WatchAgentsModal";
import { HomeDesktop, type DesktopShortcut, type DesktopWindowTitle } from "../desktop/HomeDesktop";
import { CustomizePanel } from "../desktop/personalize/CustomizePanel";
import { agentRunId, agentWindowId, type DesktopWindowId, type FixedWindowId } from "../desktop/windows/window-frame";
import { homeLabels } from "../labels";

interface HomePageProps {
	projects: SyncedWorkspaceProject[];
	activeProjectPath: string | null;
	onActiveProjectChange: (projectPath: string) => void;
}

const NEXT_STATUS: Record<TaskStatus, TaskStatus> = {
	todo: "doing",
	doing: "done",
	done: "todo",
};

/**
 * Where the app opens: a clock, a few icons, and nothing else until you ask.
 *
 * The dashboard did not go anywhere — tasks and projects are the same panels
 * they always were, moved inside windows you open, move and close. What the
 * screen says when you have not asked for anything is the time.
 */
export function HomePage({ projects, activeProjectPath, onActiveProjectChange }: Readonly<HomePageProps>) {
	const { t, i18n } = useTranslation();
	const navigate = useNavigate();
	const { presets } = usePromptPresets();
	const { sessions: liveAgents } = useLiveAgentSessions();

	const [tasks, setTasks] = useState<Task[]>([]);
	const [watchChoice, setWatchChoice] = useState(false);
	const [requestedWindow, setRequestedWindow] = useState<DesktopWindowId | null>(null);
	const [filter, setFilter] = useState<TaskFilter>("open");
	const [pickingProject, setPickingProject] = useState(false);
	const [sending, setSending] = useState<Task | null>(null);
	// One editor for both jobs: a task to work on, or null to write a new one in
	// the project it is being added to.
	const [editor, setEditor] = useState<{ task: Task | null; projectPath: string } | null>(null);
	const opened = editor?.task ?? null;
	const [deleting, setDeleting] = useState<Task | null>(null);

	const clearWindowRequest = useCallback(() => setRequestedWindow(null), []);

	const latestRefresh = useRef(0);
	const refresh = useCallback(async () => {
		latestRefresh.current += 1;
		const asked = latestRefresh.current;

		try {
			const listed = await globalThis.lazify.listAllTasks();
			if (asked === latestRefresh.current) setTasks(listed);
		} catch {
			if (asked !== latestRefresh.current) return;
			reportFailure(translation.Home.TasksNotLoaded, translation.Home.TasksNotLoadedDesc);
		}
	}, []);

	// Agents and the workbench change tasks too, so coming back to the window asks again.
	useEffect(() => {
		void refresh();
		const onFocus = () => void refresh();
		globalThis.addEventListener("focus", onFocus);
		return () => globalThis.removeEventListener("focus", onFocus);
	}, [refresh]);

	const projectNames = useMemo(
		() => Object.fromEntries(projects.map((project) => [project.projectPath, project.projectName])),
		[projects],
	);

	/** The active project can be one that was removed from the workspace since. */
	const listedProjectPath = activeProjectPath && activeProjectPath in projectNames ? activeProjectPath : null;

	const shown = filter === "open" ? tasks.filter((task) => task.status !== "done") : tasks;

	const openProject = (projectPath: string) => {
		onActiveProjectChange(projectPath);
		navigate(getWorkspaceProjectRoute(projectPath));
	};

	const reportNotSaved = () => {
		const labels = homeLabels(i18n.resolvedLanguage);
		reportFailure(labels.taskNotSaved, labels.taskNotSavedDesc);
	};

	/** Waits for a change to a task, says so if it was not made, and asks for the list again. */
	const settle = async (change: Promise<boolean>) => {
		const changed = await change.catch(() => false);
		if (!changed) reportNotSaved();
		await refresh();
		return changed;
	};

	const cycle = (task: Task) => settle(globalThis.lazify.setTaskStatus(task.id, NEXT_STATUS[task.status]));

	const setOpenedStatus = async (task: Task, status: TaskStatus) => {
		const show = (next: TaskStatus) =>
			setEditor((current) =>
				current?.task?.id === task.id ? { ...current, task: { ...current.task, status: next } } : current,
			);

		show(status);
		if (!(await settle(globalThis.lazify.setTaskStatus(task.id, status)))) show(task.status);
	};

	const creating = useRef<typeof editor>(null);
	const createTask = async (input: TaskInput): Promise<boolean> => {
		if (creating.current === editor) return false;
		creating.current = editor;

		try {
			const created = await globalThis.lazify.createTask(input);
			// Saved for the first time: the pane stays open on the task that now
			// exists, so its status, history and agents are there to use.
			setEditor((current) => (current === editor ? { task: created, projectPath: created.projectPath } : current));
			void refresh();
			return true;
		} catch {
			creating.current = null;
			reportNotSaved();
			return false;
		}
	};

	const removeTask = async (task: Task) => {
		setDeleting(null);
		if (await settle(globalThis.lazify.deleteTask(task.id)))
			setEditor((current) => (current?.task?.id === task.id ? null : current));
	};

	const startNewTask = () => {
		if (projects.length === 0) {
			navigate(appRoute.workspace);
			return;
		}

		if (listedProjectPath) setEditor({ task: null, projectPath: listedProjectPath });
		else setPickingProject(true);
	};

	const openAgents = (projectPath: string) => {
		onActiveProjectChange(projectPath);
		navigate(getAgentsRoute(projectPath));
	};

	const leaveForAgents = () => (activeProjectPath ? openAgents(activeProjectPath) : navigate(appRoute.agents));

	const startAgents = () => {
		if (liveAgents.length === 0) {
			leaveForAgents();
			return;
		}

		setWatchChoice(true);
	};

	const shortcuts: DesktopShortcut[] = [
		{
			id: "tasks",
			label: t(translation.Home.TasksWindow),
			icon: "journal-page",
			windowId: "tasks",
		},
		{
			id: "projects",
			label: t(translation.Home.ProjectsWindow),
			icon: "folder",
			windowId: "projects",
		},
		{
			id: "agents",
			label: t(translation.Navigation.Agents),
			icon: "radar",
			onSelect: startAgents,
		},
		{
			id: "new-task",
			label: t(translation.Tasks.AddTask),
			icon: "plus",
			onSelect: startNewTask,
		},
		{
			id: "new-workflow",
			label: t(translation.Sidebar.NewWorkflow),
			icon: "play",
			onSelect: () => navigate(appRoute.initProject),
		},
		{
			id: "customize",
			label: t(translation.Home.Customize),
			icon: "sparks",
			windowId: "customize",
		},
	];

	const fixedWindowTitles: Record<FixedWindowId, DesktopWindowTitle> = {
		tasks: { title: t(translation.Home.YourTasks), icon: "journal-page" },
		projects: { title: t(translation.Agents.Projects), icon: "folder" },
		customize: { title: t(translation.Home.Customize), icon: "sparks" },
	};

	const findSession = (id: DesktopWindowId) => {
		const runId = agentRunId(id);
		return runId ? (liveAgents.find((session) => session.runId === runId) ?? null) : null;
	};

	const windowTitle = (id: DesktopWindowId): DesktopWindowTitle => {
		const runId = agentRunId(id);
		if (!runId) return fixedWindowTitles[id as FixedWindowId];

		const session = findSession(id);

		return {
			title: session ? session.label : t(translation.Home.AgentsWindow),
			icon: "radar",
		};
	};

	const renderWindow = (id: DesktopWindowId) => {
		if (id === "customize") return <CustomizePanel shortcuts={shortcuts} />;

		if (agentRunId(id)) {
			return <LiveAgentPanel session={findSession(id)} onOpenAgents={openAgents} />;
		}

		if (id === "tasks") {
			return (
				<TasksPanel
					tasks={tasks}
					shown={shown}
					filter={filter}
					projectNames={projectNames}
					onFilterChange={setFilter}
					onAddTask={startNewTask}
					onOpenTask={(task) => setEditor({ task, projectPath: task.projectPath })}
					onCycleStatus={(task) => void cycle(task)}
					onSendPrompt={setSending}
					onOpenAgents={(task) => openAgents(task.projectPath)}
					onDeleteTask={setDeleting}
				/>
			);
		}

		return (
			<ProjectsPanel
				projects={projects}
				tasks={tasks}
				activeProjectPath={activeProjectPath}
				onOpenProject={openProject}
				onOpenWorkspace={() => navigate(appRoute.workspace)}
			/>
		);
	};

	return (
		<>
			<HomeDesktop
				shortcuts={shortcuts}
				windowTitle={windowTitle}
				notice={
					<HomeAttention
						waitingAgents={liveAgents.filter((session) => session.waiting).length}
						doingTasks={tasks.filter((task) => task.status === "doing").length}
						onOpenAgents={startAgents}
						onOpenTasks={() => setRequestedWindow("tasks")}
					/>
				}
				widgetData={{
					openTasks: tasks.filter((task) => task.status !== "done").length,
					doneTasks: tasks.filter((task) => task.status === "done").length,
					activeProjectName: listedProjectPath ? projectNames[listedProjectPath] : undefined,
					runningAgents: liveAgents.length,
					waitingAgents: liveAgents.filter((session) => session.waiting).length,
					activeProjectPath: listedProjectPath,
				}}
				onOpenAgents={startAgents}
				onOpenProject={(projectPath) => navigate(getWorkspaceProjectRoute(projectPath))}
				requestedWindow={requestedWindow}
				onWindowOpened={clearWindowRequest}
				renderWindow={renderWindow}
			/>

			<WatchAgentsModal
				open={watchChoice}
				sessions={liveAgents}
				onWatch={(runId) => {
					setWatchChoice(false);
					setRequestedWindow(agentWindowId(runId));
				}}
				onOpenAgents={() => {
					setWatchChoice(false);
					leaveForAgents();
				}}
				onClose={() => setWatchChoice(false)}
			/>

			<TaskDetailModal
				open={editor !== null}
				task={opened}
				projects={projects}
				projectPath={editor?.projectPath ?? ""}
				projectName={editor ? (projectNames[editor.projectPath] ?? editor.projectPath.split("/").at(-1) ?? "") : ""}
				presets={presets}
				onSetStatus={(status) => {
					if (!editor?.task) return;
					void setOpenedStatus(editor.task, status);
				}}
				onDeleteTask={() => setDeleting(opened)}
				onSaveTask={(input) => {
					if (!editor) return Promise.resolve(false);

					if (editor.task) {
						const saved = settle(globalThis.lazify.updateTask(editor.task.id, input));
						// A later status change reloads the pane from this task, which must not bring the old text back.
						setEditor({ ...editor, task: { ...editor.task, ...input } });
						return saved;
					}

					return createTask(input);
				}}
				onSent={() => {
					setEditor(null);
					void refresh();
				}}
				onClose={() => setEditor(null)}
			/>

			<DeleteTaskConfirm
				task={deleting}
				onConfirm={(task) => void removeTask(task)}
				onCancel={() => setDeleting(null)}
			/>

			<SendTaskModal
				open={sending !== null}
				task={sending}
				onSent={(session) => {
					// Sending starts the task, so the list is asked again on the way out.
					void refresh();
					// Follow the prompt: the paste lands when that terminal is on screen.
					openAgents(session.projectPath);
				}}
				onClose={() => setSending(null)}
			/>

			<ProjectPickerModal
				open={pickingProject}
				projects={projects}
				selectedPath={activeProjectPath ?? ""}
				title={translation.PromptBuilder.ChooseProject}
				emptyMessage={translation.Tasks.SyncFirst}
				onSelect={(projectPath) => {
					onActiveProjectChange(projectPath);
					setEditor({ task: null, projectPath });
				}}
				onClose={() => setPickingProject(false)}
			/>
		</>
	);
}
