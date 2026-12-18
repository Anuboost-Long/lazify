import { useCallback, useEffect, useMemo, useState } from "react";

import type { AtlasGraph } from "../lib/atlas-graph";
import { createLensModel, type LensId, type LensModel } from "../lib/lens-model";
import type { ProjectLink } from "../lib/match-calls";
import { linksKey, readLinks } from "../lib/project-links";

const STORAGE_PREFIX = "lazify-code-atlas-lens:";

/** Screens and Journeys are two views of the same screen, so choosing between them keeps the selection. */
const SHARES_SELECTION = new Set<LensId>(["screens", "journeys"]);

/** What was chosen when the user left the page, so coming back finds the same endpoint open. */
const remembered = new Map<string, { scope: string | null; selectedId: string | null }>();

function startingLens(model: LensModel, storageKey: string): LensId {
	const stored = globalThis.localStorage?.getItem(storageKey);
	const usable = model.lenses(null).find((lens) => lens.id === stored && !lens.gap);
	return usable ? usable.id : model.defaultLens();
}

/** Which apps the user confirmed talk to which servers, kept per project so a match can be upgraded from inferred to verified. */
function useProjectLinks(projectKey: string) {
	const storageKey = linksKey(projectKey);
	const [links, setLinks] = useState<ProjectLink[]>(() => readLinks(projectKey));
	const save = useCallback(
		(next: ProjectLink[]) => {
			globalThis.localStorage?.setItem(storageKey, JSON.stringify(next));
			setLinks(next);
		},
		[storageKey],
	);
	const confirmLink = useCallback(
		(from: string, to: string) => save([...links.filter((link) => link.from !== from || link.to !== to), { from, to }]),
		[links, save],
	);
	const removeLink = useCallback(
		(from: string, to: string) => save(links.filter((link) => link.from !== from || link.to !== to)),
		[links, save],
	);
	return { links, confirmLink, removeLink };
}

/**
 * Which lens a project is read through, which app and which item are chosen.
 * The lens is remembered per project, falling back to the one its shape calls for.
 */
export function useAtlasLens(graph: AtlasGraph) {
	const projectKey = graph.project.root ?? graph.project.name;
	const { links, confirmLink, removeLink } = useProjectLinks(projectKey);
	const model = useMemo(() => createLensModel(graph, links), [graph, links]);
	const storageKey = `${STORAGE_PREFIX}${projectKey}`;
	const [lens, setLens] = useState<LensId>(() => startingLens(model, storageKey));
	const [scope, setScope] = useState<string | null>(() => remembered.get(projectKey)?.scope ?? null);
	const [selectedId, setSelectedId] = useState<string | null>(() => remembered.get(projectKey)?.selectedId ?? null);
	useEffect(() => {
		remembered.set(projectKey, { scope, selectedId });
	}, [projectKey, scope, selectedId]);

	const chooseLens = useCallback(
		(next: LensId) => {
			globalThis.localStorage?.setItem(storageKey, next);
			setLens(next);
			if (!SHARES_SELECTION.has(next) || !SHARES_SELECTION.has(lens)) setSelectedId(null);
		},
		[storageKey, lens],
	);
	const chooseScope = useCallback((next: string | null) => {
		setScope(next);
		setSelectedId(null);
	}, []);

	return { model, lens, chooseLens, scope, chooseScope, selectedId, select: setSelectedId, confirmLink, removeLink };
}
