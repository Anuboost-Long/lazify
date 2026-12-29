// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { EnvPane } from "@/features/env";
import { parseEnvFile, renderEnvVariable } from "@/shared/lib/projects/env/parse-env";
import type { EnvVariablePatch } from "@/shared/types/env";
import { useEscapeLayer } from "@/shared/ui/modal/use-escape-layer";

vi.mock("react-i18next", async (importOriginal) => {
	const t = (key: string) => key;
	return {
		...(await importOriginal<typeof import("react-i18next")>()),
		useTranslation: () => ({ t, i18n: { resolvedLanguage: "en", language: "en" } }),
	};
});

let disk: Record<string, Record<string, string>> = {};

const read = (project: string, name: string) => ({
	name,
	path: `${project}/${name}`,
	variables: parseEnvFile(disk[project][name]),
});

function change(project: string, name: string, line: number, key: string, apply: (lines: string[]) => void) {
	const lines = disk[project][name].split("\n");
	if (read(project, name).variables.find((variable) => variable.line === line)?.key !== key) {
		throw new Error(`${key} is no longer on line ${line + 1}`);
	}
	apply(lines);
	disk[project][name] = lines.join("\n");
	return read(project, name);
}

const bridge = {
	listEnvFiles: vi.fn(),
	readEnvFile: vi.fn(),
	updateEnvVariable: vi.fn(),
	deleteEnvVariable: vi.fn(),
	addEnvVariable: vi.fn(),
	createEnvFile: vi.fn(),
};

function deferred<T>() {
	let resolve!: (value: T) => void;
	const promise = new Promise<T>((done) => {
		resolve = done;
	});
	return { promise, resolve };
}

const settle = () => act(() => new Promise((done) => setTimeout(done, 0)));
const label = (name: string) => screen.getByLabelText(name);
const valueBox = () => label("env_pane.value") as HTMLTextAreaElement;
const nameBox = () => label("env_pane.name") as HTMLInputElement;
const edit = async (key: string) => userEvent.click(await screen.findByLabelText(`env_pane.edit_variable ${key}`));
const fill = (box: HTMLElement, value: string) => fireEvent.change(box, { target: { value } });
const save = () => userEvent.click(label("global_term.save"));

beforeEach(() => {
	disk = { "/a": { ".env": "ONE=1\nTWO=2\nTHREE=3" }, "/b": { ".env": "OTHER=b" } };

	for (const fn of Object.values(bridge)) fn.mockReset();
	bridge.listEnvFiles.mockImplementation(async (project: string) =>
		Object.keys(disk[project]).map((name) => ({
			name,
			path: `${project}/${name}`,
			variableCount: read(project, name).variables.length,
			disabledCount: 0,
		})),
	);
	bridge.readEnvFile.mockImplementation(async (project: string, name: string) => read(project, name));
	bridge.updateEnvVariable.mockImplementation(
		async (project: string, name: string, line: number, key: string, patch: EnvVariablePatch) =>
			change(project, name, line, key, (lines) => {
				const current = read(project, name).variables.find((variable) => variable.line === line)!;
				lines[line] = renderEnvVariable({ ...current, ...patch });
			}),
	);
	bridge.deleteEnvVariable.mockImplementation(async (project: string, name: string, line: number, key: string) =>
		change(project, name, line, key, (lines) => lines.splice(line, 1)),
	);
	bridge.addEnvVariable.mockImplementation(async (project: string, name: string, key: string, value: string) => {
		disk[project][name] += `\n${key}=${value}`;
		return read(project, name);
	});
	bridge.createEnvFile.mockImplementation(async (project: string, name: string) => {
		if (name in disk[project]) throw new Error("EEXIST");
		disk[project][name] = "";
		return read(project, name);
	});

	Object.defineProperty(globalThis, "lazify", { value: bridge, configurable: true, writable: true });
});

afterEach(cleanup);

describe("a file that changed on disk", () => {
	it("is read again by Refresh", async () => {
		render(<EnvPane projectPath="/a" />);
		await screen.findByText("ONE");

		disk["/a"][".env"] = "# note\nONE=changed";
		await userEvent.click(label("global_term.refresh"));

		expect(await screen.findByText("changed")).toBeTruthy();
		expect(screen.queryByText("TWO")).toBeNull();
	});

	it("keeps its new value when only the name is edited", async () => {
		render(<EnvPane projectPath="/a" />);
		await edit("ONE");
		disk["/a"][".env"] = "ONE=rotated";
		fill(nameBox(), "FIRST");
		await save();

		await waitFor(() => expect(disk["/a"][".env"]).toBe("FIRST=rotated"));
	});

	it("isn't replaced on screen by a refresh that began before an edit", async () => {
		render(<EnvPane projectPath="/a" />);
		await screen.findByText("ONE");

		const slow = deferred<ReturnType<typeof read>>();
		const before = read("/a", ".env");
		bridge.readEnvFile.mockReturnValueOnce(slow.promise);
		await userEvent.click(label("global_term.refresh"));
		await userEvent.click(label("env_pane.disable ONE"));
		await screen.findByLabelText("env_pane.enable ONE");
		slow.resolve(before);
		await settle();

		expect(screen.queryByLabelText("env_pane.enable ONE")).toBeTruthy();
		expect(screen.queryByText("global_term.loading")).toBeNull();
	});
});

