import type { EditorTab } from "@/shared/ui/code/EditorTabBar";

const EDITOR_TABS_STORAGE_KEY = "lazify-editor-tabs";

interface StoredEditorTabs {
	openFiles: EditorTab[];
	activeFilePath: string | null;
}

function readAll(): Record<string, Partial<StoredEditorTabs> | null> {
	try {
		const all: unknown = JSON.parse(globalThis.localStorage.getItem(EDITOR_TABS_STORAGE_KEY) ?? "{}");

		return all && typeof all === "object" && !Array.isArray(all) ? (all as Record<string, StoredEditorTabs>) : {};
	} catch {
		return {};
	}
}

const isTab = (tab: Partial<EditorTab> | null): tab is EditorTab =>
	[tab?.path, tab?.name, tab?.filePath].every((value) => typeof value === "string") &&
	(tab?.kind === "file" || tab?.kind === "diff");

export function readStoredEditorTabs(projectPath: string): StoredEditorTabs | null {
	if (typeof window === "undefined" || !projectPath) {
		return null;
	}

	const stored = readAll()[projectPath];
	if (!stored || typeof stored !== "object") return null;

	return {
		openFiles: Array.isArray(stored.openFiles) ? stored.openFiles.filter(isTab) : [],
		activeFilePath: typeof stored.activeFilePath === "string" ? stored.activeFilePath : null,
	};
}

export function persistEditorTabs(projectPath: string, value: StoredEditorTabs) {
	if (typeof window === "undefined" || !projectPath) {
		return;
	}

	try {
		globalThis.localStorage.setItem(EDITOR_TABS_STORAGE_KEY, JSON.stringify({ ...readAll(), [projectPath]: value }));
	} catch {}
}
