// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { cursorView, hideCursor, showCursor, subscribeCursor } from "@/features/agents/lib/app-control/cursor";

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
});

it("does not notify subscribers when nothing happens, however long the cursor rests", () => {
	const listener = vi.fn();
	const stop = subscribeCursor(listener);
	showCursor(document.createElement("button"), "Click");
	hideCursor();
	listener.mockClear();
	vi.advanceTimersByTime(10 * 60_000);
	expect(listener).not.toHaveBeenCalled();
	expect(cursorView().target).toBeNull();
	stop();
});
