// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ContextPanel } from "@/features/prompts/components/ContextPanel";
import { PresetManagerPanel } from "@/features/prompts/components/PresetManagerPanel";
import { RequirementsField } from "@/features/prompts/components/RequirementsField";
import { useContextEntries } from "@/features/prompts/hooks/use-context-entries";
import { usePromptPresets } from "@/features/prompts/hooks/use-prompt-presets";
import type { ContextEntry, PromptPreset, PromptPresetInput } from "@/features/prompts/lib/types";
import { PromptBuilderPage } from "@/features/prompts/pages/PromptBuilderPage";
import i18n from "@/i18n/i18n";
import { translation } from "@/i18n/translation";

import { pickOption } from "../../shared/ui/form/pick-option";

vi.mock("@/features/tools/components/ToolPageHeader", () => ({
	ToolPageHeader: ({ children }: { children: React.ReactNode }) => <header>{children}</header>,
}));

const label = (key: string) => i18n.t(key);
const chainError = (message: string) => ({ code: "IO", message });

function deferred<T>() {
	let resolve!: (value: T) => void;
	let reject!: (reason: unknown) => void;
	const promise = new Promise<T>((yes, no) => {
		resolve = yes;
		reject = no;
	});
	return { promise, resolve, reject };
}

const preset = (id: string, isBuiltin = false): PromptPreset => ({
	id,
	name: `Name ${id}`,
	description: "",
	template: `Template ${id}`,
	isBuiltin,
	sortOrder: 0,
});

const entry = (id: string, overrides: Partial<ContextEntry> = {}): ContextEntry => ({
	id,
	scope: "project",
	scopeKey: "/a",
	type: "rule",
	category: "Coding Rules",
	payload: { strength: "required", action: `rule ${id}` },
	appliesTo: [],
	pack: "",
	isActive: true,
	sortOrder: 0,
	...overrides,
});

let presets: PromptPreset[];
let entries: ContextEntry[];

const lazify = {
	listPromptPresets: vi.fn(),
	createPromptPreset: vi.fn(),
	updatePromptPreset: vi.fn(),
	deletePromptPreset: vi.fn(),
	listContextEntries: vi.fn(),
	createContextEntry: vi.fn(),
	updateContextEntry: vi.fn(),
	setContextEntryActive: vi.fn(),
	setContextPackActive: vi.fn(),
	deleteContextEntry: vi.fn(),
};

beforeEach(() => {
	presets = [preset("one"), preset("two")];
	entries = [entry("e1")];

	lazify.listPromptPresets.mockReset().mockImplementation(async () => presets.map((item) => ({ ...item })));
	lazify.createPromptPreset.mockReset().mockImplementation(async (input: PromptPresetInput) => {
		const created = { ...preset(`new-${presets.length}`), ...input };
		presets.push(created);
		return created;
	});
	lazify.updatePromptPreset.mockReset().mockImplementation(async (id: string, input: PromptPresetInput) => {
		presets = presets.map((item) => (item.id === id ? { ...item, ...input } : item));
		return presets.find((item) => item.id === id) ?? null;
	});
	lazify.deletePromptPreset.mockReset().mockImplementation(async (id: string) => {
		presets = presets.filter((item) => item.id !== id);
		return true;
	});
	lazify.listContextEntries.mockReset().mockImplementation(async () => entries.map((item) => ({ ...item })));
	lazify.createContextEntry.mockReset().mockImplementation(async (input) => ({ id: "made", ...input }));
	lazify.updateContextEntry.mockReset().mockResolvedValue(true);
	lazify.setContextEntryActive.mockReset().mockImplementation(async (id: string, isActive: boolean) => {
		entries = entries.map((item) => (item.id === id ? { ...item, isActive } : item));
		return true;
	});
	lazify.setContextPackActive.mockReset().mockResolvedValue(1);
	lazify.deleteContextEntry.mockReset().mockResolvedValue(true);

	Object.defineProperty(globalThis, "lazify", { configurable: true, value: lazify });
});

afterEach(cleanup);

const button = (key: string) => screen.getByRole<HTMLButtonElement>("button", { name: label(key) });
const save = () => button(translation.GlobalTerm.Save);
const pick = async (name: string) => fireEvent.click(await screen.findByRole("button", { name }));
const nameBox = () =>
	screen.getByPlaceholderText<HTMLInputElement>(label(translation.PromptBuilder.PresetNamePlaceholder));
