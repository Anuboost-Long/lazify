import { useEffect, useState } from "react";

import { onPtyData } from "@/platform/terminal";

const BUSY_WINDOW_MS = 4_000;
const CHECK_MS = 1_000;

export function useBusyRunIds() {
	const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());

	useEffect(() => {
		const lastOutput = new Map<string, number>();
		const stopListening = onPtyData(({ runId }) => {
			lastOutput.set(runId, Date.now());
			setBusy((current) => (current.has(runId) ? current : new Set(current).add(runId)));
		});
		const timer = setInterval(() => {
			const now = Date.now();
			setBusy((current) => {
				const still = [...current].filter((runId) => now - (lastOutput.get(runId) ?? 0) < BUSY_WINDOW_MS);
				return still.length === current.size ? current : new Set(still);
			});
		}, CHECK_MS);
		return () => {
			stopListening();
			clearInterval(timer);
		};
	}, []);

	return busy;
}
