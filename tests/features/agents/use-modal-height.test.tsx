// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { useModalHeight } from "@/features/agents/components/monitor/use-modal-height";

function Probe({ mounted }: Readonly<{ mounted: boolean }>) {
	const { bodyRef, headerRef, height } = useModalHeight(true, []);

	return (
		<div data-testid="modal" data-height={height ?? "auto"}>
			{mounted ? (
				<>
					<header ref={headerRef} />
					<div ref={bodyRef} style={{ padding: 0 }}>
						<div />
					</div>
				</>
			) : null}
		</div>
	);
}

const heightOf = (container: HTMLElement) =>
	container.querySelector("[data-testid=modal]")?.getAttribute("data-height");

beforeEach(() => {
	vi.useFakeTimers();
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe() {}
			unobserve() {}
			disconnect() {}
		},
	);
	Object.defineProperty(HTMLElement.prototype, "offsetHeight", { configurable: true, value: 80 });
});
afterEach(() => {
	cleanup();
	vi.useRealTimers();
	vi.unstubAllGlobals();
	Reflect.deleteProperty(HTMLElement.prototype, "offsetHeight");
});

it("keeps the natural height until the header and body exist, instead of collapsing to 0", () => {
	const { container, rerender } = render(<Probe mounted={false} />);

	act(() => void vi.advanceTimersByTime(50));
	expect(heightOf(container)).toBe("auto");

	rerender(<Probe mounted />);
	act(() => void vi.advanceTimersByTime(50));
	expect(Number(heightOf(container))).toBeGreaterThanOrEqual(80);
});
