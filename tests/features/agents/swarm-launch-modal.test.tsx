// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import "@/i18n/i18n";
import { SwarmLaunchModal } from "@/features/agents/components/monitor/SwarmLaunchModal";
import type { SyncedWorkspaceProject } from "@/shared/types/lazify";

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

async function setup() {
	vi.stubGlobal("lazify", {
		importProjectIndexFromDirectory: async () => ({
			tree: ["app", "spec", "docs", "lib"].map((name) => ({ type: "folder", name })),
		}),
	});
	const props = {
		projects: [{ projectName: "Demo", projectPath: "/demo" }] as SyncedWorkspaceProject[],
		agents: [],
		onClose: vi.fn(),
		onLaunch: vi.fn(),
	};
	const user = userEvent.setup();
	const view = render(<SwarmLaunchModal open {...props} />);
	const trigger = await screen.findByRole("button", { name: "spec" });
	await user.type(screen.getByPlaceholderText("Operation name"), "Draft");
	await user.click(trigger);
	expect(screen.getByRole("button", { name: "lib" })).toBeTruthy();
	return {
		user,
		trigger,
		props,
		setOpen: (open: boolean) => view.rerender(<SwarmLaunchModal open={open} {...props} />),
	};
}

it("gives the first Escape to the folder picker and the next to the form", async () => {
	const { user, trigger, props } = await setup();
	expect(document.activeElement).toBe(screen.getByRole("button", { name: "Cancel" }));
	await user.keyboard("{Escape}");
	expect(document.activeElement).toBe(trigger);
	expect(props.onClose).not.toHaveBeenCalled();
	expect(screen.queryByRole("button", { name: "lib" })).toBeNull();
	expect(screen.getByDisplayValue("Draft")).toBeTruthy();
	expect(screen.getByRole("button", { name: "spec" })).toBe(trigger);
	await user.keyboard("{Escape}");
	expect(props.onClose).toHaveBeenCalledTimes(1);
	expect(props.onLaunch).not.toHaveBeenCalled();
});

it("cancels without editing a scope, then applies a selection only to the chosen worker", async () => {
	const { user, trigger, props } = await setup();
	await user.click(screen.getByRole("button", { name: "Cancel" }));
	expect(screen.queryByRole("button", { name: "lib" })).toBeNull();
	expect(trigger.textContent).toBe("spec");
	expect(document.activeElement).toBe(trigger);
	await user.click(trigger);
	await user.click(screen.getByRole("button", { name: "lib" }));
	expect(trigger.textContent).toBe("lib");
	expect(document.activeElement).toBe(trigger);
	expect(screen.queryByRole("button", { name: "spec" })).toBeNull();
	expect(screen.getByRole("button", { name: "app" })).toBeTruthy();
	expect(screen.getByRole("button", { name: "docs" })).toBeTruthy();
	expect(screen.getByDisplayValue("Draft")).toBeTruthy();
	expect(props.onClose).not.toHaveBeenCalled();
	expect(props.onLaunch).not.toHaveBeenCalled();
});

it("cannot orphan the picker when the parent closes externally or reopens", async () => {
	const { setOpen } = await setup();
	setOpen(false);
	expect(screen.queryByRole("button", { name: "lib" })).toBeNull();
	setOpen(true);
	expect(screen.queryByRole("button", { name: "lib" })).toBeNull();
	expect(screen.getByRole("button", { name: "spec" })).toBeTruthy();
});

it("routes backdrop cancellation to the picker alone", async () => {
	const { user, trigger, props } = await setup();
	await user.click(screen.getByRole("button", { name: "Close modal" }));
	expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();
	expect(document.activeElement).toBe(trigger);
	expect(trigger.textContent).toBe("spec");
	expect(props.onClose).not.toHaveBeenCalled();
	expect(props.onLaunch).not.toHaveBeenCalled();
});
