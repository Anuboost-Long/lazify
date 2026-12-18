// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { describe, expect, it, vi } from "vitest";

import { usePanelResize } from "@/features/agents/hooks/use-panel-resize";

function pointerDown(x: number, y: number) {
	return {
		button: 0,
		clientX: x,
		clientY: y,
		preventDefault: vi.fn(),
		stopPropagation: vi.fn(),
	} as unknown as ReactPointerEvent;
}

function pointer(type: "pointermove" | "pointerup", x: number, y: number) {
	const event = new Event(type);
	Object.assign(event, { clientX: x, clientY: y });
	globalThis.dispatchEvent(event);
}

describe("panel resize by pointer", () => {
	it("previews and commits exact dimensions", () => {
		const onSetSize = vi.fn();
		const { result } = renderHook(() => usePanelResize(onSetSize));

		const down = pointerDown(0, 0);
		Object.assign(down, {
			currentTarget: { closest: () => ({ getBoundingClientRect: () => ({ width: 400, height: 300 }) }) },
		});

		act(() => result.current.startResize("a", down));
		act(() => pointer("pointermove", 60, 60));

		expect(result.current.resizing).toEqual({ runId: "a", dimensions: { width: 460, height: 360 } });

		act(() => pointer("pointerup", 60, 60));

		expect(onSetSize).toHaveBeenCalledWith("a", { width: 460, height: 360 });
		expect(result.current.resizing).toBeNull();
	});

	it("does not shrink past a usable terminal", () => {
		const onSetSize = vi.fn();
		const { result } = renderHook(() => usePanelResize(onSetSize));

		const down = pointerDown(0, 0);
		Object.assign(down, {
			currentTarget: { closest: () => ({ getBoundingClientRect: () => ({ width: 400, height: 300 }) }) },
		});

		act(() => result.current.startResize("a", down));
		act(() => pointer("pointermove", -400, -400));
		act(() => pointer("pointerup", -400, -400));

		expect(onSetSize).toHaveBeenCalledWith("a", { width: 280, height: 180 });
	});

	it("cancels a resize with Escape", () => {
		const onSetSize = vi.fn();
		const { result } = renderHook(() => usePanelResize(onSetSize));

		const down = pointerDown(0, 0);
		Object.assign(down, {
			currentTarget: { closest: () => ({ getBoundingClientRect: () => ({ width: 400, height: 300 }) }) },
		});

		act(() => result.current.startResize("a", down));
		act(() => pointer("pointermove", -60, 0));
		expect(result.current.resizing).toEqual({ runId: "a", dimensions: { width: 340, height: 300 } });

		act(() => globalThis.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })));
		act(() => pointer("pointerup", -60, 0));

		expect(onSetSize).not.toHaveBeenCalled();
		expect(result.current.resizing).toBeNull();
	});
});
