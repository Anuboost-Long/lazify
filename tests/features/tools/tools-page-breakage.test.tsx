// @vitest-environment jsdom

import { act, cleanup, render, renderHook, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { TOOLS, availableTools } from "@/features/tools/catalog";
import { useToolStatus } from "@/features/tools/hooks/use-tool-status";
import { ToolsPage } from "@/features/tools/pages/ToolsPage";

vi.mock("react-i18next", async (importOriginal) => {
	const t = (key: string, options?: Record<string, unknown>) => (options ? `${key} ${JSON.stringify(options)}` : key);
	return {
		...(await importOriginal<typeof import("react-i18next")>()),
		useTranslation: () => ({ t, i18n: { resolvedLanguage: "en", language: "en" } }),
	};
});

const bridge = {
	platform: "darwin",
	listPromptPresets: vi.fn(),
	readApiCollections: vi.fn(),
	checkEnvironment: vi.fn(),
	listListeningProcesses: vi.fn(),
};

const settle = () => act(() => new Promise((done) => setTimeout(done, 0)));

beforeEach(() => {
	localStorage.clear();
	bridge.listPromptPresets.mockResolvedValue([]);
	bridge.readApiCollections.mockResolvedValue([{}, {}]);
	bridge.checkEnvironment.mockResolvedValue({ nodeVersion: "v22.1.0" });
	bridge.listListeningProcesses.mockResolvedValue([]);
	Object.defineProperty(globalThis, "lazify", { value: bridge, configurable: true, writable: true });
});

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
});

describe("a tool's status line", () => {
	const project = (name: string) => ({ path: `/${name}`, name });

	it("doesn't keep the last project's collections when the next one's can't be read", async () => {
		const { result, rerender } = renderHook(({ name }) => useToolStatus(project(name)), {
			initialProps: { name: "a" },
		});
		await settle();
		expect(result.current["api-studio"]).toContain('"project":"a"');

		bridge.readApiCollections.mockRejectedValue(new Error("corrupt"));
		rerender({ name: "b" });
		await settle();

		expect(result.current["api-studio"]).toBeUndefined();
	});

	it("drops the collections once no project is active", async () => {
		const { result, rerender } = renderHook(({ name }) => useToolStatus(name ? project(name) : null), {
			initialProps: { name: "a" },
		});
		await settle();
		rerender({ name: "" });
		await settle();

		expect(result.current["api-studio"]).toBeUndefined();
	});

	it("leaves out a last build whose saved date is damaged", async () => {
		localStorage.setItem("lazify-dmg-last-build", JSON.stringify({ appName: "Demo", builtAt: "soon" }));
		const { result } = renderHook(() => useToolStatus(null));
		await settle();

		expect(result.current["dmg-compiler"]).toBeUndefined();
	});

	it("is left out for everything that fails, and the tiles stay", async () => {
		for (const call of [bridge.listPromptPresets, bridge.checkEnvironment, bridge.listListeningProcesses]) {
			call.mockRejectedValue({ code: "Denied", message: "no" });
		}
		render(<ToolsPage />, { wrapper: MemoryRouter });
		await settle();

		expect(screen.getAllByRole("article")).toHaveLength(TOOLS.length);
	});
});

describe("pins", () => {
	it("still pin for this session when they can't be saved", async () => {
		vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
			throw new DOMException("full", "QuotaExceededError");
		});
		render(<ToolsPage />, { wrapper: MemoryRouter });
		await userEvent.click(screen.getAllByRole("button", { name: /tools.pin_to_drawer/ })[0]);

		expect(screen.getAllByRole("button", { name: /tools.unpin_from_drawer/ })).toHaveLength(1);
	});

	it.each(["{broken", "null", '{"a":1}', '[1,null,"gone","gone"]'])("open with saved state %s", async (saved) => {
		localStorage.setItem("lazify-pinned-tools", saved);
		vi.resetModules();
		const { usePinnedTools } = await import("@/features/tools/hooks/use-pinned-tools");
		const { result } = renderHook(() => usePinnedTools());

		expect(result.current.pinnedToolIds).toEqual(saved.includes("gone") ? ["gone"] : []);
	});
});

describe("links", () => {
	it.each(TOOLS.map((tool) => [tool.id, tool] as const))("open %s", async (_id, tool) => {
		const Where = () => <output>{useLocation().pathname}</output>;
		render(
			<MemoryRouter>
				<ToolsPage />
				<Where />
			</MemoryRouter>,
		);
		await userEvent.click(screen.getByText(tool.label));

		expect(screen.getByRole("status").textContent).toBe(tool.path);
	});

	it("offer the disk image builder on macOS alone", () => {
		expect(availableTools("win32").map((tool) => tool.id)).not.toContain("dmg-compiler");
		expect(availableTools("darwin").map((tool) => tool.id)).toContain("dmg-compiler");
	});
});
