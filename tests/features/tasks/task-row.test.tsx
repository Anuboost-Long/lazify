// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { TaskRow } from "@/features/tasks/components/TaskRow";
import { translation } from "@/i18n/translation";

import { label, makeTask } from "./fixtures";

const zone = process.env.TZ;
beforeEach(() => {
	process.env.TZ = "America/Los_Angeles";
	vi.useFakeTimers({ now: new Date("2026-06-10T18:00:00Z"), toFake: ["Date"] });
});
afterEach(() => {
	cleanup();
	vi.useRealTimers();
	process.env.TZ = zone;
	if (zone === undefined) delete process.env.TZ;
});

const late = (deadline: string) => {
	render(<TaskRow task={makeTask("1", { deadline })} onCycleStatus={() => {}} />);
	return screen.queryByText(new RegExp(label(translation.Home.Overdue))) !== null;
};

it("isn't overdue on the day it is due, west of Greenwich too", () => {
	expect(new Date().getTimezoneOffset()).toBe(420);
	expect(late("2026-06-10")).toBe(false);
});

it("is overdue the day after", () => expect(late("2026-06-09")).toBe(true));
it("isn't overdue on a damaged date", () => expect(late("soon")).toBe(false));
