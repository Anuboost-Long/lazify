import type { TFunction } from "i18next";

import { translation } from "@/i18n/translation";

import type { Floor, FloorRule } from "./atlas-building";
import type { AtlasIndex } from "./atlas-graph";
import { virtualItemOf, type BlueprintItem } from "./blueprint-model";

const T = translation.CodeAtlas;

const RULE_TITLES: Record<Exclude<FloorRule, "more-folders">, string> = {
	components: T.FloorComponents,
	hooks: T.FloorHooks,
	services: T.FloorServices,
	tests: T.FloorTests,
	types: T.FloorTypes,
	config: T.FloorConfig,
	utilities: T.FloorUtilities,
	data: T.FloorData,
	other: T.FloorOther,
};

/** What a floor is called: its folder's name, or the rule that gathered its files. */
export function floorTitle(floor: Floor, t: TFunction) {
	if (floor.rule === "folder") return floor.name;
	if (floor.rule === "more-folders") return t(T.FloorMoreFolders, { count: floor.folderIds.length });
	return t(RULE_TITLES[floor.rule]);
}

/** What a blueprint item is called: a real folder's or file's name, or the rule that gathered a virtual group. */
export function itemTitle(item: BlueprintItem, projectName: string, t: TFunction) {
	switch (item.kind) {
		case "directory":
		case "file":
			return item.label;
		case "more":
			return t(T.FloorMoreGroups, { count: item.folderIds.length || item.fileIds.length });
		case "collection":
			if (item.rule === "root-files") return projectName;
			if (item.rule === "range") return item.label;
			return t(RULE_TITLES[item.rule as Exclude<FloorRule, "more-folders">]);
	}
}

/** What the open scope is called: the project, a folder, or the virtual group the user entered. */
export function scopeName(index: AtlasIndex, scopeId: string | null, projectName: string, t: TFunction) {
	if (scopeId === null) return projectName;
	const group = virtualItemOf(index, scopeId);
	return group ? itemTitle(group, projectName, t) : (index.node(scopeId)?.name ?? "");
}
