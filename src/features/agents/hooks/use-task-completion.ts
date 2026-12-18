import { useEffect } from "react";

import { reportTaskDone } from "@/platform/tasks";
import { doneLine, unwatchTaskRun, watchedTaskRun } from "@/shared/lib/tasks/task-completion";

import { SwarmScreen } from "../lib/swarm/swarm-screen";

export function useTaskCompletion() {
	useEffect(() => {
		const screens = new Map<string, SwarmScreen>();
		const stop = globalThis.lazify.onPtyData(({ runId, data }) => {
			const run = watchedTaskRun(runId);
			if (!run) return;
			const screen = screens.get(runId) ?? new SwarmScreen();
			screens.set(runId, screen);
			screen.write(data);
			const match = doneLine(run.code).exec(screen.text());
			if (!match) return;
			unwatchTaskRun(runId);
			screens.delete(runId);
			screen.dispose();
			void reportTaskDone(run, match[1] ?? "");
		});
		return () => {
			stop();
			for (const screen of screens.values()) screen.dispose();
		};
	}, []);
}
