import type { MonitorColumns, MonitorPanelDimensions, MonitorPanelSize } from "./use-monitor-panels";

const STORAGE_KEY = "lazify-monitor-wall";

export interface MonitorSessionRef {
	swarmRole?: "leader" | "worker";
	runId: string;
	size: MonitorPanelSize;

	dimensions?: MonitorPanelDimensions;

	order: number;

	title?: string;

	workspaceId?: string;
}

export interface MonitorWorkspace {
	kind?: "task";
	leaderManaged?: boolean;
	id: string;
	name: string;
	projectPath: string;
	projectName: string;
	createdAt: string;
}

export interface MonitorWallLayout {
	refs: Record<string, MonitorSessionRef>;
	columns: MonitorColumns;

	activeRunId: string | null;

	monitorMode: boolean;

	workspaces?: Record<string, MonitorWorkspace>;
	activeWorkspaceId?: string | null;
	activeProjectPath?: string;
}

const EMPTY: MonitorWallLayout = {
	refs: {},
	columns: "auto",
	activeRunId: null,
	monitorMode: true,
	workspaces: {},
	activeWorkspaceId: null,
};

export function loadWallLayout(): MonitorWallLayout {
	try {
		const raw = localStorage.getItem(STORAGE_KEY);
		if (!raw) return EMPTY;

		const parsed = JSON.parse(raw) as Partial<MonitorWallLayout>;
		return {
			refs: parsed.refs && typeof parsed.refs === "object" ? parsed.refs : {},
			columns: parsed.columns ?? "auto",
			activeRunId: parsed.activeRunId ?? null,
			monitorMode: true,
			...(parsed.activeProjectPath ? { activeProjectPath: parsed.activeProjectPath } : {}),
			workspaces: parsed.workspaces && typeof parsed.workspaces === "object" ? parsed.workspaces : {},
			activeWorkspaceId: parsed.activeWorkspaceId ?? null,
		};
	} catch {
		return EMPTY;
	}
}

export function saveWallLayout(layout: MonitorWallLayout) {
	try {
		localStorage.setItem(STORAGE_KEY, JSON.stringify(layout));
	} catch {}
}

/** The place right after the last panel currently on record, ignoring any corrupt entry. */
export function nextWallOrder(layout: MonitorWallLayout): number {
	const highest = Object.values(layout.refs).reduce(
		(max, ref) => Math.max(max, Number.isFinite(ref.order) ? ref.order : -1),
		-1,
	);
	return highest + 1;
}

export function panelWorkspaceId(layout: MonitorWallLayout, projectPath: string, id?: string) {
	return id && layout.workspaces?.[id]?.projectPath === projectPath ? id : undefined;
}

/** Apply only to a confirmed snapshot. An empty cold listing is inconclusive. */
export function reconcileSelection(layout: MonitorWallLayout, panels: { projectPath: string }[]): MonitorWallLayout {
	const active = layout.activeWorkspaceId ? layout.workspaces?.[layout.activeWorkspaceId] : undefined;
	const path = active?.projectPath ?? layout.activeProjectPath;
	if ((layout.activeWorkspaceId && !active) || (path && !panels.some((panel) => panel.projectPath === path))) {
		return { ...layout, activeProjectPath: undefined, activeWorkspaceId: null };
	}
	return layout;
}

export function registerSession(
	runId: string,
	order: number,
	workspaceId?: string,
	title?: string,
	swarmRole?: MonitorSessionRef["swarmRole"],
): MonitorWallLayout {
	const layout = loadWallLayout();
	if (layout.refs[runId]) return layout;

	const next: MonitorWallLayout = {
		...layout,
		refs: {
			...layout.refs,
			[runId]: { runId, size: "default", order, workspaceId, title, swarmRole },
		},
	};

	saveWallLayout(next);
	return next;
}

/**
 * Moves a panel's place on the wall to the session that replaced it.
 *
 * A restart is a new run id for the same panel, and everything the wall knows
 * about that panel — its size, its position, the name someone gave it — is
 * filed under the old one. Without this the panel comes back untitled, at
 * default size, at the end of the wall.
 */
export function renameSession(fromRunId: string, toRunId: string): MonitorWallLayout {
	const layout = loadWallLayout();
	const ref = layout.refs[fromRunId];

	if (!ref && layout.activeRunId !== fromRunId) return layout;

	const refs = { ...layout.refs };
	if (ref) refs[toRunId] = { ...ref, runId: toRunId };
	delete refs[fromRunId];

	const next: MonitorWallLayout = {
		...layout,
		refs,
		activeRunId: layout.activeRunId === fromRunId ? toRunId : layout.activeRunId,
	};

	saveWallLayout(next);
	return next;
}

export function pruneLayout(layout: MonitorWallLayout, liveRunIds: Set<string>): MonitorWallLayout {
	const refs = Object.fromEntries(Object.entries(layout.refs).filter(([runId]) => liveRunIds.has(runId)));

	return {
		refs,
		columns: layout.columns,
		activeRunId: layout.activeRunId && liveRunIds.has(layout.activeRunId) ? layout.activeRunId : null,
		monitorMode: layout.monitorMode,
		...(layout.activeProjectPath ? { activeProjectPath: layout.activeProjectPath } : {}),
		workspaces: layout.workspaces ?? {},
		activeWorkspaceId:
			layout.activeWorkspaceId && layout.workspaces?.[layout.activeWorkspaceId] ? layout.activeWorkspaceId : null,
	};
}