const templateBox = () =>
	screen.getByPlaceholderText<HTMLTextAreaElement>(label(translation.PromptBuilder.PresetTemplatePlaceholder));
const type = (box: HTMLElement, value: string) => fireEvent.change(box, { target: { value } });

describe("the preset manager", () => {
	it("keeps unsaved edits when another preset is looked at", async () => {
		render(<PresetManagerPanel />);
		await pick("Name one");
		type(templateBox(), "my edit");
		await pick("Name two");
		expect(templateBox().value).toBe("Template two");

		await pick("Name one");
		expect(templateBox().value).toBe("my edit");
	});

	it("keeps an unsaved new preset when another one is looked at", async () => {
		render(<PresetManagerPanel />);
		await screen.findByText("Name one");
		fireEvent.click(button(translation.PromptBuilder.NewPreset));
		type(nameBox(), "Draft");
		await pick("Name one");
		fireEvent.click(button(translation.PromptBuilder.NewPreset));
		expect(nameBox().value).toBe("Draft");

		fireEvent.click(button(translation.GlobalTerm.Cancel));
		fireEvent.click(button(translation.PromptBuilder.NewPreset));
		expect(nameBox().value).toBe("");
	});

	it("keeps unsaved edits when the Context tab is opened", async () => {
		render(<PromptBuilderPage projects={[]} activeProjectPath="/a" onActiveProjectChange={vi.fn()} />);
		await pick("Name one");
		type(templateBox(), "my edit");
		await pick(label(translation.PromptBuilder.ContextTitle));
		await pick(label(translation.PromptBuilder.Presets));

		expect(templateBox().value).toBe("my edit");
	});

	it("keeps what is typed while a save is running", async () => {
		const saving = deferred<PromptPreset>();
		lazify.updatePromptPreset.mockReturnValueOnce(saving.promise);
		render(<PresetManagerPanel />);
		await pick("Name one");
		type(templateBox(), "first");
		fireEvent.click(save());
		type(templateBox(), "first and more");
		await act(async () => saving.resolve(preset("one")));

		expect(templateBox().value).toBe("first and more");
	});

	it("creates one preset when Save is pressed twice", async () => {
		const creating = deferred<PromptPreset>();
		lazify.createPromptPreset.mockReturnValue(creating.promise);
		render(<PresetManagerPanel />);
		await screen.findByText("Name one");
		fireEvent.click(button(translation.PromptBuilder.NewPreset));
		type(nameBox(), "Mine");
		type(templateBox(), "x");
		fireEvent.click(save());
		fireEvent.click(save());
		await act(async () => creating.resolve(preset("mine")));

		expect(lazify.createPromptPreset).toHaveBeenCalledTimes(1);
	});

	it("stays on the preset picked while a new one was being created", async () => {
		const creating = deferred<PromptPreset>();
		lazify.createPromptPreset.mockReturnValueOnce(creating.promise);
		render(<PresetManagerPanel />);
		await screen.findByText("Name one");
		fireEvent.click(button(translation.PromptBuilder.NewPreset));
		type(nameBox(), "Mine");
		type(templateBox(), "x");
		fireEvent.click(save());
		await pick("Name two");
		presets.push(preset("mine"));
		await act(async () => creating.resolve(preset("mine")));

		expect(nameBox().value).toBe("Name two");
	});

	it("says why a save failed and keeps the text", async () => {
		lazify.createPromptPreset.mockRejectedValueOnce(chainError("disk is full"));
		render(<PresetManagerPanel />);
		await screen.findByText("Name one");
		fireEvent.click(button(translation.PromptBuilder.NewPreset));
		type(nameBox(), "Mine");
		type(templateBox(), "x");
		fireEvent.click(save());

		expect((await screen.findByRole("alert")).textContent).toContain("disk is full");
		expect(nameBox().value).toBe("Mine");
		expect(save().disabled).toBe(false);
	});

	it("leaves a preset open when deleting it failed", async () => {
		lazify.deletePromptPreset.mockRejectedValueOnce(chainError("database is locked"));
		render(<PresetManagerPanel />);
		await pick("Name one");
		fireEvent.click(button(translation.GlobalTerm.Delete));

		expect((await screen.findByRole("alert")).textContent).toContain("database is locked");
		expect(nameBox().value).toBe("Name one");
	});

	it("closes the editor once the open preset is deleted", async () => {
		render(<PresetManagerPanel />);
		await pick("Name one");
		fireEvent.click(button(translation.GlobalTerm.Delete));

		await screen.findByText(label(translation.PromptBuilder.NoPresetSelected));
		expect(screen.queryByText("Name one")).toBeNull();
	});

	it("says why the presets could not be read", async () => {
		lazify.listPromptPresets.mockRejectedValue(chainError("cannot open database"));
		render(<PresetManagerPanel />);

		expect((await screen.findByRole("alert")).textContent).toContain("cannot open database");
	});
});