describe("switching file", () => {
	beforeEach(() => {
		disk["/a"][".env.local"] = "ONE=local";
	});

	it("never shows one file's variables under another's name", async () => {
		render(<EnvPane projectPath="/a" />);
		await screen.findByText("TWO");

		bridge.readEnvFile.mockReturnValueOnce(new Promise(() => undefined));
		await userEvent.click(screen.getByText(".env.local"));

		expect(screen.queryByText("TWO")).toBeNull();
	});

	it("shows nothing to edit when the other file can't be read", async () => {
		render(<EnvPane projectPath="/a" />);
		await screen.findByText("TWO");

		bridge.readEnvFile.mockRejectedValueOnce({ code: "Denied", message: "no permission" });
		await userEvent.click(screen.getByText(".env.local"));

		expect(await screen.findByText("no permission")).toBeTruthy();
		expect(screen.queryByText("TWO")).toBeNull();
	});

	it("doesn't carry a half-typed value into a file with the same variable", async () => {
		disk["/a"][".env.local"] = disk["/a"][".env"];
		render(<EnvPane projectPath="/a" />);
		await edit("ONE");
		fill(valueBox(), "for .env only");
		await userEvent.click(screen.getByText(".env.local"));
		await settle();

		expect(screen.queryByDisplayValue("for .env only")).toBeNull();
	});

	it("still shows the new file when a save to the old one lands late", async () => {
		render(<EnvPane projectPath="/a" />);
		await screen.findByText("TWO");

		const slow = deferred<ReturnType<typeof read>>();
		bridge.updateEnvVariable.mockReturnValueOnce(slow.promise);
		await userEvent.click(label("env_pane.disable TWO"));
		await userEvent.click(screen.getByText(".env.local"));
		await screen.findByText("local");
		slow.resolve(read("/a", ".env"));
		await settle();

		expect(screen.queryByText("local")).toBeTruthy();
		expect(screen.queryByText("TWO")).toBeNull();
	});
});

describe("switching project", () => {
	it("ignores the first project's list when it answers last", async () => {
		const slow = deferred<unknown[]>();
		bridge.listEnvFiles.mockReturnValueOnce(slow.promise);
		const { rerender } = render(<EnvPane projectPath="/a" />);
		rerender(<EnvPane projectPath="/b" />);
		await screen.findByText("OTHER");
		slow.resolve([
			{ name: ".env.a1", path: "/a/.env.a1", variableCount: 1, disabledCount: 0 },
			{ name: ".env.a2", path: "/a/.env.a2", variableCount: 1, disabledCount: 0 },
		]);
		await settle();

		expect(screen.queryByText(".env.a1")).toBeNull();
		expect(screen.queryByText("OTHER")).toBeTruthy();
	});

	it("doesn't offer the first project's files while the second loads", async () => {
		disk["/a"][".env.local"] = "";
		const { rerender } = render(<EnvPane projectPath="/a" />);
		await screen.findByText(".env.local");

		bridge.listEnvFiles.mockReturnValue(new Promise(() => undefined));
		rerender(<EnvPane projectPath="/b" />);
		await settle();

		expect(screen.queryByText(".env.local")).toBeNull();
	});

	it("drops a new variable typed for the first project", async () => {
		const { rerender } = render(<EnvPane projectPath="/a" />);
		await screen.findByText("ONE");
		await userEvent.click(label("env_pane.add_variable"));
		fill(nameBox(), "SECRET");
		fill(valueBox(), "belongs to a");
		rerender(<EnvPane projectPath="/b" />);
		await screen.findByText("OTHER");

		expect(screen.queryByDisplayValue("belongs to a")).toBeNull();
	});

	it("still shows the second project when a save to the first lands late", async () => {
		const { rerender } = render(<EnvPane projectPath="/a" />);
		await screen.findByText("ONE");

		const slow = deferred<ReturnType<typeof read>>();
		bridge.updateEnvVariable.mockReturnValueOnce(slow.promise);
		await userEvent.click(label("env_pane.disable ONE"));
		rerender(<EnvPane projectPath="/b" />);
		await screen.findByText("OTHER");
		slow.resolve(read("/a", ".env"));
		await settle();

		expect(screen.queryByText("OTHER")).toBeTruthy();
		expect(screen.queryByText("ONE")).toBeNull();
	});
});

