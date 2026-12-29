// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GitStatusPane } from "@/features/workspace/components/GitStatusPane";
import type { ProjectGitStatusResult } from "@/shared/types/lazify";

vi.mock("react-i18next", async (importOriginal) => ({
	...(await importOriginal<typeof import("react-i18next")>()),
	useTranslation: () => ({ t: (key: string) => key, i18n: { resolvedLanguage: "en", language: "en" } }),
}));

vi.mock("@/shared/hooks/use-interface-settings", () => ({
	useInterfaceSettings: () => ({ showTooltips: false }),
}));

const ok = { success: true, message: "" };

const bridge = {
	stageFiles: vi.fn(),
	unstageFiles: vi.fn(),
	discardChanges: vi.fn(),
	commitChanges: vi.fn(),
	pushBranch: vi.fn(),
	pullBranch: vi.fn(),
	checkoutBranch: vi.fn(),
};

function status(projectPath: string, overrides: Partial<ProjectGitStatusResult> = {}): ProjectGitStatusResult {
	return {
		projectPath,
		repoRoot: projectPath,
		remoteUrl: null,
		branch: "main",
		branches: ["main", "next"],
		isGitRepo: true,
		hasUncommittedChanges: true,
		entries: [
			{
				path: "app/page.ts",
				absolutePath: `${projectPath}/app/page.ts`,
				stagedStatus: " ",
				unstagedStatus: "M",
				statusLabel: "Modified",
			},
			{
				path: "ready.ts",
				absolutePath: `${projectPath}/ready.ts`,
				stagedStatus: "M",
				unstagedStatus: " ",
				statusLabel: "Modified",
			},
		],
		...overrides,
	};
}

const onChanged = vi.fn();

const pane = (projectPath: string, gitStatus: ProjectGitStatusResult | null = status(projectPath)) => (
	<GitStatusPane
		busy={false}
		gitStatus={gitStatus}
		loading={false}
		selectedPath={null}
		onSelect={() => {}}
		projectPath={projectPath}
		onBranchSwitched={onChanged}
	/>
);

const messageBox = () => screen.getByRole<HTMLTextAreaElement>("textbox");
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
	for (const call of Object.values(bridge)) call.mockReset().mockResolvedValue(ok);
	onChanged.mockReset();
	Object.defineProperty(globalThis, "lazify", { configurable: true, value: bridge });
});

afterEach(() => {
	cleanup();
	Reflect.deleteProperty(globalThis, "lazify");
});

describe("GitStatusPane file actions", () => {
	it("runs in the repository root, which git's paths are relative to", async () => {
		render(pane("/repo/app", status("/repo/app", { repoRoot: "/repo" })));

		press("git_status.stage");
		press("git_status.unstage");
		press("git_status.discard");
		fireEvent.click(screen.getAllByRole("button", { name: "git_status.discard" }).at(-1)!);

		await waitFor(() => expect(bridge.discardChanges).toHaveBeenCalledWith("/repo", ["app/page.ts"]));
		expect(bridge.stageFiles).toHaveBeenCalledWith("/repo", ["app/page.ts"]);
		expect(bridge.unstageFiles).toHaveBeenCalledWith("/repo", ["ready.ts"]);
	});

	it("shows git's refusal, and a call that never got to git", async () => {
		render(pane("/work/refused"));

		bridge.stageFiles.mockResolvedValueOnce({ success: false, message: "index.lock exists" });
		press("git_status.stage");
		expect(await screen.findByText("index.lock exists")).toBeTruthy();

		bridge.stageFiles.mockRejectedValueOnce(new Error("git is missing"));
		press("git_status.stage");
		expect(await screen.findByText("git is missing")).toBeTruthy();
		expect(screen.queryByText("index.lock exists")).toBeNull();
	});

	it("drops a pending discard when the project changes under it", () => {
		const { rerender } = render(pane("/work/a"));
		press("git_status.discard");
		expect(screen.getByRole("heading", { name: "git_status.discard_title" })).toBeTruthy();

		rerender(pane("/work/b"));

		expect(screen.queryByRole("heading", { name: "git_status.discard_title" })).toBeNull();
	});

	it("offers no action on another project's status", () => {
		render(pane("/work/b", status("/work/a")));

		expect(screen.queryByRole("button", { name: "git_status.stage" })).toBeNull();
		expect(screen.queryByRole("textbox")).toBeNull();
	});
});

describe("GitStatusPane commit message", () => {
	it("belongs to its project, and is still there on the way back", () => {
		const { rerender, unmount } = render(pane("/work/draft-a"));
		fireEvent.change(messageBox(), { target: { value: "fix: ភាសាខ្មែរ" } });

		rerender(pane("/work/draft-b"));
		expect(messageBox().value).toBe("");

		unmount();
		render(pane("/work/draft-a"));
		expect(messageBox().value).toBe("fix: ភាសាខ្មែរ");
	});

	it("keeps what was typed while the commit ran", async () => {
		let finish: (value: typeof ok) => void = () => {};
		bridge.commitChanges.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
		render(pane("/work/typing"));
		fireEvent.change(messageBox(), { target: { value: "first" } });
		press(/^git_status\.commit \(1\)/);

		fireEvent.change(messageBox(), { target: { value: "second" } });
		finish(ok);

		await waitFor(() => expect(onChanged).toHaveBeenCalled());
		expect(messageBox().value).toBe("second");
	});

	it("is cleared by its own commit, even when the pane has closed by then", async () => {
		let finish: (value: typeof ok) => void = () => {};
		bridge.commitChanges.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
		const { unmount } = render(pane("/work/closed"));
		fireEvent.change(messageBox(), { target: { value: "done" } });
		press(/^git_status\.commit \(1\)/);
		unmount();
		finish(ok);
		await waitFor(() => expect(onChanged).toHaveBeenCalled());

		render(pane("/work/closed"));
		expect(messageBox().value).toBe("");
	});

	it.each([
		["commit", () => press(/^git_status\.commit \(1\)/), bridge.commitChanges],
		["push", () => (press("git_status.commit_options"), press("git_status.push")), bridge.pushBranch],
		["pull", () => (press("git_status.commit_options"), press("git_status.pull")), bridge.pullBranch],
	])("keeps the message and says why when %s throws", async (action, run, call) => {
		call.mockRejectedValueOnce(new Error(`${action} broke`));
		render(pane(`/work/throws-${action}`));
		fireEvent.change(messageBox(), { target: { value: "kept" } });
		run();

		expect(await screen.findByText(`${action} broke`)).toBeTruthy();
		expect(messageBox().value).toBe("kept");
	});
});

describe("GitStatusPane branch switching", () => {
	it("says why when the switch throws", async () => {
		bridge.checkoutBranch.mockRejectedValueOnce(new Error("git is missing"));
		render(pane("/work/branch"));
		press("main");
		press("next");

		expect(await screen.findByText("git is missing")).toBeTruthy();
		expect(onChanged).not.toHaveBeenCalled();
	});
});