describe("the stored lists", () => {
	it("doesn't report a saved preset as failed when only the reload fails", async () => {
		const { result } = renderHook(() => usePromptPresets());
		await waitFor(() => expect(result.current.presets).toHaveLength(2));
		lazify.listPromptPresets.mockRejectedValueOnce(chainError("busy"));

		let created: PromptPreset | null = null;
		await act(async () => {
			created = await result.current.create({ name: "Mine", description: "", template: "x" });
		});

		expect(created).toMatchObject({ name: "Mine" });
	});

	it("shows the project on screen when an older project answers last", async () => {
		const slow = deferred<ContextEntry[]>();
		lazify.listContextEntries.mockImplementation((path: string) =>
			path === "/a" ? slow.promise : Promise.resolve([entry("b1", { scopeKey: "/b" })]),
		);
		const { result, rerender } = renderHook(({ path }) => useContextEntries(path), {
			initialProps: { path: "/a" },
		});
		rerender({ path: "/b" });
		await waitFor(() => expect(result.current.entries.map((item) => item.id)).toEqual(["b1"]));
		await act(async () => slow.resolve([entry("a1")]));

		expect(result.current.entries.map((item) => item.id)).toEqual(["b1"]);
	});

	it("never offers the last project's entries under the next one", async () => {
		const { result, rerender } = renderHook(({ path }) => useContextEntries(path), {
			initialProps: { path: "/a" },
		});
		await waitFor(() => expect(result.current.entries).toHaveLength(1));
		lazify.listContextEntries.mockReturnValue(new Promise(() => undefined));
		rerender({ path: "/b" });

		expect(result.current.entries).toEqual([]);
	});

	it("reloads the project on screen when a save for the last one ends", async () => {
		const saving = deferred<boolean>();
		lazify.updateContextEntry.mockReturnValueOnce(saving.promise);
		lazify.listContextEntries.mockImplementation(async (path: string) => [entry(`in ${path}`, { scopeKey: path })]);
		const { result, rerender } = renderHook(({ path }) => useContextEntries(path), {
			initialProps: { path: "/a" },
		});
		await waitFor(() => expect(result.current.entries).toHaveLength(1));
		act(() => void result.current.update("e1", entry("e1")));
		rerender({ path: "/b" });
		await act(async () => saving.resolve(true));

		expect(result.current.entries.map((item) => item.id)).toEqual(["in /b"]);
	});

	it("puts a switch back when it could not be saved", async () => {
		const { result } = renderHook(() => useContextEntries("/a"));
		await waitFor(() => expect(result.current.entries).toHaveLength(1));
		lazify.setContextEntryActive.mockRejectedValueOnce(chainError("locked"));
		await act(async () => {
			await Promise.resolve(result.current.setActive("e1", false)).catch(() => undefined);
		});

		expect(result.current.entries[0].isActive).toBe(true);
	});

	it("saves two quick switches in the order they were pressed", async () => {
		const first = deferred<boolean>();
		lazify.setContextEntryActive.mockImplementationOnce(async (id: string, isActive: boolean) => {
			await first.promise;
			entries = entries.map((item) => (item.id === id ? { ...item, isActive } : item));
			return true;
		});
		const { result } = renderHook(() => useContextEntries("/a"));
		await waitFor(() => expect(result.current.entries).toHaveLength(1));
		await act(async () => {
			const both = [result.current.setActive("e1", false), result.current.setActive("e1", true)];
			first.resolve(true);
			await Promise.all(both);
		});

		expect(entries[0].isActive).toBe(true);
		expect(result.current.entries[0].isActive).toBe(true);
	});
});

