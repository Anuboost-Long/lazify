import { useCallback, useEffect, useState } from "react";

import { errorMessage } from "@/platform/error-message";
import type { LazyShieldState } from "@/shared/lib/browser/lazy-shield";

/**
 * Lazy Shield's state, mirrored from main.
 *
 * Main owns it, because the shield has to be up before a restored tab starts
 * loading — a preference read in the renderer would arrive too late.
 */
export function useLazyShield() {
	const [enabled, setEnabled] = useState(false);
	const [ready, setReady] = useState(false);
	const [blocked, setBlocked] = useState(0);
	const [busy, setBusy] = useState(false);
	/** Why the last switch did not happen. */
	const [error, setError] = useState<string | null>(null);

	const adopt = useCallback((state: LazyShieldState) => {
		setEnabled(state.enabled);
		setReady(state.ready);
		setBlocked(state.blocked);
	}, []);

	useEffect(() => {
		let cancelled = false;

		void globalThis.lazify
			.getLazyShieldState()
			.then((state) => {
				if (!cancelled) adopt(state);
			})
			.catch(() => undefined);

		// Blocking is counted in main, where the requests are actually cancelled.
		const stop = globalThis.lazify.onLazyShieldBlocked(({ blocked: count }) => {
			setBlocked(count);
		});

		return () => {
			cancelled = true;
			stop();
		};
	}, [adopt]);

	// The first enable builds the filter engine, which can take a moment on a
	// cold cache — hence the busy flag rather than an optimistic flip.
	const toggle = useCallback(
		async (next: boolean) => {
			setBusy(true);
			setError(null);
			try {
				adopt(await globalThis.lazify.setLazyShield(next));
			} catch (reason) {
				setError(errorMessage(reason));
				await globalThis.lazify
					.getLazyShieldState()
					.then(adopt)
					.catch(() => undefined);
			} finally {
				setBusy(false);
			}
		},
		[adopt],
	);

	return { enabled, ready, blocked, busy, error, toggle };
}
