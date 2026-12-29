// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BuildProgress } from "@/features/dmg/components/BuildProgress";
import { DmgCompilerPage } from "@/features/dmg/pages/DmgCompilerPage";
import { translation } from "@/i18n/translation";

const { dropListeners } = vi.hoisted(() => ({ dropListeners: new Set<(path: string) => void>() }));

vi.mock("@/platform/dmg", () => ({
	onAppDropped: (listener: (path: string) => void) => {
		dropListeners.add(listener);

		return () => dropListeners.delete(listener);
	},
}));
vi.mock("@/shared/hooks/use-interface-settings", () => ({
	useInterfaceSettings: () => ({ showTooltips: false }),
}));
vi.mock("react-i18next", async (original) => ({
	...(await original<typeof import("react-i18next")>()),
	useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en" } }),
}));
vi.mock("@/app/components/PageChrome", () => ({ PageCrumb: () => null }));
vi.mock("@/features/tools/catalog", () => ({ dmgCompilerTool: {} }));
vi.mock("@/features/tools/lib/tool-colors", () => ({ toolColorVars: () => ({}) }));
vi.mock("@/features/tools/components/ToolCrumb", () => ({ ToolCrumb: () => null }));

const tr = translation.DmgCompiler;
const chainError = (message: string) => ({ code: "NOT_GRANTED", message });
const progressListeners = new Set<(progress: { step: string; detail: string }) => void>();
const api = {
	platform: "darwin",
	onDmgProgress: (listener: (progress: { step: string; detail: string }) => void) => {
		progressListeners.add(listener);

		return () => progressListeners.delete(listener);
	},
	selectAppBundle: vi.fn(),
	selectDmgDestination: vi.fn(),
	selectDmgImage: vi.fn(),
	inspectAppBundle: vi.fn(),
	defaultDmgPath: vi.fn(),
	dmgExists: vi.fn(),
	dmgImagePreview: vi.fn(),
	compileDmg: vi.fn(),
	revealInFileManager: vi.fn(),
};

const bundle = (name: string) => ({
	appPath: `/Apps/${name}.app`,
	name,
	version: "1.0",
	identifier: null,
	sizeBytes: 2048,
	suggestedFileName: `${name}-1.0.dmg`,
	iconDataUrl: null,
});
const built = (name: string) => ({
	success: true,
	outputPath: `/Apps/${name}-1.0.dmg`,
	sizeBytes: 2048,
	message: null,
	warning: null,
});

function deferred<T>() {
	let resolve!: (value: T) => void;
	let reject!: (reason: unknown) => void;
	const promise = new Promise<T>((done, fail) => {
		resolve = done;
		reject = fail;
	});

	return { promise, resolve, reject };
}

const settle = (work: () => void = () => undefined) =>
	act(async () => {
		work();
		await new Promise((done) => setTimeout(done, 0));
	});
const button = (label: string) => screen.getByText(label).closest("button") as HTMLButtonElement;
const click = (label: string) => settle(() => fireEvent.click(button(label)));
const drop = (name: string) => settle(() => dropListeners.forEach((listener) => listener(`/Apps/${name}.app`)));
const nameField = () => screen.getByLabelText(tr.VolumeName) as HTMLInputElement;

async function openWith(name: string) {
	const page = render(<DmgCompilerPage />);
	await drop(name);

	return page;
}

beforeEach(() => {
	vi.resetAllMocks();
	localStorage.clear();
	vi.stubGlobal("lazify", api);
	api.inspectAppBundle.mockImplementation(async (path: string) => bundle(path.slice(6, -4)));
	api.defaultDmgPath.mockImplementation(async (_path: string, file: string) => `/Apps/${file}`);
	api.dmgExists.mockResolvedValue(false);
	api.dmgImagePreview.mockResolvedValue("data:image/png;base64,AA==");
	api.compileDmg.mockImplementation(async (path: string) => built(path.slice(6, -4)));
	api.revealInFileManager.mockResolvedValue(undefined);
});

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

