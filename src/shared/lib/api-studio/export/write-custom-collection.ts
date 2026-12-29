import { writeTextFile } from "@/platform/folders";

import { readCollectionBody, readCustomCollections } from "../custom-collections";
import type { CustomRequest } from "../custom-collections";
import { deriveEnvironmentVariables, withCustomVariables, withVariableNames } from "../environment";
import { readEnvironments } from "../environment-store";
import type { ProjectRequests, SavedRequest } from "../request-store";
import { withBodies } from "../response-bodies";
import type { SavedRoute } from "../types";
import { buildPostmanCollection } from "./postman-collection";
import type { CollectionExport } from "./write-collection";

const EMPTY_DRAFT: Omit<SavedRequest, "examples"> = {
	mode: "json",
	json: "",
	entries: [],
	fields: {},
	scripts: { pre: "", post: "" },
	response: null,
	savedAt: new Date(0).toISOString(),
};

function asRoute(request: CustomRequest, folder: string): SavedRoute {
	return { ...request.route, id: request.id, folder, summary: request.name };
}

async function asSavedRequest(projectPath: string, request: CustomRequest): Promise<SavedRequest> {
	const examples = await withBodies(request.examples, (file) => readCollectionBody(projectPath, file));

	return { ...EMPTY_DRAFT, ...request.draft, examples };
}

export async function exportCustomCollection(
	projectPath: string,
	collectionId: string,
	filePath: string,
): Promise<CollectionExport | null> {
	const collection = (await readCustomCollections(projectPath)).find((candidate) => candidate.id === collectionId);

	if (!collection) return null;

	const held: Array<{ request: CustomRequest; folder: string }> = [
		...collection.folders.flatMap((folder) => folder.requests.map((request) => ({ request, folder: folder.name }))),
		...collection.requests.map((request) => ({ request, folder: collection.name })),
	];

	const routes = held.map(({ request, folder }) => asRoute(request, folder));
	const requests: ProjectRequests = Object.fromEntries(
		await Promise.all(
			held.map(async ({ request }) => [request.id, await asSavedRequest(projectPath, request)] as const),
		),
	);
	const environments = await readEnvironments(projectPath);
	const active =
		environments.environments.find((one) => one.id === environments.activeId) ?? environments.environments[0];

	const built = buildPostmanCollection(
		collection.name,
		routes,
		withVariableNames(
			withCustomVariables(deriveEnvironmentVariables(routes), environments.variables),
			environments.names,
		),
		active?.values ?? {},
		requests,
	);

	await writeTextFile(filePath, `${JSON.stringify(built, null, 2)}\n`);

	return { filePath, routes: routes.length };
}
