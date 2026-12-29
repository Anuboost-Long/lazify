// @vitest-environment jsdom

import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const TABS_KEY = "lazify-browser-tabs";
const HISTORY_KEY = "lazify-browser-history";

async function mountTabs() {
	const { useBrowserTabs } = await import("@/features/browser/hooks/use-browser-tabs");
	return renderHook(() => useBrowserTabs());
}

async function mountHistory() {
	const { useBrowserHistory } = await import("@/features/browser/hooks/use-browser-history");
	return renderHook(() => useBrowserHistory());
}

const store = (key: string, value: unknown) => localStorage.setItem(key, JSON.stringify(value));

beforeEach(() => {
	localStorage.clear();
	vi.resetModules();
	Object.defineProperty(globalThis, "lazify", {
		configurable: true,
		value: { onBrowserOpenTab: vi.fn().mockReturnValue(() => {}) },
	});
});

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
});

describe("damaged saved data", () => {
	it("gives tabs saved under one id an id each", async () => {
		store(TABS_KEY, [
			{ id: "same", url: "https://a.test", title: "A" },
			{ id: "same", url: "https://b.test", title: "B" },
		]);
		const { result } = await mountTabs();
		const [first] = result.current.tabs;

		act(() => result.current.closeTab(first.id));

		expect(result.current.tabs.map((tab) => tab.url)).toEqual(["https://b.test"]);
	});

	it("drops a saved title or id that is not text", async () => {
		store(TABS_KEY, [null, { id: { a: 1 }, url: "https://a.test", title: { b: 2 } }, { url: 4 }]);
		const { result } = await mountTabs();

		expect(result.current.tabs).toHaveLength(1);
		expect(result.current.tabs[0].title).toBe("");
		expect(typeof result.current.tabs[0].id).toBe("string");
	});

	it("repairs history entries with no title or id", async () => {
		store(HISTORY_KEY, [
			{ url: "https://a.test", visitedAt: 2 },
			{ url: "https://b.test", visitedAt: 1, title: { b: 2 } },
		]);
		const { result } = await mountHistory();
		expect(result.current.history.map((entry) => entry.title)).toEqual(["", ""]);

		act(() => result.current.removeEntry(result.current.history[0].id));

		expect(result.current.history.map((entry) => entry.url)).toEqual(["https://b.test"]);
	});
});

describe("when storage is full", () => {
	beforeEach(() => {
		vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
			throw new DOMException("full", "QuotaExceededError");
		});
	});

	it("keeps the tabs working", async () => {
		const { result } = await mountTabs();
		act(() => void result.current.openTab("example.com"));
		expect(result.current.activeTab?.url).toBe("https://example.com");
	});

	it("keeps the history for this run", async () => {
		const { result } = await mountHistory();
		act(() => result.current.recordVisit("https://a.test", "A"));
		expect(result.current.history).toHaveLength(1);
	});
});

describe("the active tab", () => {
	it("stays active when another tab is dragged in front of it", async () => {
		store(TABS_KEY, [
			{ id: "a", url: "https://a.test", title: "A" },
			{ id: "b", url: "https://b.test", title: "B" },
		]);
		const { result } = await mountTabs();
		expect(result.current.activeId).toBe("a");

		act(() => result.current.reorderTab("b", "a"));

		expect(result.current.activeId).toBe("a");
	});

	it("stops being the history tab once it is sent to an address", async () => {
		const { result } = await mountTabs();
		act(() => void result.current.openHistoryTab("History"));
		const page = result.current.activeId;
		act(() => result.current.navigateActive("example.com"));

		expect(result.current.activeTab).toMatchObject({ url: "https://example.com", title: "" });
		expect(localStorage.getItem(TABS_KEY)).toContain("https://example.com");

		act(() => void result.current.openHistoryTab("History"));
		expect(result.current.activeId).not.toBe(page);
		expect(result.current.activeTab?.page).toBe("history");
	});
});
