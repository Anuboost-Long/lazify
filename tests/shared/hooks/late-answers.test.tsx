// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { getDefaultStore } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
	selectedImportedTemplateAtom,
	selectedImportedTemplateIdAtom,
	toolScanLoadingAtom,
	toolScanReportAtom,
} from "@/shared/hooks/lazify-store/atoms";
import { useImportedTemplates } from "@/shared/hooks/lazify-store/use-imported-templates";
import { useToolScan } from "@/shared/hooks/lazify-store/use-tool-scan";
import { useDiagnostics } from "@/shared/hooks/use-diagnostics";
import { useExtensions } from "@/shared/hooks/use-extensions";
import { useProjectFormatter } from "@/shared/hooks/use-formatter";
import { usePictureInPicture } from "@/shared/hooks/use-picture-in-picture";
import { useProjectSearch } from "@/shared/ui/project-tree/search/useProjectSearch";

/** One call's answer, given when the test says so. */
interface Call {
	args: unknown[];
	resolve: (value: unknown) => void;
	reject: (reason: unknown) => void;
}

function held() {
	const calls: Call[] = [];
	const run = (...args: unknown[]) =>
		new Promise((resolve, reject) => {
			calls.push({ args, resolve, reject });
		});
	return { calls, run };
}

const lazify = (value: object) => Object.defineProperty(globalThis, "lazify", { configurable: true, value });
const settle = (work: () => void) =>
	act(async () => {
		work();
		await Promise.resolve();
	});
const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
	cleanup();
	vi.useRealTimers();
});

describe("useDiagnostics", () => {
	const finding = { line: 1, message: "from a" };

	it("drops one file's findings when another is opened, but keeps them through an edit", async () => {
		const lint = held();
		lazify({ lintFile: lint.run });
		const { result, rerender } = renderHook(({ path, text }) => useDiagnostics(path, text), {
			initialProps: { path: "/a.ts", text: "a" },
		});
		await wait(400);
		await settle(() => lint.calls[0].resolve({ diagnostics: [finding] }));
		rerender({ path: "/a.ts", text: "ab" });
		expect(result.current).toEqual({ diagnostics: [finding], scanning: true });

		rerender({ path: "/b.ts", text: "b" });
		expect(result.current.diagnostics).toEqual([]);
	});

	it("stops scanning when the scan fails", async () => {
		const lint = held();
		lazify({ lintFile: lint.run });
		const { result } = renderHook(() => useDiagnostics("/a.ts", "a"));
		await wait(400);
		await settle(() => lint.calls[0].reject({ code: "x", message: "no engine" }));
		expect(result.current).toEqual({ diagnostics: [], scanning: false });
	});
});

describe("useProjectFormatter", () => {
	const setup = () => {
		const config = held();
		const format = held();
		lazify({ projectFormatter: config.run, formatChangedFiles: format.run, onCodeFormatted: () => () => undefined });
		const view = renderHook(({ path }) => useProjectFormatter(path), { initialProps: { path: "/a" } });
		return { ...view, config, format };
	};

	it("ignores the last project's configuration when it answers late", async () => {
		const { result, rerender, config } = setup();
		rerender({ path: "/b" });
		await settle(() => config.calls[1].resolve({ configFile: "/b/.prettierrc" }));
		await settle(() => config.calls[0].resolve({ configFile: "/a/.prettierrc" }));
		expect(result.current.configFile).toBe("/b/.prettierrc");
	});

	it("does not report one project's formatting run on another", async () => {
		const { result, rerender, format } = setup();
		act(() => void result.current.format());
		rerender({ path: "/b" });
		await settle(() => format.calls[0].resolve({ configFile: "/a/.prettierrc", projectPath: "/a" }));
		expect(result.current).toMatchObject({ outcome: null, configFile: null, busy: false });
	});
});

