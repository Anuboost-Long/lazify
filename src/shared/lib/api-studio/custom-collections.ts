import { restrictToOwner } from "@/platform/exec";
import { appDataPath, createFolder, deletePath, writeTextFile } from "@/platform/folders";
import { stableDigest } from "@/shared/lib/hash";
import path from "@/shared/lib/path";

import { normalizedExamples, type SavedExample } from "./request-store";
import { bodyFileName, hasBody, readBody, writeBody } from "./response-bodies";
import type { BodyMode, FormEntry } from "./runner/types";
import { EMPTY_SCRIPTS, type RouteScripts } from "./scripting/types";
import { readStored, storeTurns } from "./stored-file";
import type { SavedRoute } from "./types";

const STORE_FILE = "api-studio-collections.json";
const BODY_DIRECTORY = "api-studio-collection-bodies";
const STORE_VERSION = 1;
const MAX_EXAMPLES = 10;

const turns = storeTurns();

export interface CustomRequestDraft {
	mode: BodyMode;
	json: string;
	entries: FormEntry[];
	fields: Record<string, string>;
	scripts: RouteScripts;
	savedAt: string;
}

export interface CustomRequest {
	id: string;
	name: string;
	routeId: string | null;
	route: SavedRoute;
	draft: CustomRequestDraft | null;
	examples: SavedExample[];
}

export interface CustomFolder {
	id: string;
	name: string;
	requests: CustomRequest[];
}

export interface CustomCollection {
	id: string;
	name: string;
	folders: CustomFolder[];
	requests: CustomRequest[];
}

interface CollectionsStore {
	version: number;
	projects: Record<string, CustomCollection[]>;
}

async function storePath() {
	return path.join(await appDataPath(), STORE_FILE);
}

function projectKey(projectPath: string) {
	return path.resolve(projectPath);
}

async function bodyDirectory(projectPath: string) {
	const key = stableDigest(projectKey(projectPath)).slice(0, 12);

	return path.join(await appDataPath(), BODY_DIRECTORY, key);
}

export async function readCollectionBody(projectPath: string, bodyFile: string): Promise<string> {
	return readBody(await bodyDirectory(projectPath), bodyFile);
}

async function detached(request: CustomRequest, directory: string): Promise<SavedExample[]> {
	return Promise.all(
		request.examples.slice(-MAX_EXAMPLES).map(async (example) => {
			const fileName = example.bodyFile ?? bodyFileName(request.id, example.id);

			if (example.body || !example.bodyFile || !(await hasBody(directory, fileName))) {
				await writeBody(directory, fileName, example.body);
			}

			return { ...example, body: "", bodyFile: fileName };
		}),
	);
}

function bodyFilesOf(collections: CustomCollection[]): string[] {
	return collections
		.flatMap((collection) => [...collection.requests, ...collection.folders.flatMap((folder) => folder.requests)])
		.flatMap((request) => request.examples.map((example) => example.bodyFile))
		.filter((file): file is string => Boolean(file));
}

/** Only what the store used to point at: other files may belong to a store that was set aside. */
async function dropBodies(directory: string, before: CustomCollection[], after: CustomCollection[]) {
	const keep = new Set(bodyFilesOf(after));

	for (const file of bodyFilesOf(before)) {
		if (!keep.has(file)) await deletePath(path.join(directory, file));
	}
}

function draftFrom(draft: Partial<CustomRequestDraft> | null | undefined): CustomRequestDraft | null {
	if (!draft) return null;

	return {
		mode: draft.mode ?? "json",
		json: draft.json ?? "",
		entries: draft.entries ?? [],
		fields: draft.fields ?? {},
		scripts: {
			pre: draft.scripts?.pre ?? EMPTY_SCRIPTS.pre,
			post: draft.scripts?.post ?? EMPTY_SCRIPTS.post,
		},
		savedAt: draft.savedAt ?? new Date(0).toISOString(),
	};
}

function requestsFrom(requests: CustomRequest[] | undefined): CustomRequest[] {
	return (requests ?? [])
		.filter((request) => request?.id && request.route)
		.map((request) => ({
			id: request.id,
			name: request.name || request.route.path,
			routeId: request.routeId ?? null,
			route: request.route,
			draft: draftFrom(request.draft),
			examples: normalizedExamples(request.examples),
		}));
}

function normalized(collections: CustomCollection[] | undefined): CustomCollection[] {
	return (collections ?? [])
		.filter((collection) => collection?.id)
		.map((collection) => ({
			id: collection.id,
			name: collection.name || "",
			folders: (collection.folders ?? [])
				.filter((folder) => folder?.id)
				.map((folder) => ({
					id: folder.id,
					name: folder.name || "",
					requests: requestsFrom(folder.requests),
				})),
			requests: requestsFrom(collection.requests),
		}));
}

async function readStore(): Promise<CollectionsStore> {
	const stored = await readStored<CollectionsStore>(await storePath(), STORE_VERSION);

	return { version: STORE_VERSION, projects: stored?.projects ?? {} };
}

async function writeStore(store: CollectionsStore) {
	const target = await storePath();

	await createFolder(path.dirname(target));
	await writeTextFile(target, `${JSON.stringify(store, null, 2)}\n`);
	await restrictToOwner(target);
}

export async function readCustomCollections(projectPath: string): Promise<CustomCollection[]> {
	return turns.read(async () => normalized((await readStore()).projects[projectKey(projectPath)]));
}

async function withDetachedBodies(directory: string, collections: CustomCollection[]) {
	const detachRequests = (requests: CustomRequest[]) =>
		Promise.all(requests.map(async (request) => ({ ...request, examples: await detached(request, directory) })));

	return Promise.all(
		collections.map(async (collection) => ({
			...collection,
			requests: await detachRequests(collection.requests),
			folders: await Promise.all(
				collection.folders.map(async (folder) => ({
					...folder,
					requests: await detachRequests(folder.requests),
				})),
			),
		})),
	);
}

export async function saveCustomCollections(
	projectPath: string,
	collections: CustomCollection[],
): Promise<CustomCollection[]> {
	return turns.change(async () => {
		const store = await readStore();
		const before = normalized(store.projects[projectKey(projectPath)]);
		const directory = await bodyDirectory(projectPath);
		const kept = await withDetachedBodies(directory, normalized(collections));

		if (kept.length === 0) delete store.projects[projectKey(projectPath)];
		else store.projects[projectKey(projectPath)] = kept;

		await writeStore(store);
		await dropBodies(directory, before, kept);

		return kept;
	});
}
