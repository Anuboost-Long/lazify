// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, expect, it, vi } from "vitest";

import { WorkflowForm } from "@/features/init/components/WorkflowForm";
import "@/i18n/i18n";

afterEach(cleanup);

function showForm(overrides: Partial<ComponentProps<typeof WorkflowForm>> = {}) {
	const ignore = vi.fn();
	render(
		<WorkflowForm
			sourceMode="imported"
			sourceLabel="Saved template"
			sourceIcon="react-original"
			projectName="my-app"
			nameTaken={false}
			projectDirectory="/work"
			packageName=""
			selectedTemplateId=""
			templateOptions={[]}
			busy={false}
			onProjectNameChange={ignore}
			onPackageNameChange={ignore}
			onBrowseDirectory={ignore}
			onContinue={ignore}
			createOptionValues={{}}
			createRoute="starter"
			onCreateRouteChange={ignore}
			onCreateOptionChange={ignore}
			onBack={ignore}
			backLabel="Back"
			{...overrides}
		/>,
	);
}

const createButton = () => screen.getByRole<HTMLButtonElement>("button", { name: "Create project" });

it.each([
	".",
	"..",
	"../other",
	"a/b",
	"a\\b",
	"/etc",
	" .. ",
	".hidden",
	"-rf",
	"--help",
	'my"app',
	"a:b",
	"a\u0000b",
])("refuses %j, which would land outside its own folder or be read as something else", (projectName) => {
	showForm({ projectName });

	expect(createButton().disabled).toBe(true);
	expect(document.getElementById("init-project-missing")?.textContent).toContain("project name");
});

it.each(["my-app", "My App", "កម្មវិធី", "我的项目", "app.v2", "it's $HOME", "a..b"])("accepts %j", (projectName) => {
	showForm({ projectName });

	expect(createButton().disabled).toBe(false);
});

it("keeps the name of a running creation from being edited", () => {
	showForm({ busy: true });

	expect(screen.getByRole<HTMLInputElement>("textbox", { name: "Project name" }).disabled).toBe(true);
});

it("asks for a new name when the folder is already there", () => {
	const onProjectNameChange = vi.fn();
	showForm({ nameTaken: true, onProjectNameChange });
	const name = screen.getByRole<HTMLInputElement>("textbox", { name: "Project name" });

	expect(createButton().disabled).toBe(true);
	expect(name.getAttribute("aria-invalid")).toBe("true");
	expect(document.getElementById("init-project-taken")?.textContent).toContain("already");
	expect(document.getElementById("init-project-missing")?.textContent).toBe("Choose a different project name.");

	fireEvent.change(name, { target: { value: "my-app-2" } });
	expect(onProjectNameChange).toHaveBeenCalledWith("my-app-2");
});
