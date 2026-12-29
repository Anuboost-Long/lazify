import { expect, it } from "vitest";

import { sortByRecentlyOpened } from "@/shared/hooks/use-recent-projects";
import type { SyncedWorkspaceProject } from "@/shared/types/lazify";

const project = (name: string, lastSyncedAt: string) =>
	({ id: name, projectName: name, projectPath: `/Users/me/${name}`, lastSyncedAt }) as SyncedWorkspaceProject;

it("puts the last opened project first, then the most recently synced", () => {
	const sorted = sortByRecentlyOpened(
		[
			project("older", "2026-08-01T00:00:00.000Z"),
			project("old", "2026-07-01T00:00:00.000Z"),
			project("new", "2026-09-01T00:00:00.000Z"),
		],
		["/Users/me/old"],
	);

	expect(sorted.map(({ projectName }) => projectName)).toEqual(["old", "new", "older"]);
});
