// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { PackageSearchPicker } from "@/features/init/components/PackageSearchPicker";
import "@/i18n/i18n";

const searchPypiPackages = vi.fn();

beforeEach(() => {
	vi.useFakeTimers();
	searchPypiPackages.mockReset();
	vi.stubGlobal("lazify", { searchPypiPackages });
});

afterEach(() => {
	cleanup();
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

const found = (name: string) => [{ name, version: "1.0.0", description: "", keywords: [], publisher: null }];
const type = (value: string) => fireEvent.change(screen.getByRole("textbox"), { target: { value } });
const settle = () => act(() => vi.advanceTimersByTimeAsync(300));

function showPicker() {
	render(<PackageSearchPicker value="" selectedTemplateId="" registry="pypi" busy={false} onChange={vi.fn()} />);
}

it("doesn't say a package is missing before it has searched", () => {
	showPicker();
	type("requests");

	expect(screen.queryByText(/No packages matched/)).toBeNull();
	expect(screen.getByText(/Searching/)).toBeTruthy();
});

it("doesn't offer the last search's packages for a new query", async () => {
	searchPypiPackages.mockResolvedValueOnce(found("requests"));
	showPicker();
	type("requests");
	await settle();
	expect(screen.getByText("requests")).toBeTruthy();

	type("flask");

	expect(screen.queryByText("requests")).toBeNull();
});

it("ignores an answer that arrives after a newer one", async () => {
	let answerFirst = (_: unknown) => {};
	searchPypiPackages.mockReturnValueOnce(new Promise((resolve) => (answerFirst = resolve)));
	searchPypiPackages.mockResolvedValueOnce(found("flask"));
	showPicker();
	type("requests");
	await settle();
	type("flask");
	await settle();
	await act(async () => answerFirst(found("requests")));

	expect(screen.getByText("flask")).toBeTruthy();
	expect(screen.queryByText("requests")).toBeNull();
});