describe("a build that goes wrong", () => {
	it("shows why when the build is refused by Chain instead of answering", async () => {
		api.compileDmg.mockRejectedValue(chainError("/Apps is outside every folder you chose"));
		await openWith("One");
		await click(tr.Build);

		expect(screen.getByText(tr.FailedTitle)).toBeTruthy();
		expect(screen.getByText("/Apps is outside every folder you chose")).toBeTruthy();
		expect(button(tr.Build).disabled).toBe(false);
	});

	it("still reports a finished image when the last build can't be remembered", async () => {
		vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
			throw new Error("Storage is full");
		});
		await openWith("One");
		await click(tr.Build);

		expect(screen.getByText(tr.BuiltTitle)).toBeTruthy();
		expect(screen.queryByText("Storage is full")).toBeNull();
	});

	it("starts one build for two clicks in the same moment", async () => {
		const running = deferred<ReturnType<typeof built>>();
		api.compileDmg.mockReturnValue(running.promise);
		await openWith("One");
		const start = button(tr.Build);
		await settle(() => {
			start.click();
			start.click();
		});

		expect(api.compileDmg).toHaveBeenCalledTimes(1);
		await settle(() => running.resolve(built("One")));
	});

	it("says so when the image can't be shown in Finder", async () => {
		api.revealInFileManager.mockRejectedValue(chainError("The file does not exist"));
		await openWith("One");
		await click(tr.Build);
		await click(tr.RevealDmg);

		expect(screen.getByText("The file does not exist")).toBeTruthy();
	});
});

describe("leaving the page during a build", () => {
	it("comes back to the running build, blocks a second one, and shows its result", async () => {
		const running = deferred<ReturnType<typeof built>>();
		api.compileDmg.mockReturnValue(running.promise);
		const page = await openWith("One");
		fireEvent.change(nameField(), { target: { value: "My disk" } });
		await click(tr.Build);
		page.unmount();

		render(<DmgCompilerPage />);
		expect(nameField().value).toBe("My disk");
		expect(button(tr.Build).disabled).toBe(true);
		expect(dropListeners.size).toBe(0);

		await settle(() => running.resolve(built("One")));
		expect(screen.getByText(tr.BuiltTitle)).toBeTruthy();
		expect(button(tr.Build).disabled).toBe(false);
	});

	it("shows a failure that came while the page was closed, once", async () => {
		const running = deferred<ReturnType<typeof built>>();
		api.compileDmg.mockReturnValue(running.promise);
		const page = await openWith("One");
		await click(tr.Build);
		page.unmount();
		await settle(() => running.reject(chainError("No space left on device")));

		const second = render(<DmgCompilerPage />);
		expect(screen.getByText("No space left on device")).toBeTruthy();
		second.unmount();

		render(<DmgCompilerPage />);
		expect(screen.getByText(tr.ChooseApp)).toBeTruthy();
	});

	it("leaves no listeners behind", async () => {
		const page = await openWith("One");
		page.unmount();

		expect(dropListeners.size).toBe(0);
		expect(progressListeners.size).toBe(0);
	});
});

