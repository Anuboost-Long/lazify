import type { BrowserViewLoadFailureReason } from "@chain/sdk";
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

import type { Guest } from "@/platform/browser-view";
import { errorMessage } from "@/platform/error-message";

import { classifyLoadError, type BrowserError } from "../lib/browser-error";
import type { BrowserTab } from "./use-browser-tabs";

/** Watches one guest for loads that never arrived, so the tab can show why. */
export function usePageLoadError(
	viewRef: RefObject<Guest | null>,
	tab: BrowserTab,
	/** Changes when the tab is given a new view in place of one that closed. */
	viewKey: number,
) {
	const [error, setError] = useState<BrowserError | null>(null);
	/** An address the view would not even start on, so reloading it would show the page before. */
	const refusedUrl = useRef<string | null>(null);
	const requestedUrl = useRef("");

	useEffect(() => {
		const view = viewRef.current;
		if (!view) return;

		const clearOnNewLoad = () => {
			refusedUrl.current = null;
			setError(null);
		};

		const recordFailedLoad = (event: Event) => {
			const { reason, errorCode, errorDescription, validatedURL, isMainFrame } = event as Event & {
				reason?: BrowserViewLoadFailureReason;
				errorCode?: number;
				errorDescription?: string;
				validatedURL?: string;
				isMainFrame?: boolean;
			};

			// A broken iframe is the page's problem; covering a page that did load
			// would be worse than the gap it is left with.
			if (isMainFrame === false) return;

			// A stopped or superseded load is never reported, so whatever arrives failed.
			setError({
				kind: classifyLoadError(reason ?? "other", globalThis.navigator?.onLine ?? true),
				url: validatedURL || tab.currentUrl || tab.url,
				code: errorCode ?? 0,
				description: errorDescription ?? "",
			});
		};

		// The page loaded and its process died afterwards, which never reaches
		// did-fail-load.
		const recordCrash = () => {
			setError({
				kind: "page-crashed",
				url: tab.currentUrl || tab.url,
				code: 0,
				description: "",
			});
		};

		// The view never came to be; the platform has logged why.
		const recordClosed = () => {
			setError({ kind: "unknown", url: tab.url, code: 0, description: "" });
		};

		view.addEventListener("did-start-loading", clearOnNewLoad);
		view.addEventListener("did-fail-load", recordFailedLoad);
		view.addEventListener("crashed", recordCrash);
		view.addEventListener("closed", recordClosed);

		return () => {
			view.removeEventListener("did-start-loading", clearOnNewLoad);
			view.removeEventListener("did-fail-load", recordFailedLoad);
			view.removeEventListener("crashed", recordCrash);
			view.removeEventListener("closed", recordClosed);
		};
	}, [tab.id, tab.url, tab.currentUrl, viewRef, viewKey]);

	const load = useCallback(
		(url: string) => {
			refusedUrl.current = null;
			requestedUrl.current = url;
			setError(null);

			const view = viewRef.current;
			view?.loadURL(url).catch((reason: unknown) => {
				if (viewRef.current !== view || requestedUrl.current !== url) return;

				refusedUrl.current = url;
				setError({ kind: "unknown", url, code: 0, description: errorMessage(reason) });
			});
		},
		[viewRef],
	);

	const retry = useCallback(() => {
		if (refusedUrl.current) {
			load(refusedUrl.current);
			return;
		}

		setError(null);

		const view = viewRef.current;
		if (!view) return;

		view.reload();
	}, [load, viewRef]);

	const clear = useCallback(() => setError(null), []);

	return { error, load, retry, clear };
}
