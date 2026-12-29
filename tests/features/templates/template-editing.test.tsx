// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import type { ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { TemplateTreeEditor } from "@/features/templates/components/TemplateTreeEditor";
import { useTemplateTree } from "@/features/templates/components/useTemplateTree";
import { TemplateEditRoute } from "@/routes/TemplateEditRoute";
import { TemplatesRoute } from "@/routes/TemplatesRoute";
import { importedTemplateOptionsAtom } from "@/shared/hooks/lazify-store/atoms";
import type { ImportedTemplateSnapshot, ProjectTreeNode } from "@/shared/types/lazify";

const navigate = vi.hoisted(() => vi.fn());
const route = vi.hoisted(() => ({ templateId: "one" }));

vi.mock("react-router-dom", () => ({
	useNavigate: () => navigate,
	useParams: () => ({ templateId: route.templateId }),
}));

vi.mock("react-i18next", async (importOriginal) => ({
	...(await importOriginal<typeof import("react-i18next")>()),
	useTranslation: () => ({
		t: (key: string, values?: { name?: string }) => (values?.name ? `${key} ${values.name}` : key),
		i18n: { resolvedLanguage: "en", language: "en" },
	}),
}));

// The real tree state behind a plain text box, in place of the code editor.
vi.mock("@/features/templates/components/TemplateTreeEditor", () => ({
	TemplateTreeEditor: (props: ComponentProps<typeof TemplateTreeEditor>) => {
		const tree = useTemplateTree(props);

		return (
			<>
				<textarea
					aria-label="content"
					value={tree.activeFileNode?.content ?? ""}
					onChange={(event) => tree.handleContentChange(event.target.value)}
				/>
				<button type="button" onClick={() => tree.handleSelectNode("b")}>
					open b
				</button>
				<output>{tree.openFiles.map((tab) => tab.name).join(",")}</output>
			</>
		);
	},
}));

const file = (id: string): ProjectTreeNode => ({
	id,
	name: `${id}.ts`,
	type: "file",
	source: "custom",
	locked: false,
	content: `${id} original`,
	children: [],
});

const snapshot = (id: string) =>
	({ id, name: `Template ${id}`, sourceProjectPath: "/p", tree: [file("a"), file("b")] }) as ImportedTemplateSnapshot;

const option = (template: ImportedTemplateSnapshot) => ({
	id: template.id,
	name: template.name,
	description: "",
	sourceProjectPath: "/p",
	savedAt: "2026-08-03T00:00:00.000Z",
	fileCount: 2,
	stack: "unknown" as const,
});

function deferred() {
	let resolve!: () => void;
	let reject!: (error: unknown) => void;
	const promise = new Promise<void>((done, fail) => {
		resolve = done;
		reject = fail;
	});

	return { promise, resolve, reject };
}

let disk: Map<string, ImportedTemplateSnapshot>;
let writing: Promise<void>;
let deleting: Record<string, Promise<void>>;
const deleteImportedTemplate = vi.fn();
const updateImportedTemplate = vi.fn();

beforeEach(() => {
	route.templateId = "one";
	disk = new Map([snapshot("one"), snapshot("two")].map((template) => [template.id, template]));
	writing = Promise.resolve();
	deleting = {};
	updateImportedTemplate.mockImplementation(async (id: string, updates: { name?: string; tree: ProjectTreeNode[] }) => {
		await writing;
		const current = disk.get(id)!;
		const next = { ...current, name: updates.name?.trim() || current.name, tree: updates.tree };
		disk.set(id, structuredClone(next));
		return next;
	});
	deleteImportedTemplate.mockImplementation(async (id: string) => {
		await deleting[id];
		disk.delete(id);
	});
	vi.stubGlobal("lazify", {
		listImportedTemplates: async () => [...disk.values()].map(option),
		listDamagedTemplates: async () => [],
		getImportedTemplate: async (id: string) => structuredClone(disk.get(id)!),
		updateImportedTemplate,
		deleteImportedTemplate,
	});
});

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
	vi.unstubAllGlobals();
});

const settle = () => act(() => new Promise<void>((done) => setTimeout(done, 5)));
const content = () => screen.getByLabelText<HTMLTextAreaElement>("content");
const nameInput = () => screen.getByPlaceholderText<HTMLInputElement>("templates.imported_template");
const type = (element: HTMLElement, value: string) => fireEvent.change(element, { target: { value } });
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