describe("useExtensions", () => {
	it("keeps what a change answered when an older list arrives after it", async () => {
		const list = held();
		const toggle = held();
		lazify({
			listExtensions: list.run,
			toggleExtension: toggle.run,
			extensionInstallJobs: () => Promise.reject(new Error("no jobs")),
			onExtensionInstall: () => () => undefined,
		});
		const { result } = renderHook(() => useExtensions(true));
		act(() => result.current.setEnabled("sonar", true));
		await settle(() => toggle.calls[0].resolve([{ id: "sonar", enabled: true }]));
		await settle(() => list.calls[0].resolve([{ id: "sonar", enabled: false }]));

		expect(result.current.extensions).toEqual([{ id: "sonar", enabled: true }]);
		expect(result.current.loading).toBe(false);
	});

	it("stays busy on the change still running", async () => {
		const toggle = held();
		lazify({
			listExtensions: async () => [],
			toggleExtension: toggle.run,
			extensionInstallJobs: async () => [],
			onExtensionInstall: () => () => undefined,
		});
		const { result } = renderHook(() => useExtensions(true));
		act(() => result.current.setEnabled("one", true));
		act(() => result.current.setEnabled("two", true));
		await settle(() => toggle.calls[0].resolve([]));
		expect(result.current.busyId).toBe("two");
		await settle(() => toggle.calls[1].resolve([]));
		expect(result.current.busyId).toBeNull();
	});
});

it("usePictureInPicture believes a change over the older state it asked for", async () => {
	const state = held();
	let change: (state: object) => void = () => undefined;
	lazify({
		getPictureInPictureState: state.run,
		onPictureInPictureChanged: (listener: typeof change) => {
			change = listener;
			return () => undefined;
		},
	});
	const { result } = renderHook(() => usePictureInPicture("browser"));
	act(() => change({ open: true, source: "browser" }));
	await settle(() => state.calls[0].resolve({ open: false, source: null }));
	expect(result.current.open).toBe(true);
});

describe("useImportedTemplates", () => {
	it("shows the template picked last, whichever loads first", async () => {
		const get = held();
		lazify({ getImportedTemplate: get.run });
		const { result } = renderHook(() => useImportedTemplates());
		act(() => {
			void result.current.loadImportedTemplate("a");
			void result.current.loadImportedTemplate("b");
		});
		await settle(() => get.calls[1].resolve({ id: "b" }));
		await settle(() => get.calls[0].resolve({ id: "a" }));

		expect(getDefaultStore().get(selectedImportedTemplateIdAtom)).toBe("b");
		expect(getDefaultStore().get(selectedImportedTemplateAtom)).toEqual({ id: "b" });
	});

	it("does not bring a template back after the selection was cleared", async () => {
		const get = held();
		lazify({ getImportedTemplate: get.run });
		const { result } = renderHook(() => useImportedTemplates());
		act(() => void result.current.loadImportedTemplate("a"));
		await act(() => result.current.loadImportedTemplate(""));
		await settle(() => get.calls[0].resolve({ id: "a" }));
		expect(getDefaultStore().get(selectedImportedTemplateIdAtom)).toBe("");
	});
});

it("useToolScan keeps the newest report and loads until it is in", async () => {
	const scan = held();
	lazify({ scanTools: scan.run });
	const { result } = renderHook(() => useToolScan());
	const store = getDefaultStore();
	act(() => {
		void result.current.refreshToolScan();
		void result.current.refreshToolScan(true);
	});
	await settle(() => scan.calls[0].resolve({ tools: ["old"] }));
	expect(store.get(toolScanLoadingAtom)).toBe(true);
	await settle(() => scan.calls[1].resolve({ tools: ["new"] }));
	expect(store.get(toolScanReportAtom)).toEqual({ tools: ["new"] });
	expect(store.get(toolScanLoadingAtom)).toBe(false);
});

it("useProjectSearch does not answer a longer query with the shorter one's results", async () => {
	const search = held();
	lazify({ searchProject: search.run });
	const { result } = renderHook(() => useProjectSearch("/p"));
	act(() => result.current.setQuery("fo"));
	await wait(250);
	act(() => result.current.setQuery("foo"));
	await settle(() =>
		search.calls[0].resolve({ files: [], fileCount: 9, matchCount: 9, truncated: false, error: null }),
	);

	expect(result.current.searching).toBe(true);
	expect(result.current.result.matchCount).toBe(0);
	await wait(250);
	await settle(() =>
		search.calls[1].resolve({ files: [], fileCount: 1, matchCount: 1, truncated: false, error: null }),
	);
	expect(result.current.result.matchCount).toBe(1);
	expect(result.current.searching).toBe(false);
});