describe("the context entry form", () => {
	const openPanel = () => render(<ContextPanel projectPath="/a" projects={[]} onProjectChange={vi.fn()} />);
	const actionBox = () =>
		screen.getByPlaceholderText<HTMLTextAreaElement>(label(translation.PromptBuilder.FieldActionPlaceholder));
	const openForm = async () => {
		await screen.findByText(/Rule e1/);
		fireEvent.click(screen.getAllByRole("button", { name: label(translation.PromptBuilder.AddEntry) })[0]);
		await screen.findByPlaceholderText(label(translation.PromptBuilder.FieldActionPlaceholder));
	};
	const typeButton = (key: string) => screen.getByRole("button", { name: new RegExp(label(key)) });

	it("takes the strength already shown in the picker", async () => {
		openPanel();
		await openForm();
		type(actionBox(), "use pnpm");
		expect(save().disabled).toBe(false);
		fireEvent.click(save());

		await waitFor(() =>
			expect(lazify.createContextEntry).toHaveBeenCalledWith(
				expect.objectContaining({ payload: { strength: "required", action: "use pnpm" } }),
			),
		);
	});

	it("keeps what was typed when types are pressed, and saves only the chosen type's fields", async () => {
		openPanel();
		await openForm();
		type(actionBox(), "use pnpm");
		fireEvent.click(typeButton(translation.PromptBuilder.TypeRuleDesc));
		expect(actionBox().value).toBe("use pnpm");

		fireEvent.click(typeButton(translation.PromptBuilder.TypeFactDesc));
		type(screen.getByPlaceholderText(label(translation.PromptBuilder.FieldFactKeyPlaceholder)), "OS");
		type(screen.getByPlaceholderText(label(translation.PromptBuilder.FieldFactValuePlaceholder)), "macOS");
		fireEvent.click(save());

		await waitFor(() =>
			expect(lazify.createContextEntry).toHaveBeenCalledWith(
				expect.objectContaining({ type: "fact", payload: { key: "OS", value: "macOS" } }),
			),
		);
	});

	it("stays open with the text, and saves once, when saving fails", async () => {
		const saving = deferred<ContextEntry>();
		lazify.createContextEntry.mockReturnValue(saving.promise);
		openPanel();
		await openForm();
		pickOption(screen.getAllByRole("combobox")[0], "preferred");
		type(actionBox(), "use pnpm");
		const saveButton = save();
		fireEvent.click(saveButton);
		fireEvent.click(saveButton);
		await act(async () => saving.reject(chainError("disk is full")));

		expect(lazify.createContextEntry).toHaveBeenCalledTimes(1);
		expect((await screen.findByRole("alert")).textContent).toContain("disk is full");
		expect(actionBox().value).toBe("use pnpm");
	});

	it("drops a deleted preset the form can't show, so the entry isn't stuck off", async () => {
		entries = [entry("e1", { appliesTo: ["gone", "one"] })];
		openPanel();
		const row = (await screen.findByText(/Rule e1/)).closest("div.flex") as HTMLElement;
		fireEvent.click(within(row).getByRole("button", { name: label(translation.GlobalTerm.Rename) }));
		await screen.findByPlaceholderText(label(translation.PromptBuilder.FieldActionPlaceholder));
		fireEvent.click(save());

		await waitFor(() =>
			expect(lazify.updateContextEntry).toHaveBeenCalledWith("e1", expect.objectContaining({ appliesTo: ["one"] })),
		);
	});
});

describe("requirements", () => {
	it("doesn't add one while an input method is still composing", () => {
		const onChange = vi.fn();
		function Field() {
			const [items] = useState<string[]>([]);
			return <RequirementsField requirements={items} onChange={onChange} />;
		}
		render(<Field />);
		const box = screen.getByRole("textbox");
		type(box, "tianjia");
		fireEvent.keyDown(box, { key: "Enter", isComposing: true });
		expect(onChange).not.toHaveBeenCalled();

		fireEvent.keyDown(box, { key: "Enter" });
		expect(onChange).toHaveBeenCalledWith(["tianjia"]);
	});
});
