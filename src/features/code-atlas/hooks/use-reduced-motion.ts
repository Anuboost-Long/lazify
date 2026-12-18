import { useSyncExternalStore } from "react";

const QUERY = "(prefers-reduced-motion: reduce)";

const subscribe = (onChange: () => void) => {
	const media = globalThis.matchMedia(QUERY);
	media.addEventListener("change", onChange);
	return () => media.removeEventListener("change", onChange);
};

export function useReducedMotion() {
	return useSyncExternalStore(subscribe, () => globalThis.matchMedia(QUERY).matches);
}
