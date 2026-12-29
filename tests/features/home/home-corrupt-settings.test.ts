// @vitest-environment jsdom

import { cleanup, renderHook, act } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useDesktopWindows } from "@/features/home/desktop/windows/use-desktop-windows";

const OPEN = "lazify-desktop-open-windows";
const FRAMES = "lazify-desktop-frames";
const bounds = { width: 1200, height: 800 };
const frame = { x: 10, y: 20, width: 500, height: 400 };

beforeEach(() => localStorage.clear());

afterEach(() => {
	cleanup();
	vi.useRealTimers();
});

const renderWindows = () => renderHook(() => useDesktopWindows(bounds)).result;

describe("saved windows that no longer make sense", () => {
	it.each(["null", "{}", "5", '"tasks"'])("starts with an empty desktop from %s", (stored) => {
		localStorage.setItem(OPEN, stored);
		expect(renderWindows().current.windows).toEqual([]);
	});

	it("keeps the windows it can draw and drops the rest", () => {
		const good = { id: "tasks", frame, z: 3, minimized: false, maximized: false };
		localStorage.setItem(
			OPEN,
			JSON.stringify([
				null,
				good,
				good,
				{ ...good, id: "settings" },
				{ ...good, id: "toString" },
				{ ...good, id: 4 },
				{ ...good, id: "projects", frame: undefined },
				{ ...good, id: "customize", frame: { ...frame, x: null } },
				{ ...good, id: "agent:one", z: "high" },
			]),
		);

		const { windows, frontmost } = renderWindows().current;
		expect(windows.map((window) => window.id)).toEqual(["tasks", "agent:one"]);
		expect(frontmost).toBe(3);
	});

	it.each(["null", "[]", '{"tasks":null}', '{"tasks":{"x":"left"}}'])(
		"opens a window at its usual place when the saved positions are %s",
		(stored) => {
			localStorage.setItem(FRAMES, stored);
			const result = renderWindows();
			act(() => result.current.openWindow("tasks"));

			expect(Object.values(result.current.windows[0].frame).every(Number.isFinite)).toBe(true);
		},
	);
});

describe("remembering where windows were left", () => {
	it("saves both windows when one is moved right after the other", () => {
		vi.useFakeTimers();
		const result = renderWindows();
		act(() => result.current.openWindow("tasks"));
		act(() => result.current.openWindow("projects"));

		act(() => result.current.setFrame("tasks", frame));
		act(() => result.current.setFrame("projects", { ...frame, x: 90 }));
		vi.advanceTimersByTime(300);

		const saved = JSON.parse(localStorage.getItem(FRAMES) ?? "{}");
		expect(saved.tasks).toEqual(frame);
		expect(saved.projects.x).toBe(90);
	});
});

describe("saved widgets", () => {
	it("shows a widget saved twice only once", async () => {
		localStorage.setItem("lazify-desktop-personalization", JSON.stringify({ widgets: ["date", "date", "clock", 3] }));
		vi.resetModules();
		const { useDesktopPersonalization } =
			await import("@/features/home/desktop/personalize/use-desktop-personalization");
		const { result } = renderHook(() => useDesktopPersonalization());

		expect(result.current.personalization.widgets).toEqual(["date"]);
	});
});
