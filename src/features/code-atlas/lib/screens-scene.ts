import type { Confidence, HttpRequestInfo } from "./atlas-graph";
import type { AssetKey } from "./blueprint-model";
import type { ScreenFoundation, ScreenGroup, SourceRef } from "./lens-model";

/** Pads on the board at once; the rest are a page away. */
export const MAX_PADS = 9;

export type SceneItem =
	| { kind: "group"; id: string; title: string; count: number }
	| { kind: "screen"; id: string; title: string; calls: number }
	| {
			kind: "call";
			id: string;
			title: string;
			host: HttpRequestInfo["base"];
			confidence: Confidence;
			at: SourceRef;
	  };

/** Which of a level's pads are on the board: `from`–`to` of `total`, on page `index` of `count`. */
export interface PageInfo {
	index: number;
	count: number;
	from: number;
	to: number;
	total: number;
}

/** What the board shows: the app's route groups, one group's screens, or one screen with the calls it reaches. */
export type SceneStage =
	| { stage: "groups"; items: SceneItem[]; page: PageInfo }
	| { stage: "screens"; group: ScreenGroup; items: SceneItem[]; page: PageInfo }
	| { stage: "reach"; foundation: ScreenFoundation; items: SceneItem[]; page: PageInfo };

export const ASSET_OF: Record<SceneItem["kind"], AssetKey> = { group: "dock", screen: "component", call: "gateway" };

export function groupTitle(group: ScreenGroup) {
	return [group.project, group.segment ?? group.screens[0]?.name].filter(Boolean).join("  ");
}

export function groupKeyOf(groups: ScreenGroup[], screenId: string) {
	return groups.find((group) => group.screens.some((screen) => screen.id === screenId))?.key ?? null;
}

const largestFirst = <Item extends { size: number }>(items: Item[]) =>
	items.map((item, at) => ({ item, at })).sort((a, b) => b.item.size - a.item.size || a.at - b.at);

function paged(items: SceneItem[], page: number) {
	const count = Math.max(1, Math.ceil(items.length / MAX_PADS));
	const index = Math.min(Math.max(0, page), count - 1);
	const start = index * MAX_PADS;
	const shown = items.slice(start, start + MAX_PADS);
	return { items: shown, page: { index, count, from: start + 1, to: start + shown.length, total: items.length } };
}

/** A group's screens in board order: the ones that reach the most API calls first. */
const orderedScreens = (group: ScreenGroup) =>
	largestFirst(group.screens.map((screen) => ({ screen, size: screen.calls }))).map(({ item }) => item.screen);

/** Where a screen sits among its group's, and its neighbours either side (wrapping), so the board can step through them. */
export function screenNeighbours(groups: ScreenGroup[], screenId: string) {
	const group = groups.find((candidate) => candidate.screens.some((screen) => screen.id === screenId));
	if (!group || group.screens.length < 2) return null;
	const ids = orderedScreens(group).map((screen) => screen.id);
	const at = ids.indexOf(screenId);
	return { position: at + 1, total: ids.length, prev: ids.at(at - 1) ?? screenId, next: ids[(at + 1) % ids.length] };
}

export function callTitle(request: HttpRequestInfo) {
	return `${request.method ?? "?"} ${request.path ?? "?"}`;
}

/**
 * The board for the lens model's own groups and foundation: the biggest pads
 * first, a page of them at a time, so none is dropped. A screen's foundation,
 * when there is one, wins over any open group.
 */
export function screensStage(
	groups: ScreenGroup[],
	openKey: string | null,
	foundation: ScreenFoundation | null,
	page = 0,
): SceneStage {
	if (foundation) {
		const calls = foundation.calls.map((call): SceneItem => ({
			kind: "call",
			id: call.id,
			title: callTitle(call.request),
			host: call.request.base,
			confidence: call.confidence,
			at: call.at,
		}));
		return { stage: "reach", foundation, ...paged(calls, page) };
	}
	const group = groups.find((candidate) => candidate.key === openKey);
	if (group) {
		return {
			stage: "screens",
			group,
			...paged(
				orderedScreens(group).map((screen): SceneItem => ({
					kind: "screen",
					id: screen.id,
					title: screen.name,
					calls: screen.calls,
				})),
				page,
			),
		};
	}
	const sized = largestFirst(groups.map((candidate) => ({ candidate, size: candidate.screens.length })));
	return {
		stage: "groups",
		...paged(
			sized.map(({ item }): SceneItem => ({
				kind: "group",
				id: item.candidate.key,
				title: groupTitle(item.candidate),
				count: item.candidate.screens.length,
			})),
			page,
		),
	};
}
