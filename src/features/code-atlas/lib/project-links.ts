import type { AtlasGraph } from "./atlas-graph";
import type { ProjectLink } from "./match-calls";

const LINKS_PREFIX = "lazify-code-atlas-links:";

/** What a project's scan is filed under: its folder, or its name when it has none (the sample). */
export const projectKeyOf = (graph: AtlasGraph) => graph.project.root ?? graph.project.name;

export const linksKey = (projectKey: string) => `${LINKS_PREFIX}${projectKey}`;

/** The app-to-server links the user confirmed for a project; empty when there are none or the store can't be read. */
export function readLinks(projectKey: string): ProjectLink[] {
	try {
		const parsed: unknown = JSON.parse(globalThis.localStorage?.getItem(linksKey(projectKey)) ?? "[]");
		return Array.isArray(parsed)
			? parsed.filter((link): link is ProjectLink => typeof link?.from === "string" && typeof link?.to === "string")
			: [];
	} catch {
		return [];
	}
}
