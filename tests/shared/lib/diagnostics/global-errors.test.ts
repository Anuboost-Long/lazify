// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const logged: unknown[][] = [];
const warned: unknown[][] = [];

vi.mock("@/shared/lib/diagnostics/logger", () => ({
	logError: (...args: unknown[]) => {
		logged.push(args);
		return Promise.resolve();
	},
	logWarn: (...args: unknown[]) => {
		warned.push(args);
		return Promise.resolve();
	},
}));

const { getFatalError, installGlobalErrorLogging, onFatalError, resetFatalErrorForTests } =
	await import("@/shared/lib/diagnostics/global-errors");

const subscriptions = new Set<() => void>();
function observe(seen: unknown[]) {
	const unsubscribe = onFatalError((error) => seen.push(error));
	subscriptions.add(unsubscribe);
	return unsubscribe;
}

beforeEach(() => {
	logged.length = 0;
	warned.length = 0;
	resetFatalErrorForTests();
	installGlobalErrorLogging();
});

afterEach(() => {
	for (const unsubscribe of subscriptions) unsubscribe();
	subscriptions.clear();
	resetFatalErrorForTests();
});

describe("installGlobalErrorLogging", () => {
	it("logs and shows the first uncaught error", () => {
		const seen: unknown[] = [];
		const unsubscribe = observe(seen);

		globalThis.dispatchEvent(Object.assign(new Event("error"), { message: "boom", error: new Error("boom") }));

		expect(seen).toHaveLength(1);
		expect(getFatalError()?.message).toBe("boom");
		expect(logged).toHaveLength(1);
		expect(logged[0][1]).toBe("boom");

		unsubscribe();
	});

	it("logs an unhandled rejection but never shows it — usually a failed fetch or an unported feature, not a broken window", () => {
		const seen: unknown[] = [];
		observe(seen);

		globalThis.dispatchEvent(Object.assign(new Event("unhandledrejection"), { reason: "nope" }));

		expect(seen).toHaveLength(0);
		expect(getFatalError()).toBeNull();
		expect(logged).toEqual([["window", "Unhandled rejection", "nope"]]);
	});

	it("does not show a second error once one is already shown, but still logs it", () => {
		const seen: unknown[] = [];
		observe(seen);

		globalThis.dispatchEvent(Object.assign(new Event("error"), { message: "first", error: new Error("first") }));
		globalThis.dispatchEvent(Object.assign(new Event("error"), { message: "second", error: new Error("second") }));

		expect(seen).toHaveLength(1);
		expect(getFatalError()?.message).toBe("first");
		expect(logged).toHaveLength(2);
		expect(logged[1][1]).toContain("second");
	});

	it("installs its listeners only once even if called again", () => {
		installGlobalErrorLogging();

		const seen: unknown[] = [];
		observe(seen);

		globalThis.dispatchEvent(Object.assign(new Event("error"), { message: "once", error: new Error("once") }));

		expect(seen).toHaveLength(1);
		expect(logged).toHaveLength(1);
	});
});

describe("ResizeObserver loop notices", () => {
	const notices = [
		"ResizeObserver loop completed with undelivered notifications.",
		"ResizeObserver loop limit exceeded",
	];
	const fire = (message: string, error?: unknown) =>
		globalThis.dispatchEvent(Object.assign(new Event("error"), { message, error }));

	it.each(notices)("does not show %j, and records it once as a warning", (message) => {
		const seen: unknown[] = [];
		observe(seen);

		fire(message);
		fire(message);

		expect(seen).toHaveLength(0);
		expect(getFatalError()).toBeNull();
		expect(logged).toHaveLength(0);
		expect(warned).toEqual([["window", message]]);
	});

	it("records each distinct notice", () => {
		notices.forEach((message) => fire(message));

		expect(warned).toEqual(notices.map((message) => ["window", message]));
		expect(getFatalError()).toBeNull();
	});

	describe.each(notices)("%s", (message) => {
		it("warns once for absent, null and undefined payloads", () => {
			globalThis.dispatchEvent(Object.assign(new Event("error"), { message }));
			fire(message, null);
			fire(message, undefined);
			expect(warned).toEqual([["window", message]]);
			expect(logged).toEqual([]);
			expect(getFatalError()).toBeNull();
		});

		it.each([false, 0, "", NaN])("keeps the falsy payload %j fatal", (payload) => {
			fire(message, payload);
			expect(getFatalError()?.detail).toBe(payload);
			expect(logged).toEqual([["window", message, payload]]);
			expect(warned).toEqual([]);
		});

		it.each([false, true])("preserves error identity and stack with prior warning %s", (warnFirst) => {
			const seen: unknown[] = [];
			observe(seen);
			const error = new Error(message);
			const stack = error.stack;
			if (warnFirst) fire(message, null);
			fire(message, error);
			expect(seen).toEqual([{ scope: "window", message, detail: error }]);
			expect(getFatalError()?.detail).toBe(error);
			expect(logged).toEqual([["window", message, error]]);
			expect(logged[0][2]).toBe(error);
			expect(stack).toContain(message);
			expect(error.stack).toBe(stack);
			expect(warned).toEqual(warnFirst ? [["window", message]] : []);
		});
	});

	it("stops notifying an unsubscribed listener", () => {
		const seen: unknown[] = [];
		const unsubscribe = observe(seen);
		unsubscribe();
		fire(notices[0], new Error(notices[0]));
		expect(seen).toEqual([]);
		expect(getFatalError()?.message).toBe(notices[0]);
	});

	it.each([
		"ResizeObserver loop completed with undelivered notifications",
		"resizeobserver loop limit exceeded",
		"ResizeObserver loop limit exceeded.",
		" ResizeObserver loop limit exceeded",
		"Uncaught ResizeObserver loop limit exceeded",
		"ResizeObserver loop limit exceeded while measuring",
		"ResizeObserver",
		"",
	])("still shows the near miss %j", (message) => {
		fire(message);

		expect(getFatalError()?.message).toBe(message);
		expect(warned).toHaveLength(0);
		expect(logged).toHaveLength(1);
	});

	it("still shows an unrelated error that arrives after a notice, and keeps both records", () => {
		const seen: unknown[] = [];
		observe(seen);

		fire(notices[0]);
		fire("boom", new Error("boom"));

		expect(seen).toHaveLength(1);
		expect(getFatalError()?.message).toBe("boom");
		expect(warned).toEqual([["window", notices[0]]]);
		expect(logged).toHaveLength(1);
	});

	it("keeps an error that was already shown, and still records a later notice", () => {
		fire("boom", new Error("boom"));
		fire(notices[1]);

		expect(getFatalError()?.message).toBe("boom");
		expect(logged).toHaveLength(1);
		expect(warned).toEqual([["window", notices[1]]]);
	});
});
