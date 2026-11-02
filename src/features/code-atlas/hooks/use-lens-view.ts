import { useCallback, useState } from "react";

import type { LensView } from "../components/lens/ViewToggle";

const STORAGE_KEY = "lazify-code-atlas-view";

function canDrawScene() {
	const canvas = document.createElement("canvas");
	return Boolean(canvas.getContext("webgl2") ?? canvas.getContext("webgl"));
}

/**
 * Whether the Screens lens is the 3D board or the lists. A choice is remembered;
 * with none, the board opens where the device can draw it.
 */
export function useLensView() {
	const [view, setView] = useState<LensView>(() => {
		const stored = globalThis.localStorage?.getItem(STORAGE_KEY);
		if (stored === "scene" || stored === "list") return stored;
		return canDrawScene() ? "scene" : "list";
	});
	const chooseView = useCallback((next: LensView) => {
		globalThis.localStorage?.setItem(STORAGE_KEY, next);
		setView(next);
	}, []);
	return { view, chooseView };
}
