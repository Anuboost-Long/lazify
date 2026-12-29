// @vitest-environment jsdom
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { usePromptDraft } from "@/features/prompts/hooks/use-prompt-draft";

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

it("says when the project's context couldn't be read, until it can", async () => {
	const listContextEntries = vi.fn(async (projectPath: string) => {
		if (projectPath === "/broken") throw new Error("busy");
		return [];
	});
	vi.stubGlobal("lazify", { listContextEntries });
	const { result, rerender } = renderHook(({ path }) => usePromptDraft(path, "p", []), {
		initialProps: { path: "/broken" },
	});

	await waitFor(() => expect(result.current.contextUnread).toBe(true));
	rerender({ path: "/fine" });
	await waitFor(() => expect(result.current.contextUnread).toBe(false));
});
