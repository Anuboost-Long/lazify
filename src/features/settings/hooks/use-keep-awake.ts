import { useEffect, useRef, useState } from "react";

import { errorMessage } from "@/platform/error-message";
import { inTurn } from "@/shared/lib/in-turn";

// Shared, so Settings reopened during a save reads the choice after it is written.
const oneAtATime = inTurn();

export function useKeepAwake() {
	const [keepAwake, setKeepAwake] = useState(true);
	const [problem, setProblem] = useState<string | null>(null);
	const latestChange = useRef(0);

	useEffect(() => {
		void oneAtATime(() => globalThis.lazify.keepAwake())
			.then((stored) => {
				if (latestChange.current === 0) setKeepAwake(stored);
			})
			.catch(() => undefined);
	}, []);

	function updateKeepAwake(enabled: boolean) {
		latestChange.current += 1;
		const change = latestChange.current;
		setKeepAwake(enabled);
		setProblem(null);
		void oneAtATime(() => globalThis.lazify.setKeepAwake(enabled)).catch(async (error: unknown) => {
			const stored = await globalThis.lazify.keepAwake().catch(() => !enabled);
			if (change !== latestChange.current) return;
			setKeepAwake(stored);
			setProblem(errorMessage(error));
		});
	}

	return { keepAwake, problem, updateKeepAwake };
}
