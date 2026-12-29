// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { getDefaultStore } from "jotai";
import { afterEach, expect, it } from "vitest";

import {
	activeProjectPathAtom,
	busyAtom,
	importedTemplateOptionsAtom,
	packageNameAtom,
	selectedTemplateIdAtom,
	workflowStatusAtom,
} from "@/shared/hooks/lazify-store/atoms";
import { useLazifyStore } from "@/shared/hooks/use-lazify-store";

const store = getDefaultStore();
const lazify = (value: object) => Object.defineProperty(globalThis, "lazify", { configurable: true, value });

afterEach(() => {
	cleanup();
	store.set(busyAtom, false);
	localStorage.clear();
});

it("keeps the running status when project setup is opened again during a creation", async () => {
	lazify({
		checkEnvironment: async () => ({ nodeVersion: "v22", binaries: { npm: {}, yarn: {} }, issues: [] }),
	});
	store.set(busyAtom, true);
	store.set(workflowStatusAtom, "running");
	const { result } = renderHook(() => useLazifyStore());

	await act(() => result.current.checkEnvironmentReadiness());
	expect(store.get(workflowStatusAtom)).toBe("running");

	store.set(busyAtom, false);
	await act(() => result.current.checkEnvironmentReadiness());
	expect(store.get(workflowStatusAtom)).toBe("idle");
});

it("forgets picked packages when the stack changes, and keeps them when it doesn't", () => {
	store.set(selectedTemplateIdAtom, "next-default");
	store.set(packageNameAtom, "zustand");
	const { result } = renderHook(() => useLazifyStore());

	act(() => result.current.setSelectedTemplateId("next-default"));
	expect(store.get(packageNameAtom)).toBe("zustand");

	act(() => result.current.setSelectedTemplateId("python-uv"));
	expect(store.get(packageNameAtom)).toBe("");
});

it("no longer has a removed project as the active one", () => {
	store.set(activeProjectPathAtom, "/a");
	const { result } = renderHook(() => useLazifyStore());

	act(() => result.current.removeSyncedWorkspaceProject("/b"));
	expect(store.get(activeProjectPathAtom)).toBe("/a");

	act(() => result.current.removeSyncedWorkspaceProject("/a"));
	expect(store.get(activeProjectPathAtom)).toBe("");
});

it("counts a template as removed even when the list can't be read again", async () => {
	lazify({
		deleteImportedTemplate: async () => undefined,
		listImportedTemplates: async () => {
			throw new Error("unreadable");
		},
		listDamagedTemplates: async () => [],
	});
	store.set(importedTemplateOptionsAtom, [{ id: "a" }, { id: "b" }] as never);
	const { result } = renderHook(() => useLazifyStore());

	await act(() => result.current.removeImportedTemplate("a"));
	expect(store.get(importedTemplateOptionsAtom).map(({ id }) => id)).toEqual(["b"]);
});