describe("a name that is already taken", () => {
	const fileName = () => screen.queryByLabelText("File name") as HTMLInputElement | null;
	const type = (value: string) => settle(() => fireEvent.change(fileName()!, { target: { value } }));
	const onDisk = (...files: string[]) => api.dmgExists.mockImplementation(async (path: string) => files.includes(path));

	it("asks for another name, and builds under it", async () => {
		onDisk("/Apps/One-1.0.dmg");
		await openWith("One");

		expect(fileName()?.value).toBe("One-1.0");
		expect(screen.getByText(/already in the destination folder/)).toBeTruthy();
		expect(button(tr.Build).disabled).toBe(true);

		await type("One final.dmg");
		expect(fileName()).toBeTruthy();
		expect(screen.queryByText(/already in the destination folder/)).toBeNull();
		await click(tr.Build);
		expect(api.compileDmg.mock.calls[0][1]).toBe("/Apps/One final.dmg");
	});

	it("does not ask while the name is free", async () => {
		await openWith("One");

		expect(fileName()).toBeNull();
	});

	it.each(["", "  ", ".dmg", ".hidden", "a/b", "a:b", "ក".repeat(90)])("won't build under %j", async (name) => {
		onDisk("/Apps/One-1.0.dmg");
		await openWith("One");
		await type(name);

		expect(button(tr.Build).disabled).toBe(true);
		expect(fileName()?.getAttribute("aria-invalid")).toBe("true");
	});

	it("notices a file that appeared after the last check", async () => {
		await openWith("One");
		onDisk("/Apps/One-1.0.dmg");
		await click(tr.Build);

		expect(api.compileDmg).not.toHaveBeenCalled();
		expect(fileName()?.value).toBe("One-1.0");
	});

	it("shows a finished build as built, and asks only when it is built again", async () => {
		await openWith("One");
		await click(tr.Build);
		onDisk("/Apps/One-1.0.dmg");
		await settle(() => fireEvent.focus(window));
		expect(screen.getByText(tr.BuiltTitle)).toBeTruthy();
		expect(fileName()).toBeNull();

		await click(tr.Build);
		expect(api.compileDmg).toHaveBeenCalledTimes(1);
		expect(fileName()?.value).toBe("One-1.0");
	});

	it("frees the name once the old file is gone", async () => {
		onDisk("/Apps/One-1.0.dmg");
		await openWith("One");
		onDisk();
		await settle(() => fireEvent.focus(window));

		expect(button(tr.Build).disabled).toBe(false);
	});

	it("carries the new name to another folder, and drops it with the app", async () => {
		onDisk("/Apps/One-1.0.dmg");
		await openWith("One");
		await type("Mine");
		api.selectDmgDestination.mockImplementation(async (path: string) => path.replace("/Apps", "/Out"));
		await click("/Apps/Mine.dmg");
		expect(screen.getByText("/Out/Mine.dmg")).toBeTruthy();

		await drop("Two");
		expect(screen.getByText("/Apps/Two-1.0.dmg")).toBeTruthy();
	});
});

describe("choosing an app", () => {
	it("keeps the app dropped last when the first one is slower to read", async () => {
		const slow = deferred<ReturnType<typeof bundle>>();
		api.inspectAppBundle.mockReturnValueOnce(slow.promise);
		await openWith("Slow");
		await drop("Quick");
		await settle(() => slow.resolve(bundle("Slow")));

		expect(nameField().value).toBe("Quick");
	});

	it("does not swap the app under a running build", async () => {
		const late = deferred<ReturnType<typeof bundle>>();
		const running = deferred<ReturnType<typeof built>>();
		api.compileDmg.mockReturnValue(running.promise);
		await openWith("One");
		api.inspectAppBundle.mockReturnValueOnce(late.promise);
		await drop("Two");
		await click(tr.Build);
		await settle(() => late.resolve(bundle("Two")));

		expect(api.compileDmg.mock.calls[0][0]).toBe("/Apps/One.app");
		expect(nameField().value).toBe("One");
		await settle(() => running.resolve(built("One")));
	});

	it("never offers to build the new app over the previous app's image", async () => {
		const path = deferred<string>();
		await openWith("One");
		api.defaultDmgPath.mockReturnValueOnce(path.promise);
		await drop("Two");
		await click(tr.Build);

		expect(api.compileDmg.mock.calls[0].slice(0, 2)).toEqual(["/Apps/One.app", "/Apps/One-1.0.dmg"]);
	});

	it("keeps the configured build when something else is dropped by mistake", async () => {
		await openWith("One");
		fireEvent.change(nameField(), { target: { value: "My disk" } });
		api.inspectAppBundle.mockRejectedValueOnce(new Error("Pick a macOS .app bundle."));
		await drop("notes");

		expect(screen.getByText("Pick a macOS .app bundle.")).toBeTruthy();
		expect(nameField().value).toBe("My disk");

		await click(tr.Build);
		expect(screen.queryByText("Pick a macOS .app bundle.")).toBeNull();
	});

	it("shows why the picker could not open", async () => {
		api.selectAppBundle.mockRejectedValue(chainError("The picker is unavailable"));
		render(<DmgCompilerPage />);
		await click(tr.ChooseApp);

		expect(screen.getByText("The picker is unavailable")).toBeTruthy();
	});
});

