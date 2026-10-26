import { desktop } from "@chain/sdk";

const POLL_MS = 50;

/**
 * Resolves once the window has first appeared — at once if it already has,
 * or if there's no window to ask.
 *
 * `onShown` fires once, from the main thread, the moment the window is
 * revealed — and is gone for good if this subscribes a moment too late.
 * That's not rare: a page heavy enough to delay its own mount past that
 * moment makes it the common case, not an edge case. Polling `isShown()`
 * alongside it means a missed event costs at most one poll interval, never
 * the rest of the session.
 */
export function whenWindowShown(): Promise<void> {
	return new Promise((resolve) => {
		let settled = false;

		const finish = () => {
			if (settled) return;
			settled = true;
			clearInterval(poll);
			unsubscribe();
			resolve();
		};

		const checkNow = () =>
			void desktop.window
				.isShown()
				.then((shown) => shown && finish())
				.catch(finish);

		const unsubscribe = desktop.window.onShown(finish);
		const poll = setInterval(checkNow, POLL_MS);
		checkNow();
	});
}
