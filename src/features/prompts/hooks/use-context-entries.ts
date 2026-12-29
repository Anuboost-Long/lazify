import { useCallback, useMemo } from "react";

import type { ContextEntry, ContextEntryInput, ContextScope } from "@/features/prompts/lib/types";

import { useStoredList } from "./use-stored-list";

/** A project's context and the global entries that apply to it. */
export function useContextEntries(projectPath: string) {
	// Asked for even with no project: the global entries hold regardless, and a
	// page that showed nothing until a project was picked hid half the feature.
	const read = useCallback(
		(): Promise<ContextEntry[]> => globalThis.lazify.listContextEntries(projectPath),
		[projectPath],
	);
	const { items, setItems, loading, error, dismissError, refresh, change } = useStoredList(read);

	// Until the new project's list arrives, the last one's entries are still here.
	const entries = useMemo(
		() => items.filter((entry) => entry.scope === "global" || entry.scopeKey === projectPath),
		[items, projectPath],
	);

	const create = useCallback(
		(input: ContextEntryInput) => change(() => globalThis.lazify.createContextEntry(input)),
		[change],
	);

	const update = useCallback(
		(id: string, input: ContextEntryInput) => change(() => globalThis.lazify.updateContextEntry(id, input)),
		[change],
	);

	// Switched here as well as in the store, so the row answers the click at once.
	const setActive = useCallback(
		async (id: string, isActive: boolean) => {
			setItems((current) => current.map((entry) => (entry.id === id ? { ...entry, isActive } : entry)));
			await change(() => globalThis.lazify.setContextEntryActive(id, isActive));
		},
		[change, setItems],
	);

	const setPackActive = useCallback(
		async (scope: ContextScope, scopeKey: string, pack: string, isActive: boolean) => {
			setItems((current) =>
				current.map((entry) =>
					entry.scope === scope && entry.scopeKey === scopeKey && entry.pack === pack ? { ...entry, isActive } : entry,
				),
			);
			await change(() => globalThis.lazify.setContextPackActive(scope, scopeKey, pack, isActive));
		},
		[change, setItems],
	);

	const remove = useCallback((id: string) => change(() => globalThis.lazify.deleteContextEntry(id)), [change]);

	return { entries, loading, error, dismissError, refresh, create, update, setActive, setPackActive, remove };
}
