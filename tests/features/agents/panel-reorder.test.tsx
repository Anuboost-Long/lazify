// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { usePanelReorder } from "@/features/agents/hooks/use-panel-reorder";

const pointerDown = (x: number, y: number, button = 0) => ({ button, clientX: x, clientY: y }) as ReactPointerEvent;

function pointer(type: string, x: number, y: number, buttons = 1) {
	const event = new Event(type);
	Object.assign(event, { clientX: x, clientY: y, buttons });
	globalThis.dispatchEvent(event);
}

function panelAt(runId: string | null) {
	const element = runId ? document.createElement("div") : null;
	if (element && runId) element.dataset.panelRunId = runId;
	document.elementFromPoint = () => element;
}

describe("panel reorder by pointer", () => {
	afterEach(() => vi.restoreAllMocks());

	it("reorders onto the panel under the pointer on release", () => {
		const onReorder = vi.fn();
		const { result } = renderHook(() => usePanelReorder(onReorder));

		act(() => result.current.startDrag("a", pointerDown(0, 0)));
		panelAt("b");
		act(() => pointer("pointermove", 40, 0));

		expect(result.current.draggingId).toBe("a");
		expect(result.current.dropTargetId).toBe("b");

		act(() => pointer("pointerup", 40, 0));

		expect(onReorder).toHaveBeenCalledWith("a", "b");
		expect(result.current.draggingId).toBeNull();
		expect(result.current.dropTargetId).toBeNull();
	});

	it("treats a small movement as a click, not a drag", () => {
		const onReorder = vi.fn();
		const { result } = renderHook(() => usePanelReorder(onReorder));

		act(() => result.current.startDrag("a", pointerDown(0, 0)));
		panelAt("b");
		act(() => pointer("pointermove", 2, 1));
		act(() => pointer("pointerup", 2, 1));

		expect(onReorder).not.toHaveBeenCalled();
		expect(result.current.draggingId).toBeNull();
	});

	it("does nothing when released over its own panel or empty space", () => {
		const onReorder = vi.fn();
		const { result } = renderHook(() => usePanelReorder(onReorder));

		act(() => result.current.startDrag("a", pointerDown(0, 0)));
		panelAt("a");
		act(() => pointer("pointermove", 40, 0));
		expect(result.current.dropTargetId).toBeNull();

		panelAt(null);
		act(() => pointer("pointermove", 80, 0));
		act(() => pointer("pointerup", 80, 0));

		expect(onReorder).not.toHaveBeenCalled();
	});

	it("cancels on Escape and ignores non-primary buttons", () => {
		const onReorder = vi.fn();
		const { result } = renderHook(() => usePanelReorder(onReorder));

		act(() => result.current.startDrag("a", pointerDown(0, 0, 2)));
		panelAt("b");
		act(() => pointer("pointermove", 40, 0));
		expect(result.current.draggingId).toBeNull();

		act(() => result.current.startDrag("a", pointerDown(0, 0)));
		act(() => pointer("pointermove", 40, 0));
		act(() => void globalThis.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })));
		act(() => pointer("pointerup", 40, 0));

		expect(onReorder).not.toHaveBeenCalled();
		expect(result.current.draggingId).toBeNull();
	});

	it("clears the dragging state when the button was released out of sight", () => {
		const { result } = renderHook(() => usePanelReorder(vi.fn()));

		act(() => result.current.startDrag("a", pointerDown(0, 0)));
		panelAt("b");
		act(() => pointer("pointermove", 40, 0));
		expect(result.current.draggingId).toBe("a");

		act(() => pointer("pointermove", 60, 0, 0));

		expect(result.current.draggingId).toBeNull();
		expect(result.current.dropTargetId).toBeNull();
	});

	it("clears the dragging state when the grid unmounts mid-drag", () => {
		const { result, unmount } = renderHook(() => usePanelReorder(vi.fn()));

		act(() => result.current.startDrag("a", pointerDown(0, 0)));
		act(() => pointer("pointermove", 40, 0));
		unmount();

		expect(document.body.style.cursor).toBe("");
	});
});