describe("saving", () => {
	it("keeps what was typed open when the save fails", async () => {
		render(<EnvPane projectPath="/a" />);
		await edit("ONE");
		fill(valueBox(), "long secret");
		bridge.updateEnvVariable.mockRejectedValueOnce({ code: "Io", message: "disk full" });
		await save();

		expect(await screen.findByText("disk full")).toBeTruthy();
		expect(screen.queryByDisplayValue("long secret")).toBeTruthy();
	});

	it("adds a variable once when Enter is pressed twice", async () => {
		render(<EnvPane projectPath="/a" />);
		await screen.findByText("ONE");
		await userEvent.click(label("env_pane.add_variable"));
		fill(nameBox(), "NEW");
		fireEvent.keyDown(nameBox(), { key: "Enter" });
		fireEvent.keyDown(nameBox(), { key: "Enter" });
		await settle();

		expect(disk["/a"][".env"]).toBe("ONE=1\nTWO=2\nTHREE=3\nNEW=");
	});

	it("creates the file once when the button is clicked twice", async () => {
		disk["/a"] = {};
		render(<EnvPane projectPath="/a" />);
		const create = await screen.findByText("env_pane.create_file");
		fireEvent.click(create);
		fireEvent.click(create);
		await settle();

		expect(bridge.createEnvFile).toHaveBeenCalledTimes(1);
	});

	it("reports an edit that landed as saved even if the file list can't be read after it", async () => {
		render(<EnvPane projectPath="/a" />);
		await screen.findByText("ONE");
		await userEvent.click(label("env_pane.add_variable"));
		fill(nameBox(), "NEW");
		bridge.listEnvFiles.mockRejectedValueOnce(new Error("busy"));
		await userEvent.click(label("global_term.add"));
		await settle();

		expect(screen.queryByLabelText("env_pane.name")).toBeNull();
	});

	it.each(["MY KEY", "1ST", "A-B", "ឈ្មោះ", "A=B"])("refuses to rename a variable to %s", async (name) => {
		render(<EnvPane projectPath="/a" />);
		await edit("ONE");
		fill(nameBox(), name);
		fireEvent.keyDown(nameBox(), { key: "Enter" });
		await settle();

		expect(disk["/a"][".env"]).toBe("ONE=1\nTWO=2\nTHREE=3");
		expect(screen.queryByText("env_pane.invalid_name")).toBeTruthy();
	});
});

describe("an open editor", () => {
	it("forgets what was typed once cancelled", async () => {
		render(<EnvPane projectPath="/a" />);
		await edit("ONE");
		fill(valueBox(), "discard me");
		await userEvent.click(label("global_term.cancel"));
		await edit("ONE");

		expect(valueBox().value).toBe("1");
	});

	it("survives a variable above it being deleted, and saves to the right line", async () => {
		render(<EnvPane projectPath="/a" />);
		await edit("THREE");
		fill(valueBox(), "typed");
		await userEvent.click(label("global_term.delete ONE"));
		await userEvent.click(label("env_pane.confirm_delete"));
		await waitFor(() => expect(screen.queryByText("ONE")).toBeNull());

		expect(valueBox().value).toBe("typed");
		await save();
		await waitFor(() => expect(disk["/a"][".env"]).toBe("TWO=2\nTHREE=typed"));
	});

	it("asks again before deleting the second of two identical variables", async () => {
		disk["/a"][".env"] = "ONE=1\nONE=1";
		render(<EnvPane projectPath="/a" />);
		await userEvent.click((await screen.findAllByLabelText("global_term.delete ONE"))[0]);
		await userEvent.click(label("env_pane.confirm_delete"));
		await waitFor(() => expect(disk["/a"][".env"]).toBe("ONE=1"));
		await settle();

		expect(screen.queryByLabelText("env_pane.confirm_delete")).toBeNull();
	});

	it.each(["env_pane.name", "env_pane.value"])(
		"doesn't save on the Enter that ends a composition in %s",
		async (box) => {
			render(<EnvPane projectPath="/a" />);
			await edit("ONE");
			fill(valueBox(), "中文");
			fireEvent.keyDown(label(box), { key: "Enter", isComposing: true });
			fireEvent.keyDown(label(box), { key: "Enter", keyCode: 229 });
			await settle();

			expect(bridge.updateEnvVariable).not.toHaveBeenCalled();
		},
	);

	it.each(["env_pane.name", "env_pane.value"])("keeps Escape in %s from closing the window around it", async (box) => {
		const close = vi.fn();
		function Around() {
			useEscapeLayer(true, close);
			return <EnvPane projectPath="/a" />;
		}
		render(<Around />);
		await edit("ONE");
		fireEvent.keyDown(label(box), { key: "Escape" });

		expect(close).not.toHaveBeenCalled();
		expect(screen.queryByLabelText("env_pane.value")).toBeNull();
	});
});

describe("hidden values", () => {
	it("are nowhere in the page, tooltips included", async () => {
		disk["/a"][".env"] = "TOKEN=s3cret-中文";
		const { container } = render(<EnvPane projectPath="/a" />);
		await screen.findByText("TOKEN");
		await userEvent.click(label("env_pane.hide_values"));

		expect(container.innerHTML).not.toContain("s3cret");
	});
});

it("lists a file of thousands of variables", async () => {
	disk["/a"][".env"] = Array.from({ length: 2000 }, (_, index) => `KEY_${index % 1000}=${index}`).join("\n");
	render(<EnvPane projectPath="/a" />);

	expect(await screen.findAllByText("KEY_999", {}, { timeout: 20_000 })).toHaveLength(2);
}, 30_000);