describe("destination, name and images", () => {
	it("shows why a destination or an image could not be picked", async () => {
		await openWith("One");
		api.selectDmgDestination.mockRejectedValue(chainError("No destination"));
		await click("/Apps/One-1.0.dmg");
		expect(screen.getByText("No destination")).toBeTruthy();

		api.selectDmgImage.mockRejectedValue(chainError("No image"));
		await settle(() => fireEvent.click(screen.getAllByText(tr.ImageChoose)[0]));
		expect(screen.getByText("No image")).toBeTruthy();
	});

	it("does not give a new app the destination picked for the previous one", async () => {
		const picking = deferred<string>();
		api.selectDmgDestination.mockReturnValue(picking.promise);
		await openWith("One");
		await click("/Apps/One-1.0.dmg");
		await drop("Two");
		await settle(() => picking.resolve("/Out/One-1.0.dmg"));

		expect(screen.getByText("/Apps/Two-1.0.dmg")).toBeTruthy();
	});

	it("builds with a background whose thumbnail is still being read", async () => {
		api.selectDmgImage.mockResolvedValue("/Art/back ground's $1.png");
		api.dmgImagePreview.mockReturnValue(new Promise(() => undefined));
		await openWith("One");
		await settle(() => fireEvent.click(screen.getAllByText(tr.ImageChoose)[0]));
		expect(screen.queryByText(tr.ImageUnreadable)).toBeNull();
		await click(tr.Build);

		expect(api.compileDmg.mock.calls[0][3]).toBe("/Art/back ground's $1.png");
	});

	it("keeps the background picked last when an earlier thumbnail arrives late", async () => {
		const slow = deferred<string>();
		api.selectDmgImage.mockResolvedValueOnce("/Art/first.png").mockResolvedValueOnce("/Art/second.png");
		api.dmgImagePreview.mockReturnValueOnce(slow.promise);
		await openWith("One");
		const choose = screen.getAllByText(tr.ImageChoose)[0].closest("button") as HTMLButtonElement;
		await settle(() => fireEvent.click(choose));
		await settle(() => fireEvent.click(choose));
		await settle(() => slow.resolve("data:image/png;base64,BB=="));

		expect(screen.getByText("second.png")).toBeTruthy();
		expect(screen.queryByText("first.png")).toBeNull();
	});

	it("keeps an image it can't preview, and says so", async () => {
		api.selectDmgImage.mockResolvedValue("/Art/odd.png");
		api.dmgImagePreview.mockRejectedValue(chainError("No temp folder"));
		await openWith("One");
		await settle(() => fireEvent.click(screen.getAllByText(tr.ImageChoose)[0]));

		expect(screen.getByText("odd.png")).toBeTruthy();
		expect(screen.getByText(tr.ImageUnreadable)).toBeTruthy();
	});

	it("drops the finished result once the name changes", async () => {
		await openWith("One");
		await click(tr.Build);
		await settle(() => fireEvent.change(nameField(), { target: { value: "Other" } }));

		expect(screen.queryByText(tr.BuiltTitle)).toBeNull();
	});

	it.each([
		["   ", "One"],
		["A disk name that is far too long to fit", "A disk name that is far too"],
	])("previews the title the disk will really get for %j", async (typed, shown) => {
		await openWith("One");
		await settle(() => fireEvent.change(nameField(), { target: { value: typed } }));
		const titleBar = screen.getByText(tr.PreviewLabel).parentElement?.nextElementSibling?.firstElementChild;

		expect(titleBar?.textContent).toBe(shown);
	});
});

it("does not empty the progress track when the last step is done", () => {
	const { container } = render(<BuildProgress step="done" />);

	expect(container.querySelectorAll(".bg-muted")).toHaveLength(2);
});
