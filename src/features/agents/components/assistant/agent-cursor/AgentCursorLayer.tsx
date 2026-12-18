import { useSyncExternalStore } from "react";

import { cursorView, subscribeCursor, takeOverFromAgent } from "../../../lib/app-control/cursor";
import { AgentCursor } from "./AgentCursor";

export function AgentCursorLayer() {
	const { target, caption } = useSyncExternalStore(subscribeCursor, cursorView);
	return <AgentCursor caption={caption} target={target} onTakeover={takeOverFromAgent} />;
}
