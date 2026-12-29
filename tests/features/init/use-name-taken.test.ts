// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { useNameTaken } from "@/features/init/hooks/use-name-taken";

const projectFolderExists = vi.fn<(directory: string, name: string) => Promise<boolean>>();

const show = (directory: string, name: string) =>
	renderHook((props) => useNameTaken(props.directory, props.name), { initialProps: { directory, name } });

beforeEach(() => {
	projectFolderExists.mockReset().mockImplementation(async (_directory, name) => name === "shop");
	vi.stubGlobal("lazify", { projectFolderExists });
});
afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

it("is taken until the name changes", async () => {
	const { result, rerender } = show("/work", "shop");
	await waitFor(() => expect(result.current).toBe(true));

	rerender({ directory: "/work", name: "shop-2" });
	expect(result.current).toBe(false);
	await act(async () => undefined);
	expect(result.current).toBe(false);
});

it("ignores a late answer about the previous name", async () => {
	let answer = (_exists: boolean) => undefined as void;
	projectFolderExists.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
	const { result, rerender } = show("/work", "shop");

	rerender({ directory: "/work", name: "shop-2" });
	await act(async () => answer(true));

	expect(result.current).toBe(false);
});

it("looks again when the window gets focus back", async () => {
	const { result } = show("/work", "shop");
	await waitFor(() => expect(result.current).toBe(true));

	projectFolderExists.mockResolvedValue(false);
	act(() => void window.dispatchEvent(new Event("focus")));
	await waitFor(() => expect(result.current).toBe(false));
});

it("doesn't look up an unusable name or block when the check fails", async () => {
	show("/work", "../other");
	show("", "shop");
	expect(projectFolderExists).not.toHaveBeenCalled();

	projectFolderExists.mockRejectedValue(new Error("no access"));
	const { result } = show("/work", "shop");
	await act(async () => undefined);
	expect(result.current).toBe(false);
});
