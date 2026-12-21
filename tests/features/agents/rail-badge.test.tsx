// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { RailButton } from "@/features/agents/components/AgentToolRail";

vi.mock("@chain/sdk", () => ({ desktop: {} }));

afterEach(cleanup);

const badgeOf = (count: number) => {
	render(<RailButton icon="bell" label="Activity" selected={false} badge={count} onClick={() => {}} />);
	return screen.getByRole("button", { name: "Activity" }).querySelector("span");
};

it("shows one and two digit counts in full, inside the button's own corner", () => {
	for (const count of [3, 12, 99]) {
		const badge = badgeOf(count);
		expect(badge?.textContent).toBe(String(count));
		expect(badge?.className).toContain("min-w-3.5");
		expect(badge?.className).toContain("-right-0.5");
		cleanup();
	}
});

it("caps larger counts at 99+ and shows nothing for zero", () => {
	expect(badgeOf(150)?.textContent).toBe("99+");
	cleanup();
	expect(badgeOf(0)).toBeNull();
});
