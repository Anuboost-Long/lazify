// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import { BodyText, SmallText } from "@/shared/typography";

afterEach(cleanup);

it.each(["error", "warning", "success", "accent", "inherit"] as const)(
	"lets the %s tone replace the variant's own colour",
	(tone) => {
		render(<SmallText tone={tone}>message</SmallText>);

		const { classList } = screen.getByText("message");
		expect(classList.contains(`text-${tone}`)).toBe(true);
		expect(classList.contains("text-muted")).toBe(false);
		expect(classList.contains("text-xs")).toBe(true);
	},
);

it("keeps the variant's colour without a tone", () => {
	render(<BodyText>message</BodyText>);

	expect(screen.getByText("message").classList.contains("text-text")).toBe(true);
});
