// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CoveragePanel } from "@/features/code-atlas/components/lens/CoveragePanel";
import { LensSwitch } from "@/features/code-atlas/components/lens/LensSwitch";
import { LensWorkspace } from "@/features/code-atlas/components/lens/LensWorkspace";
import { createLensModel, type LensId } from "@/features/code-atlas/lib/lens-model";

import { graphOf, project } from "./lens-fixture";

beforeEach(() => localStorage.setItem("lazify-code-atlas-view", "list"));
afterEach(cleanup);

function Host({
	lens,
	onOpenSource,
}: Readonly<{ lens: Exclude<LensId, "files">; onOpenSource: (path: string, line: number) => void }>) {
	const graph = graphOf();
	const [model] = useState(() => createLensModel(graph));
	const [selected, setSelected] = useState<string | null>(null);
	return (
		<LensWorkspace
			graph={graph}
			warnings={[]}
			model={model}
			lens={lens}
			scope={null}
			onScope={() => undefined}
			selectedId={selected}
			onSelect={setSelected}
			switcher={null}
			onOpenSource={onOpenSource}
			onConfirmLink={() => undefined}
			onRemoveLink={() => undefined}
		/>
	);
}

describe("lens switch", () => {
	it("keeps a lens with nothing to show, greyed and not selectable", () => {
		const onSelect = vi.fn();
		render(
			<LensSwitch
				active="screens"
				onSelect={onSelect}
				lenses={[
					{ id: "screens", count: 2 },
					{ id: "apis", count: 0, gap: "noApis" },
					{ id: "journeys", count: 1 },
					{ id: "files", count: 0 },
				]}
			/>,
		);
		const apis = screen.getByRole("button", { name: /APIs & entry points/ });
		expect(apis.getAttribute("aria-disabled")).toBe("true");
		fireEvent.click(apis);
		expect(onSelect).not.toHaveBeenCalled();
		fireEvent.click(screen.getByRole("button", { name: /Journeys/ }));
		expect(onSelect).toHaveBeenCalledWith("journeys");
	});
});

describe("Screens lens", () => {
	it("shows a screen's components, actions and calls, and opens a source line", () => {
		const onOpenSource = vi.fn();
		render(<Host lens="screens" onOpenSource={onOpenSource} />);
		expect(document.body.textContent).toContain("Pick a screen");

		fireEvent.click(screen.getByRole("button", { name: /^\/2 API calls/ }));
		const detail = screen.getByRole("heading", { name: "/" }).closest("div") as HTMLElement;
		expect(within(detail).getByText("Form")).toBeTruthy();
		expect(within(detail).getByText("submit")).toBeTruthy();
		expect(within(detail).getByText("Quote/Save")).toBeTruthy();

		fireEvent.click(within(detail).getByRole("button", { name: "Form.tsx:4" }));
		expect(onOpenSource).toHaveBeenCalledWith("admin/components/Form.tsx", 4);
	});

	it("filters the catalog by what is typed", () => {
		render(<Host lens="screens" onOpenSource={() => undefined} />);
		fireEvent.change(screen.getByRole("searchbox"), { target: { value: "orders" } });
		expect(screen.queryByRole("button", { name: /^\/2 API calls/ })).toBeNull();
		expect(screen.getByRole("button", { name: /\/orders\/\[id\]/ })).toBeTruthy();
	});
});

describe("Journeys lens", () => {
	it("ends the trace where no route fits and says why", () => {
		render(<Host lens="journeys" onOpenSource={() => undefined} />);
		fireEvent.click(screen.getByRole("button", { name: /^\// }));
		expect(document.body.textContent).toContain("Unresolved endpoint");
		expect(document.body.textContent).toContain("No route in this workspace has this method and path.");
		expect(screen.getAllByText("saveQuote").length).toBeGreaterThan(0);
	});
});

describe("APIs lens", () => {
	it("lists endpoints apart from outgoing calls, and says when nothing calls an endpoint", () => {
		render(<Host lens="apis" onOpenSource={() => undefined} />);
		expect(document.body.textContent).toContain("Endpoints");
		expect(document.body.textContent).toContain("Host from NEXT_PUBLIC_BASE_URL");

		fireEvent.click(screen.getByRole("button", { name: /GET \/api\/ping/ }));
		expect(document.body.textContent).toContain("No client call in this workspace matches this route.");

		fireEvent.click(screen.getByRole("button", { name: /POST Quote\/Save/ }));
		expect(document.body.textContent).toContain("Reached from screens");
	});
});

describe("coverage panel", () => {
	const unclassified = {
		...project("backend"),
		kind: "unclassified" as const,
		analysis: "none" as const,
		missingEvidence: "No web framework is declared.",
	};

	it("opens itself where nothing was analyzed and says what is missing", () => {
		const { container } = render(<CoveragePanel projects={[unclassified]} warnings={[]} expanded />);
		expect(container.querySelector("details")?.hasAttribute("open")).toBe(true);
		expect(container.textContent).toContain("Unclassified. No web framework is declared.");
		expect(container.textContent).toContain("Not analyzed");
	});

	it("stays folded by default and says nothing when no project was found", () => {
		const folded = render(<CoveragePanel projects={[project("frontend")]} warnings={[]} />);
		expect(folded.container.querySelector("details")?.hasAttribute("open")).toBe(false);
		folded.unmount();
		expect(render(<CoveragePanel projects={[]} warnings={[]} />).container.innerHTML).toBe("");
	});
});
