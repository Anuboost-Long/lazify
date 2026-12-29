// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { HomeDesktop } from "@/features/home/desktop/HomeDesktop";
import { CursorBackdrop } from "@/features/home/desktop/personalize/backdrops/CursorBackdrop";
import { useDesktopPersonalization } from "@/features/home/desktop/personalize/use-desktop-personalization";
import { DesktopWidgets, type DesktopWidgetData } from "@/features/home/desktop/widgets/DesktopWidgets";
import { BaseModal } from "@/shared/ui/modal/BaseModal";

vi.mock("react-i18next", async (importOriginal) => ({
	...(await importOriginal<typeof import("react-i18next")>()),
	useTranslation: () => ({
		t: (key: string) => key,
		i18n: { resolvedLanguage: "en", language: "en" },
	}),
}));

const data: DesktopWidgetData = {
	openTasks: 2,
	doneTasks: 1,
	runningAgents: 0,
	waitingAgents: 0,
	activeProjectPath: null,
};

const desktop = () =>
	createElement(HomeDesktop, {
		shortcuts: [{ id: "tasks", label: "Open tasks", icon: "journal-page", windowId: "tasks" }],
		windowTitle: () => ({ title: "Tasks", icon: "journal-page" as const }),
		widgetData: data,
		onOpenAgents: vi.fn(),
		onOpenProject: vi.fn(),
		renderWindow: () => null,
	});

const widgets = (ids: string[], more: Partial<DesktopWidgetData> = {}) =>
	createElement(DesktopWidgets, {
		widgets: ids as never,
		data: { ...data, ...more },
		onOpenAgents: vi.fn(),
		onOpenProject: vi.fn(),
	});

beforeEach(() => {
	localStorage.clear();
	Element.prototype.scrollTo = vi.fn();
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe() {}
			disconnect() {}
		},
	);
});

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

describe("a window's own buttons", () => {
	const open = async () => {
		render(desktop());
		await userEvent.click(screen.getByRole("button", { name: "Open tasks" }));
		return screen.getByRole("region", { name: "Tasks" });
	};

	it("restores a window maximized and restored with two quick clicks", async () => {
		await open();
		await userEvent.dblClick(screen.getByRole("button", { name: "home.maximize_window" }));

		expect(screen.queryByRole("button", { name: "home.restore_size" })).toBeNull();
	});

	it("does not drag the window from a button", async () => {
		const region = await open();
		const left = region.style.left;

		fireEvent.pointerDown(screen.getByRole("button", { name: "home.close_window" }), { button: 0, clientX: 0 });
		fireEvent.pointerMove(document.body, { clientX: 60 });
		fireEvent.pointerUp(document.body);

		expect(region.style.left).toBe(left);
	});

	it("still drags from the title bar", async () => {
		const region = await open();
		const left = Number.parseInt(region.style.left, 10);

		fireEvent.pointerDown(region.querySelector("header") as HTMLElement, { button: 0, clientX: 0 });
		fireEvent.pointerMove(document.body, { clientX: 60 });
		fireEvent.pointerUp(document.body);

		expect(Number.parseInt(region.style.left, 10)).toBe(left + 60);
	});
});

describe("Escape in focus mode", () => {
	it("closes the dialog on top and leaves focus mode on", async () => {
		let setFocus: (focus: boolean) => void = () => {};
		const Harness = ({ dialog }: { dialog: boolean }) => {
			const { update } = useDesktopPersonalization();
			setFocus = (focus) => update({ focus });
			return createElement("div", null, desktop(), createElement(BaseModal, { open: dialog, children: "Palette" }));
		};

		const { rerender } = render(createElement(Harness, { dialog: false }));
		act(() => setFocus(true));
		rerender(createElement(Harness, { dialog: true }));

		await userEvent.keyboard("{Escape}");
		expect(screen.getByRole("button", { name: "home.focus_leave", hidden: true })).toBeTruthy();

		rerender(createElement(Harness, { dialog: false }));
		await userEvent.keyboard("{Escape}");
		expect(screen.queryByRole("button", { name: "home.focus_leave" })).toBeNull();
	});
});

describe("the focus timer's length picker", () => {
	it("does not come back by itself after a start from the keyboard and a reset", async () => {
		render(widgets(["timer"]));
		await userEvent.click(screen.getByRole("button", { name: "home.timer_set_length" }));

		screen.getByRole("button", { name: "home.timer_start" }).focus();
		await userEvent.keyboard("{Enter}");
		expect(screen.queryByRole("spinbutton", { name: "home.timer_hours" })).toBeNull();

		await userEvent.click(screen.getByRole("button", { name: "home.timer_reset" }));
		expect(screen.queryByRole("spinbutton", { name: "home.timer_hours" })).toBeNull();
	});
});

describe("the git widget", () => {
	it("keeps the newest answer when an older one arrives late", async () => {
		const answers: ((branch: string) => void)[] = [];
		vi.stubGlobal("lazify", {
			getProjectGitStatus: () =>
				new Promise((resolve) => answers.push((branch) => resolve({ isGitRepo: true, branch, entries: [] }))),
		});
		render(widgets(["git"], { activeProjectPath: "/p/app" }));
		globalThis.dispatchEvent(new Event("focus"));

		await act(async () => answers[1]("new"));
		await act(async () => answers[0]("old"));

		expect(screen.getByText("new")).toBeTruthy();
	});

	it("draws with every other widget on", async () => {
		vi.stubGlobal("lazify", { getProjectGitStatus: () => Promise.reject(new Error("gone")) });
		render(widgets(["date", "tasks", "agents", "git", "timer", "note"], { activeProjectPath: "/p/gone" }));

		expect(await screen.findByText("Git status unavailable")).toBeTruthy();
		expect(screen.getByRole("textbox", { name: "home.widget_note" })).toBeTruthy();
	});
});

describe("the cursor backdrop", () => {
	let frames: Map<number, () => void>;

	beforeEach(() => {
		frames = new Map();
		let id = 0;
		vi.stubGlobal("requestAnimationFrame", (run: () => void) => {
			frames.set(++id, run);
			return id;
		});
		vi.stubGlobal("cancelAnimationFrame", (frame: number) => frames.delete(frame));
	});

	const paint = () =>
		act(() => {
			const due = [...frames.values()];
			frames.clear();
			for (const run of due) run();
		});

	const setup = () => {
		const surface = document.createElement("div");
		const props = { surface: { current: surface }, still: false };
		const view = render(createElement(CursorBackdrop, props));
		const glow = () => view.container.querySelector<HTMLElement>(".will-change-transform")?.style.opacity;
		return {
			surface,
			glow,
			still: (still: boolean) => view.rerender(createElement(CursorBackdrop, { ...props, still })),
		};
	};

	it("follows the pointer again after motion is reduced and allowed", async () => {
		const { surface, glow, still } = setup();
		fireEvent.pointerMove(surface, { clientX: 5, clientY: 5 });
		still(true);
		still(false);

		fireEvent.pointerMove(surface, { clientX: 9, clientY: 9 });
		paint();
		await waitFor(() => expect(glow()).toBe("1"));
	});

	it("dims once the pointer has left, even with a move still to draw", () => {
		const { surface, glow } = setup();
		fireEvent.pointerMove(surface, { clientX: 5, clientY: 5 });
		fireEvent.pointerLeave(surface);
		surface.dispatchEvent(new Event("pointerleave"));
		paint();

		expect(glow()).toBe("0.35");
	});
});
