import { useEffect, useRef, useState } from "react";

import {
	addRequestsTo,
	findRequest,
	mapRequests,
	movedNode,
	requestFromRoute,
	withCollection,
	withFolder,
	type CollectionTarget,
	type CustomCollection,
	type CustomRequest,
	type DragNode,
	type CustomRequestDraft,
} from "../custom-collection";
import type { SavedExample, SavedRoute } from "../types";
import { projectStore } from "./project-store";

async function detailsFor(projectPath: string, routes: SavedRoute[]): Promise<SavedRoute[]> {
	if (!projectPath) return routes;

	const folders = Array.from(new Set(routes.map((route) => route.folder)));
	const read = await Promise.all(
		folders.map((folder) => globalThis.lazify.readRouteDetails(projectPath, folder).catch(() => [])),
	);
	const byId = new Map(read.flat().map((detail) => [detail.id, detail]));

	return routes.map((route) => ({ ...route, ...byId.get(route.id) }));
}

function withoutExample(requests: CustomRequest[], requestId: string, exampleId: string): CustomRequest[] {
	return requests.map((request) =>
		request.id === requestId
			? { ...request, examples: request.examples.filter((example) => example.id !== exampleId) }
			: request,
	);
}

const OPEN_KEY = "lazify-api-studio-open";

function readOpen(projectPath: string): Set<string> {
	try {
		const stored = globalThis.localStorage?.getItem(`${OPEN_KEY}:${projectPath}`);

		return new Set(stored ? (JSON.parse(stored) as string[]) : []);
	} catch {
		return new Set();
	}
}

const store = projectStore<CustomCollection[]>([], (projectPath) => globalThis.lazify.readApiCollections(projectPath));

export function useCustomCollection(projectPath: string) {
	const { value: collections, loadedAt } = store.useProject(projectPath);
	const [expanded, setExpanded] = useState<Set<string>>(new Set());
	const nextId = useRef(0);

	const rememberOpen = (next: Set<string>) => {
		setExpanded(next);

		if (!projectPath) return;

		try {
			globalThis.localStorage?.setItem(`${OPEN_KEY}:${projectPath}`, JSON.stringify([...next]));
		} catch {
			return;
		}
	};

	useEffect(() => {
		setExpanded(readOpen(projectPath));
	}, [projectPath]);

	const apply = (change: (collections: CustomCollection[]) => CustomCollection[]) =>
		store.change(projectPath, change, async (next) => {
			await globalThis.lazify.saveApiCollections(projectPath, next);
		});

	const idFor = (kind: string) => {
		nextId.current += 1;

		return `${kind}-${Date.now()}-${nextId.current}`;
	};

	return {
		collections,
		expanded,
		loadedAt,
		requestById: (requestId: string) => findRequest(store.valueOf(projectPath), requestId),
		addCollection: (name: string) => {
			const collection = { id: idFor("collection"), name, folders: [], requests: [] };

			apply((currentCollections) => [...currentCollections, collection]);
			rememberOpen(new Set([...expanded, collection.id]));

			return collection.id;
		},
		renameCollection: (collectionId: string, name: string) =>
			apply((currentCollections) =>
				withCollection(currentCollections, collectionId, (collection) => ({ ...collection, name })),
			),
		removeCollection: (collectionId: string) =>
			apply((currentCollections) => currentCollections.filter((collection) => collection.id !== collectionId)),
		addFolder: (collectionId: string, name: string) => {
			const folder = { id: idFor("folder"), name, requests: [] };

			rememberOpen(new Set([...expanded, collectionId, folder.id]));
			apply((currentCollections) =>
				withCollection(currentCollections, collectionId, (collection) => ({
					...collection,
					folders: [...collection.folders, folder],
				})),
			);

			return folder.id;
		},
		renameFolder: (collectionId: string, folderId: string, name: string) =>
			apply((currentCollections) =>
				withCollection(currentCollections, collectionId, (collection) =>
					withFolder(collection, folderId, (folder) => ({ ...folder, name })),
				),
			),
		removeFolder: (collectionId: string, folderId: string) =>
			apply((currentCollections) =>
				withCollection(currentCollections, collectionId, (collection) => ({
					...collection,
					folders: collection.folders.filter((folder) => folder.id !== folderId),
				})),
			),
		addRequests: async (target: CollectionTarget, routes: SavedRoute[]) => {
			const detailed = await detailsFor(projectPath, routes);
			const requests = detailed.map((route) => requestFromRoute(route, idFor("request")));

			apply((currentCollections) => addRequestsTo(currentCollections, target, requests));
		},
		renameRequest: (requestId: string, name: string) =>
			apply((currentCollections) =>
				mapRequests(currentCollections, (requests) =>
					requests.map((request) => (request.id === requestId ? { ...request, name } : request)),
				),
			),
		removeExample: (requestId: string, exampleId: string) =>
			apply((currentCollections) =>
				mapRequests(currentCollections, (requests) => withoutExample(requests, requestId, exampleId)),
			),
		moveNode: (dragged: DragNode, target: DragNode) =>
			apply((currentCollections) => movedNode(currentCollections, dragged, target)),
		removeRequest: (requestId: string) =>
			apply((currentCollections) =>
				mapRequests(currentCollections, (requests) => requests.filter((request) => request.id !== requestId)),
			),
		saveDraft: (requestId: string, draft: CustomRequestDraft | null, examples?: SavedExample[]) => {
			const held = findRequest(store.valueOf(projectPath), requestId)?.examples.length ?? 0;

			if (examples && examples.length > held) rememberOpen(new Set([...expanded, requestId]));

			apply((currentCollections) =>
				mapRequests(currentCollections, (requests) =>
					requests.map((request) =>
						request.id === requestId ? { ...request, draft, examples: examples ?? request.examples } : request,
					),
				),
			);
		},
		collapseAll: () => rememberOpen(new Set()),
		toggle: (nodeId: string) => {
			const next = new Set(expanded);

			if (next.has(nodeId)) next.delete(nodeId);
			else next.add(nodeId);

			rememberOpen(next);
		},
	};
}

export type CustomCollectionApi = ReturnType<typeof useCustomCollection>;
