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

const SIZES: readonly unknown[] = ["default", "wide", "tall", "large"] satisfies MonitorPanelSize[];
const COLUMNS: readonly unknown[] = ["auto", 1, 2, 3] satisfies MonitorColumns[];

type Saved = Record<string, unknown>;
const isRecord = (value: unknown): value is Saved =>
	typeof value === "object" && value !== null && !Array.isArray(value);
const records = (value: unknown) =>
	Object.entries(isRecord(value) ? value : {}).filter((entry): entry is [string, Saved] => isRecord(entry[1]));
const text = (value: unknown) => (typeof value === "string" ? value : undefined);

function savedRefs(value: unknown) {
	const refs: MonitorWallLayout["refs"] = {};
	const unplaced: MonitorSessionRef[] = [];
	for (const [runId, saved] of records(value)) {
		const { size, order, title, workspaceId, dimensions } = saved;
		refs[runId] = {
			...saved,
			runId,
			size: SIZES.includes(size) ? (size as MonitorPanelSize) : "default",
			order: order as number,
			title: text(title),
			workspaceId: text(workspaceId),
			dimensions: isRecord(dimensions) ? (dimensions as unknown as MonitorPanelDimensions) : undefined,
		};
		if (!Number.isFinite(order)) unplaced.push(refs[runId]);
	}
	for (const ref of unplaced) ref.order = nextOrder(refs);
	return refs;
}

function savedWorkspaces(value: unknown) {
	const complete = records(value).filter(([, { id, name, projectPath }]) =>
		[id, name, projectPath].every((field) => typeof field === "string"),
	);
	return Object.fromEntries(complete) as unknown as Record<string, MonitorWorkspace>;
}

export function loadWallLayout(): MonitorWallLayout {
	try {
		const raw = localStorage.getItem(STORAGE_KEY);
		if (!raw) return EMPTY;

		const parsed = JSON.parse(raw) as Saved;
		const activeProjectPath = text(parsed.activeProjectPath);
		return {
			refs: savedRefs(parsed.refs),
			columns: COLUMNS.includes(parsed.columns) ? (parsed.columns as MonitorColumns) : "auto",
			activeRunId: text(parsed.activeRunId) ?? null,
			monitorMode: true,
			...(activeProjectPath ? { activeProjectPath } : {}),
			workspaces: savedWorkspaces(parsed.workspaces),
			activeWorkspaceId: text(parsed.activeWorkspaceId) ?? null,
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
	return nextOrder(layout.refs);
}

function nextOrder(refs: MonitorWallLayout["refs"]) {
	const highest = Object.values(refs).reduce(
		(max, ref) => Math.max(max, Number.isFinite(ref.order) ? ref.order : -1),
		-1,
	);
	return highest + 1;
}

/**
 * Gives every panel on the wall a saved place, in the order shown. A session started elsewhere has
 * none, and saving anything beside it would otherwise move one past the other.
 */
export function placePanels(panels: { runId: string; size: MonitorPanelSize }[]): MonitorWallLayout {
	const layout = loadWallLayout();
	const refs = { ...layout.refs };
	for (const { runId, size } of panels) refs[runId] ??= { runId, size, order: nextOrder(refs) };
	return { ...layout, refs };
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
