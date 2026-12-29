import { writeTextFile } from "@/platform/folders";
import path from "@/shared/lib/path";

import { deriveEnvironmentVariables, withCustomVariables, withVariableNames } from "../environment";
import { readEnvironments } from "../environment-store";
import { bodyDirectory, readRequests, type ProjectRequests } from "../request-store";
import { readBody, withBodies } from "../response-bodies";
import { readRouteDetails, readRouteScan } from "../route-cache";
import type { SavedRoute } from "../types";
import { buildPostmanCollection } from "./postman-collection";

export interface CollectionExport {
	filePath: string;
	routes: number;
}

/** The detail files hold the parameters and bodies an export is mostly made of. */
async function withDetails(projectPath: string, routes: SavedRoute[]): Promise<SavedRoute[]> {
	const folders = Array.from(new Set(routes.map((route) => route.folder)));
	const details = new Map<string, SavedRoute>();

	for (const folder of folders) {
		for (const detail of await readRouteDetails(projectPath, folder)) {
			details.set(detail.id, detail as SavedRoute);
		}
	}

	return routes.map((route) => ({ ...route, ...details.get(route.id) }));
}

async function requestsWithBodies(projectPath: string): Promise<ProjectRequests> {
	const { location, requests } = await readRequests(projectPath);
	const directory = await bodyDirectory(projectPath, location ?? "app");

	return Object.fromEntries(
		await Promise.all(
			Object.entries(requests).map(async ([routeId, request]) => [
				routeId,
				{ ...request, examples: await withBodies(request.examples, (file) => readBody(directory, file)) },
			]),
		),
	);
}

export async function exportPostmanCollection(projectPath: string, filePath: string): Promise<CollectionExport | null> {
	const saved = await readRouteScan(projectPath);
	if (!saved) return null;

	const routes = await withDetails(projectPath, saved.routes);
	const environments = await readEnvironments(projectPath);
	const active =
		environments.environments.find((one) => one.id === environments.activeId) ?? environments.environments[0];

	const collection = buildPostmanCollection(
		path.basename(path.resolve(projectPath)),
		routes,
		withVariableNames(
			withCustomVariables(deriveEnvironmentVariables(routes), environments.variables),
			environments.names,
		),
		active?.values ?? {},
		await requestsWithBodies(projectPath),
	);

	await writeTextFile(filePath, `${JSON.stringify(collection, null, 2)}\n`);

	return { filePath, routes: routes.length };
}
