// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

import { CodeAtlasPage } from "@/features/code-atlas/pages/CodeAtlasPage";

// The 3D scene needs WebGL; everything around it (panels, back button, minimap, studio) is what this exercises.
vi.mock("@/features/code-atlas/components/world/AtlasWorld", () => ({ AtlasWorld: () => null }));
HTMLCanvasElement.prototype.getContext = (() => ({})) as never;
Object.defineProperty(globalThis, "matchMedia", {
	value: () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }),
});

function renderAtlas() {
	render(
		createElement(
			MemoryRouter,
			null,
			createElement(CodeAtlasPage, { projects: [], activeProjectPath: null, onOpenSource: () => undefined }),
		),
	);
}

describe("Code Atlas page", () => {
	it("enters a district, opens a file as a blueprint, and backs out again without crashing", async () => {
		renderAtlas();
		const district = (await screen.findAllByText("Services"))[0];
		fireEvent.click(district);
		fireEvent.doubleClick(district);

		const card = await screen.findByRole("button", { name: /QuoteService\.ts/ });
		fireEvent.click(card);
		expect(document.body.textContent).toContain("Selected:");

		fireEvent.keyDown(window, { key: "Escape" });
		expect(document.body.textContent).not.toContain("Selected:");
		expect(document.body.textContent).toContain("QuoteService.ts");
	});
});
