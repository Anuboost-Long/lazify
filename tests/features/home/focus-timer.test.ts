// @vitest-environment jsdom

import { act, renderHook } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { createElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { formatCountdown, useFocusTimer } from "@/features/home/desktop/widgets/use-focus-timer";

const now = new Date("2026-10-18T09:00:00.000Z");

function renderTimer() {
	const store = createStore();
	return renderHook(() => useFocusTimer(now), {
		wrapper: ({ children }: { children: ReactNode }) => createElement(Provider, { store }, children),
	});
}

beforeEach(() => localStorage.clear());

describe("focus timer length", () => {
	it("starts at 25 minutes and takes any whole number of minutes while idle", () => {
		const { result } = renderTimer();
		expect(formatCountdown(result.current.remainingMs)).toBe("25:00");
		expect(result.current.idle).toBe(true);

		act(() => result.current.setMinutes(42));
		expect(formatCountdown(result.current.remainingMs)).toBe("42:00");
		expect(result.current.minutes).toBe(42);
	});

	it("stays between 1 minute and 23 hours 59 minutes", () => {
		const { result } = renderTimer();

		act(() => result.current.setMinutes(0));
		expect(result.current.minutes).toBe(1);

		act(() => result.current.setMinutes(5000));
		expect(result.current.minutes).toBe(23 * 60 + 59);
	});

	it("shows hours once the length passes an hour", () => {
		expect(formatCountdown(90 * 60 * 1000)).toBe("1:30:00");
		expect(formatCountdown(59 * 60 * 1000 + 5000)).toBe("59:05");
	});

	it("is no longer idle once started, and reset returns to the chosen length", () => {
		const { result } = renderTimer();
		act(() => result.current.setMinutes(30));

		act(() => result.current.start());
		expect(result.current.idle).toBe(false);

		act(() => result.current.reset());
		expect(result.current.idle).toBe(true);
		expect(formatCountdown(result.current.remainingMs)).toBe("30:00");
	});
});

describe("focus timer against the clock", () => {
	const START = new Date("2026-10-18T09:00:00.900Z").getTime();

	beforeEach(() => {
		vi.useFakeTimers();
		vi.setSystemTime(START);
	});

	afterEach(() => vi.useRealTimers());

	it("never shows more than the length it was started with", () => {
		// The screen's clock last ticked 900 ms before the press.
		const { result } = renderTimer();
		act(() => result.current.start());

		expect(formatCountdown(result.current.remainingMs)).toBe("25:00");
	});

	it("gains no time from starting and pausing quickly", () => {
		const { result } = renderTimer();

		for (let press = 0; press < 10; press++) {
			act(() => result.current.start());
			vi.advanceTimersByTime(100);
			act(() => result.current.pause());
		}

		expect(result.current.remainingMs).toBe(25 * 60 * 1000 - 1000);
	});
});

describe("a saved focus timer that makes no sense", () => {
	const MINUTE = 60 * 1000;

	const restore = async (stored: string) => {
		localStorage.setItem("lazify-desktop-focus-timer", stored);
		vi.resetModules();
		const restored = await import("@/features/home/desktop/widgets/use-focus-timer");
		return renderHook(() => restored.useFocusTimer(now)).result.current;
	};

	it.each([
		'{"endsAt":null,"remainingMs":-5000,"durationMs":1500000}',
		'{"endsAt":null,"remainingMs":1e999,"durationMs":1500000}',
		'{"endsAt":"soon","remainingMs":1500000,"durationMs":1500000}',
		'{"endsAt":null,"remainingMs":0,"durationMs":0}',
		'{"endsAt":null,"remainingMs":60000,"durationMs":-1}',
	])("comes back ready to start from %s", async (stored) => {
		const timer = await restore(stored);

		expect(timer.running).toBe(false);
		expect(timer.done).toBe(false);
		expect(timer.minutes).toBe(25);
		expect(timer.remainingMs).toBeGreaterThan(0);
		expect(timer.remainingMs).toBeLessThanOrEqual(25 * MINUTE);
	});

	it("keeps a paused timer and one still running", async () => {
		const paused = await restore(JSON.stringify({ endsAt: null, remainingMs: 7 * MINUTE, durationMs: 40 * MINUTE }));
		expect([paused.remainingMs, paused.minutes]).toEqual([7 * MINUTE, 40]);

		const running = await restore(
			JSON.stringify({ endsAt: now.getTime() + MINUTE, remainingMs: 7 * MINUTE, durationMs: 40 * MINUTE }),
		);
		expect([running.running, running.remainingMs]).toEqual([true, MINUTE]);
	});
});
