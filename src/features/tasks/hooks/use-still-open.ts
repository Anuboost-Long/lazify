import { useCallback, useEffect, useRef } from "react";

/** Says whether the component is still on screen, for work that outlives it. */
export function useStillOpen(): () => boolean {
	const open = useRef(true);

	useEffect(() => {
		open.current = true;
		return () => {
			open.current = false;
		};
	}, []);

	return useCallback(() => open.current, []);
}
