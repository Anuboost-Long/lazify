import type { TFunction } from "i18next";

import { buildingOf, floorIdOf, type GroupKind } from "./atlas-building";
import { blueprintFirst } from "./atlas-flags";
import type { AtlasIndex } from "./atlas-graph";
import { blueprintOf, itemIdOf } from "./blueprint-model";
import { floorTitle, itemTitle } from "./floor-title";

/** One selectable part of an open folder, however it is drawn: a real folder, or a virtual group of files. */
export interface PanelGroup {
	id: string;
	title: string;
	groupKind: GroupKind;
	/** The "more" group, which gathers what didn't get an artifact or floor of its own. */
	isMore: boolean;
	scopePath: string;
	fileIds: string[];
	folderIds: string[];
	/** A real folder that can be opened, or null for a virtual group. */
	openFolderId: string | null;
}

export interface PanelGroups {
	groups: PanelGroup[];
	/** Every file of the open scope, which is the whole-scope selection's files (a virtual scope has no folder to ask). */
	allFileIds: string[];
	/** The group holding a node (a group itself, a file, or a folder inside one), or null. */
	groupIdOf: (nodeId: string | null) => string | null;
}

/** The parts of an open folder the right panel lists, from whichever presentation is showing it. */
export function panelGroupsOf(index: AtlasIndex, sceneId: string, projectName: string, t: TFunction): PanelGroups {
	if (blueprintFirst()) {
		const scene = blueprintOf(index, sceneId);
		const groups = scene.items
			.filter((item) => item.kind !== "file")
			.map((item): PanelGroup => ({
				id: item.id,
				title: itemTitle(item, projectName, t),
				groupKind: item.isVirtual ? "semantic" : "directory",
				isMore: item.kind === "more",
				scopePath: item.scopePath,
				fileIds: item.fileIds,
				folderIds: item.folderIds,
				openFolderId: item.kind === "directory" ? item.id : null,
			}));
		return {
			groups,
			allFileIds: scene.items.flatMap((item) => item.fileIds),
			groupIdOf: (nodeId) => {
				const id = itemIdOf(index, scene, nodeId);
				return groups.some((group) => group.id === id) ? id : null;
			},
		};
	}
	const building = buildingOf(index, sceneId);
	return {
		allFileIds: index.filesIn(sceneId).map((file) => file.id),
		groups: building.floors.map((floor) => ({
			id: floor.id,
			title: floorTitle(floor, t),
			groupKind: floor.groupKind,
			isMore: floor.rule === "more-folders",
			scopePath: floor.scopePath,
			fileIds: floor.fileIds,
			folderIds: floor.folderIds,
			openFolderId: floor.groupKind === "directory" ? floor.id : null,
		})),
		groupIdOf: (nodeId) => floorIdOf(index, building, nodeId),
	};
}
