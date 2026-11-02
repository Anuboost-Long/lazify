import { useEffect, useState } from "react";

const STORAGE_KEY = "lazify-code-atlas-panels";

export interface AtlasPanels {
	explorer: boolean;
	dock: boolean;
}

function storedPanels(): AtlasPanels {
	try {
		return { explorer: true, dock: true, ...JSON.parse(globalThis.localStorage.getItem(STORAGE_KEY) ?? "{}") };
	} catch {
		return { explorer: true, dock: true };
	}
}

const isTyping = (target: EventTarget | null) =>
	target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));

/** Collapses both for the whole map, or brings both back once both are collapsed. */
function focusToggled(current: AtlasPanels): AtlasPanels {
	const open = !current.explorer && !current.dock;
	return { explorer: open, dock: open };
}

/** Which side panels are open, remembered between visits; `[`, `]` and `F` toggle them. */
export function useAtlasPanels() {
	const [panels, setPanels] = useState(storedPanels);

	useEffect(() => {
		globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(panels));
	}, [panels]);

	const toggle = (panel: keyof AtlasPanels) => setPanels((current) => ({ ...current, [panel]: !current[panel] }));
	const toggleFocus = () => setPanels(focusToggled);
	const focused = !panels.explorer && !panels.dock;

	useEffect(() => {
		const onKey = (event: KeyboardEvent) => {
			if (isTyping(event.target) || event.metaKey || event.ctrlKey || event.altKey) return;
			if (event.key === "[") setPanels((current) => ({ ...current, explorer: !current.explorer }));
			else if (event.key === "]") setPanels((current) => ({ ...current, dock: !current.dock }));
			else if (event.key === "f" || event.key === "F") setPanels(focusToggled);
			else return;
			event.preventDefault();
		};
		globalThis.addEventListener("keydown", onKey);
		return () => globalThis.removeEventListener("keydown", onKey);
	}, []);

	return { panels, toggle, toggleFocus, focused };
}
