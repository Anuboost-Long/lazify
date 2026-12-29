/** Runs each piece of work after the one before it, so two read-change-write saves can't undo each other. */
export function inTurn() {
	let last: Promise<unknown> = Promise.resolve();

	return <T>(work: () => Promise<T>): Promise<T> => {
		const run = last.then(work);
		last = run.catch(() => undefined);

		return run;
	};
}
