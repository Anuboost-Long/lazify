import { useCallback, useEffect, useRef, useState } from "react";

import { errorMessage } from "@/platform/error-message";
import { inTurn } from "@/shared/lib/in-turn";

export interface StoredListError {
	during: "read" | "change";
	message: string;
}

/**
 * A list read from storage, and the changes made to it.
 *
 * Only the newest read is shown, and changes run one after another. A failure
 * lands in `error` instead of rejecting, so a click handler can ignore it and
 * the panel can still say what went wrong.
 */
export function useStoredList<Item>(read: () => Promise<Item[]>) {
	const [items, setItems] = useState<Item[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<StoredListError | null>(null);
	const [oneByOne] = useState(inTurn);
	const currentRead = useRef(read);
	const newestRead = useRef(0);
	const unfinishedChanges = useRef(0);

	const refresh = useCallback(async () => {
		newestRead.current += 1;
		const thisRead = newestRead.current;

		try {
			const found = await currentRead.current();
			if (thisRead !== newestRead.current) return;
			setItems(found);
			setError((current) => (current?.during === "read" ? null : current));
		} catch (reason) {
			if (thisRead !== newestRead.current) return;
			setError({ during: "read", message: errorMessage(reason) });
		}

		setLoading(false);
	}, []);

	useEffect(() => {
		currentRead.current = read;
		void refresh();
	}, [read, refresh]);

	/** Resolves to null when the change failed. */
	const change = useCallback(
		async <Result>(write: () => Promise<Result>): Promise<Result | null> => {
			unfinishedChanges.current += 1;
			// A read already on its way holds the list as it was before this change.
			newestRead.current += 1;

			try {
				return await oneByOne(write);
			} catch (reason) {
				setError({ during: "change", message: errorMessage(reason) });
				return null;
			} finally {
				unfinishedChanges.current -= 1;
				if (unfinishedChanges.current === 0) await refresh();
			}
		},
		[oneByOne, refresh],
	);

	const dismissError = useCallback(() => setError(null), []);

	return { items, setItems, loading, error, dismissError, refresh, change };
}
