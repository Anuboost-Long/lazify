import { useMemo, useState } from "react";

import type { AtlasIndex, AtlasNode } from "../lib/atlas-graph";
import type { AtlasView } from "../lib/atlas-navigation";
import { createChainIndex, type EndpointChain } from "../lib/endpoint-chain";
import { presentCategories, structureOf, type FileStructure, type StructureId } from "../lib/file-structure";
import { useFileText, type FileText } from "./use-file-text";

export interface FileStudio {
	file: AtlasNode;
	text: FileText;
	structure: FileStructure;
	present: StructureId[];
	category: StructureId | null;
	selectCategory: (id: StructureId) => void;
	/** Lines in the file, from its text when read, otherwise from the scan. */
	lines: number;
	dependencies: number;
	usedBy: AtlasNode[];
	/** Functions of this file the analyzer reached, in source order. */
	functions: AtlasNode[];
	flowOf: (functionId: string) => EndpointChain;
}

/**
 * What the blueprint of the open file shows: its text (read when it opens), what's in it,
 * which kind is selected, and who imports it. Null while no file is open as a blueprint.
 */
export function useFileStudio(index: AtlasIndex, view: AtlasView, projectRoot: string | undefined): FileStudio | null {
	const file = view.studio && view.selectedId ? (index.fileOf(view.selectedId) ?? null) : null;
	const text = useFileText(projectRoot, file?.path ?? null);
	const body = text.status === "ready" ? text.text : null;
	const structure = useMemo(() => (file ? structureOf(index, file, body) : null), [index, file, body]);
	const [chosen, setChosen] = useState<{ fileId: string; category: StructureId } | null>(null);
	const usedBy = useMemo(() => {
		if (!file) return [];
		const owners = new Map<string, AtlasNode>();
		for (const edge of index.edgesOf(file.id).incoming) {
			const owner = index.fileOf(edge.from);
			if (edge.kind === "imports" && owner && owner.id !== file.id) owners.set(owner.id, owner);
		}
		return [...owners.values()];
	}, [index, file]);

	const flowOf = useMemo(() => createChainIndex(index.graph.records), [index]);
	const functions = useMemo(
		() =>
			(index.graph.records?.nodes ?? [])
				.filter((node) => node.kind === "symbol" && node.parentId === file?.id)
				.sort((a, b) => (a.startLine ?? 0) - (b.startLine ?? 0)),
		[index, file],
	);

	if (!file || !structure) return null;
	const present = presentCategories(structure);
	const category =
		chosen?.fileId === file.id && present.includes(chosen.category) ? chosen.category : (present[0] ?? null);
	return {
		file,
		text,
		structure,
		present,
		category,
		selectCategory: (id) => setChosen({ fileId: file.id, category: id }),
		lines: body === null ? (file.lines ?? 0) : body.split("\n").length,
		dependencies: index.edgesOf(file.id).outgoing.filter((edge) => edge.kind === "imports").length,
		usedBy,
		functions,
		flowOf,
	};
}