async function openEditor() {
	const view = render(
		<Provider store={createStore()}>
			<TemplateEditRoute />
		</Provider>,
	);
	await settle();

	return view;
}

describe("editing a saved template", () => {
	it("says the template was saved", async () => {
		await openEditor();
		type(content(), "a edited");
		click("templates.save_changes");
		await settle();

		expect(screen.queryByText("templates.saved_success Template one")).not.toBeNull();
	});

	it("keeps the files that were open after saving", async () => {
		await openEditor();
		click("open b");
		type(content(), "b edited");
		click("templates.save_changes");
		await settle();

		expect(screen.getByRole("status").textContent).toBe("a.ts,b.ts");
		expect(content().value).toBe("b edited");
	});

	it("keeps what is typed while a save is running, and saves it next time", async () => {
		const write = deferred();
		writing = write.promise;
		await openEditor();
		type(content(), "a first");
		type(nameInput(), "First");
		click("templates.save_changes");
		type(content(), "a second");
		type(nameInput(), "Second");
		write.resolve();
		await settle();

		expect(content().value).toBe("a second");
		expect(nameInput().value).toBe("Second");

		click("templates.save_changes");
		await settle();

		expect(disk.get("one")!.tree[0].content).toBe("a second");
		expect(disk.get("one")!.name).toBe("Second");
	});

	it("shows the saved name when the name was left blank", async () => {
		await openEditor();
		type(nameInput(), "  ");
		click("templates.save_changes");
		await settle();

		expect(nameInput().value).toBe("Template one");
	});

	it("starts clean when another template opens in the same page", async () => {
		const view = await openEditor();
		type(content(), "a edited");
		type(nameInput(), "Unsaved");
		route.templateId = "two";
		view.rerender(
			<Provider store={createStore()}>
				<TemplateEditRoute />
			</Provider>,
		);
		await settle();

		expect(content().value).toBe("a original");
		expect(nameInput().value).toBe("Template two");
	});

	it("drops the saved message when the next save fails", async () => {
		await openEditor();
		click("templates.save_changes");
		await settle();
		updateImportedTemplate.mockRejectedValueOnce({ code: "PERMISSION_DENIED", message: "Disk is read-only." });
		click("templates.save_changes");
		await settle();

		expect(screen.queryByText("Disk is read-only.")).not.toBeNull();
		expect(screen.queryByText("templates.saved_success Template one")).toBeNull();
	});

	it("does not navigate when a removal finishes after the page was left", async () => {
		const removal = deferred();
		deleting.one = removal.promise;
		const view = await openEditor();
		click("templates.remove_template");
		click("global_term.delete");
		view.unmount();
		removal.resolve();
		await settle();

		expect(disk.has("one")).toBe(false);
		expect(navigate).not.toHaveBeenCalled();
	});

	it("returns to the list after a removal", async () => {
		await openEditor();
		click("templates.remove_template");
		click("global_term.delete");
		await settle();

		expect(navigate).toHaveBeenCalledWith("/templates");
	});
});

describe("removing templates from the list", () => {
	function openList() {
		const store = createStore();
		store.set(importedTemplateOptionsAtom, [...disk.values()].map(option));
		render(
			<Provider store={store}>
				<TemplatesRoute />
			</Provider>,
		);
	}

	const removeButton = (name: string) =>
		screen.getByRole<HTMLButtonElement>("button", { name: `template_card.delete ${name}` });

	function remove(name: string) {
		fireEvent.click(removeButton(name));
		click("global_term.delete");
	}

	it("keeps each template busy until its own removal finishes", async () => {
		const first = deferred();
		const second = deferred();
		deleting = { one: first.promise, two: second.promise };
		openList();
		remove("Template one");
		remove("Template two");

		expect(removeButton("Template one").disabled).toBe(true);

		first.resolve();
		await settle();

		expect(removeButton("Template two").disabled).toBe(true);
		second.resolve();
		await settle();
	});

	it("drops the removed message when the next removal fails", async () => {
		openList();
		remove("Template one");
		await settle();
		deleteImportedTemplate.mockRejectedValueOnce({ code: "PERMISSION_DENIED", message: "Disk is read-only." });
		remove("Template two");
		await settle();

		expect(screen.queryByText("Disk is read-only.")).not.toBeNull();
		expect(screen.queryByText("templates.removed_success Template one")).toBeNull();
	});
});
