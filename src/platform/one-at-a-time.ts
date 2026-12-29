/** Runs each piece of work after the one before it has settled, whether that one failed or not. */
export function oneAtATime() {
	let last: Promise<unknown> = Promise.resolve();

	return <T>(work: () => Promise<T>): Promise<T> => {
		const next = last.then(work);
		last = next.catch(() => undefined);

		return next;
	};
}
