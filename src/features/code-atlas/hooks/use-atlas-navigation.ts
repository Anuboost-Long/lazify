import { useCallback, useEffect, useMemo, useReducer, type RefObject } from "react";

import { buildingOf, floorIdOf } from "../lib/atlas-building";
import { blueprintFirst } from "../lib/atlas-flags";
import type { AtlasIndex } from "../lib/atlas-graph";
import type { WorldLayout } from "../lib/atlas-layout";
import {
	createAtlasReducer,
	initialView,
	type AtlasAction,
	type AtlasView,
	type WorldViewpoint,
} from "../lib/atlas-navigation";
import { blueprintOf, itemIdOf } from "../lib/blueprint-model";

const ZOOM_STEP = 1.25;

const isTyping = (target: EventTarget | null) =>
	target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));

/** The ids arrow keys cycle through at the current depth: districts on the world, floors in a building, towers on a journey's blueprint. */
function siblings(index: AtlasIndex, layout: WorldLayout, view: AtlasView) {
	if (blueprintFirst() && !view.journeyId) return blueprintOf(index, view.sceneId).items.map((item) => item.id);
	if (!view.sceneId) return index.graph.districts.map((district) => district.nodeId);
	if (!view.journeyId) return buildingOf(index, view.sceneId).floors.map((floor) => floor.id);
	return (layout.blueprint(view.sceneId)?.towers ?? []).flatMap((tower) => {
		const node = tower.folder ?? tower.file;
		return node ? [node.id] : [];
	});
}

/** `world` holds the camera over the world while it was last shown, which leaving a district goes back to. */
/** Which of the current scope's items holds the selection, so the arrow keys continue from it. */
function currentSibling(index: AtlasIndex, view: AtlasView) {
	if (blueprintFirst() && !view.journeyId) return itemIdOf(index, blueprintOf(index, view.sceneId), view.selectedId);
	if (view.sceneId && !view.journeyId) return floorIdOf(index, buildingOf(index, view.sceneId), view.selectedId);
	return view.selectedId;
}

/** Where the user was in each project when they left the page. */
const remembered = new Map<string, AtlasView>();

function restoredView(index: AtlasIndex, key: string) {
	const saved = remembered.get(key);
	const ids = saved ? [saved.sceneId, saved.selectedId, saved.journeyId, saved.via] : [];
	const stillThere = (id: string | null) =>
		id === null || index.node(id) !== undefined || index.journeySteps(id).length > 0;
	return saved && ids.every(stillThere) ? saved : null;
}

export function useAtlasNavigation(
	index: AtlasIndex,
	layout: WorldLayout,
	world: RefObject<WorldViewpoint | null>,
	projectKey: string,
) {
	// The reducer closes over the graph, so it must stay the same function while the graph does.
	const blueprint = blueprintFirst();
	const reducer = useMemo(() => createAtlasReducer(index, layout, { blueprint }), [index, layout, blueprint]);
	const [view, dispatchRaw] = useReducer(
		reducer,
		layout,
		(initial: WorldLayout) => restoredView(index, projectKey) ?? initialView(initial, blueprint),
	);
	useEffect(() => {
		remembered.set(projectKey, view);
	}, [projectKey, view]);
	const dispatch = useCallback(
		(action: AtlasAction) =>
			dispatchRaw(
				action.type === "up" || action.type === "back" ? { ...action, world: world.current ?? undefined } : action,
			),
		[world],
	);

	useEffect(() => {
		const onKey = (event: KeyboardEvent) => {
			if (isTyping(event.target) || event.metaKey || event.ctrlKey || event.altKey) return;
			const inBuilding = Boolean(view.sceneId) && !view.journeyId;
			const journeyLength = view.journeyId ? index.journeySteps(view.journeyId).length : 0;
			const cycle = (delta: number) => {
				if (view.journeyId) {
					const to = view.step + delta;
					if (to >= 0 && to < journeyLength) dispatch({ type: "step", to });
					return;
				}
				const ids = siblings(index, layout, view);
				if (!ids.length) return;
				const current = currentSibling(index, view);
				const at = current ? ids.indexOf(current) : -1;
				dispatch({ type: "select", id: ids[(at + delta + ids.length) % ids.length] });
			};

			switch (event.key) {
				case "Escape":
					dispatch({ type: "back" });
					break;
				case "Enter":
					if (!view.selectedId || event.target instanceof HTMLButtonElement) return;
					dispatch({ type: "open", id: view.selectedId });
					break;
				case "+":
				case "=":
					dispatch({ type: "zoom", factor: ZOOM_STEP });
					break;
				case "-":
					dispatch({ type: "zoom", factor: 1 / ZOOM_STEP });
					break;
				case "ArrowRight":
					if (view.studio) return;
					cycle(1);
					break;
				case "ArrowLeft":
					if (view.studio) return;
					cycle(-1);
					break;
				case "ArrowUp":
					if (view.studio) return;
					cycle(inBuilding ? 1 : -1);
					break;
				case "ArrowDown":
					if (view.studio) return;
					cycle(inBuilding ? -1 : 1);
					break;
				default:
					return;
			}
			event.preventDefault();
		};
		globalThis.addEventListener("keydown", onKey);
		return () => globalThis.removeEventListener("keydown", onKey);
	}, [index, layout, view]);

	return { view, dispatch, zoomStep: ZOOM_STEP };
}
