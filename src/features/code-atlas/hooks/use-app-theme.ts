import { useSyncExternalStore } from "react";

export type AppTheme = "light" | "dark";

function subscribe(onChange: () => void) {
	const observer = new MutationObserver(onChange);
	observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
	return () => observer.disconnect();
}

const read = (): AppTheme => (document.documentElement.dataset.theme === "light" ? "light" : "dark");

/** The theme the app shell has set on the page, followed as it changes, for the parts drawn outside CSS. */
export function useAppTheme() {
	return useSyncExternalStore<AppTheme>(subscribe, read, () => "dark");
}
