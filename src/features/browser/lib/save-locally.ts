/** Full storage costs what would have been remembered, never the browser itself. */
export function saveLocally(key: string, value: unknown) {
	try {
		globalThis.localStorage.setItem(key, JSON.stringify(value));
	} catch {
		// Still held in memory for this run.
	}
}
