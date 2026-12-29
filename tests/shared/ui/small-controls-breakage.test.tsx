// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ImagePreview } from "@/shared/ui/code/preview/ImagePreview";
import { HighlightedText } from "@/shared/ui/command-palette/CommandPalette";
import { CopyButton } from "@/shared/ui/CopyButton";
import { dismissFailure, reportFailure } from "@/shared/ui/toast/failure-toast";
import { FailureToastHost } from "@/shared/ui/toast/FailureToastHost";
import { Toast } from "@/shared/ui/toast/Toast";

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
	cleanup();
	dismissFailure();
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe("toasts", () => {
	it("does not let a fading notice take the next one with it", () => {
		render(<FailureToastHost />);
		act(() => reportFailure("first", "message"));
		act(() => void vi.advanceTimersByTime(4600));
		act(() => reportFailure("second", "message"));
		act(() => void vi.advanceTimersByTime(1000));

		expect(screen.queryByText("second")).toBeTruthy();
	});

	it("closes through the handler it has now, once", () => {
		const stale = vi.fn();
		const current = vi.fn();
		const { rerender } = render(<Toast title="t" message="m" onClose={stale} />);
		rerender(<Toast title="t" message="m" onClose={current} />);
		act(() => void vi.advanceTimersByTime(4400));
		fireEvent.click(screen.getByRole("button"));
		act(() => void vi.advanceTimersByTime(1000));

		expect(stale).not.toHaveBeenCalled();
		expect(current).toHaveBeenCalledTimes(1);
	});
});

describe("copy button", () => {
	const copyWith = (writeText: () => Promise<void>) => {
		vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
		render(<CopyButton value="text" label="Copy" copiedLabel="Copied" />);
		return act(async () => void fireEvent.click(screen.getByRole("button")));
	};

	it("says copied once the text is on the clipboard", async () => {
		await copyWith(async () => undefined);
		expect(screen.getByRole("button").textContent).toBe("Copied");
	});

	it("does not say copied when the clipboard refused", async () => {
		await copyWith(() => Promise.reject(new Error("denied")));
		expect(screen.getByRole("button").textContent).toBe("Copy");
	});
});

it("shows the next picture after one that could not be drawn", () => {
	const { rerender } = render(<ImagePreview url="blob:broken" fileName="a.png" />);
	fireEvent.error(screen.getByRole("img"));
	expect(screen.queryByRole("img")).toBeNull();

	rerender(<ImagePreview url="blob:good" fileName="b.png" />);
	expect(screen.getByRole("img").getAttribute("src")).toBe("blob:good");
});

it("marks the matched letters after an emoji in the name", () => {
	const { container } = render(<HighlightedText text="🚀ab.ts" positions={[2, 3]} />);
	expect([...container.querySelectorAll(".font-semibold")].map((node) => node.textContent)).toEqual(["a", "b"]);
});
