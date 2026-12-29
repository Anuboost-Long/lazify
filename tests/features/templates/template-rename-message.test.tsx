// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, expect, it, vi } from "vitest";

import { TemplateTreeEditor } from "@/features/templates/components/TemplateTreeEditor";
import type { ProjectTreeNode } from "@/shared/types/lazify";
import type { ProjectTreeEditorPanel } from "@/shared/ui/project-tree/core/ProjectTreeEditorPanel";

vi.mock("@/shared/ui/command-palette/FileQuickOpen", () => ({ FileQuickOpen: () => null }));
vi.mock("@/shared/ui/project-tree/core/ProjectTreeEditor", () => ({ ProjectTreeEditor: () => null }));
vi.mock("@/shared/ui/project-tree/core/ProjectTreeEditorPanel", () => ({
	ProjectTreeEditorPanel: (props: ComponentProps<typeof ProjectTreeEditorPanel>) => (
		<>
			<button type="button" onClick={() => props.onCreateEntry?.("file")}>
				new file
			</button>
			<input
				aria-label="name"
				value={props.renameValue}
				onChange={(event) => props.onRenameValueChange?.(event.target.value)}
				onBlur={props.onCommitRename}
			/>
		</>
	),
}));

afterEach(cleanup);

const readme: ProjectTreeNode = {
	id: "readme",
	name: "README.md",
	type: "file",
	source: "custom",
	locked: false,
	content: "",
	children: [],
};

it.each([
	["readme.md", "“readme.md” already exists in this folder. Choose another name."],
	["../x.ts", "“../x.ts” can’t be used as a name. Leave out slashes, and don’t use “.” or “..”."],
])("says why a file can't be named %s", (name, message) => {
	render(<TemplateTreeEditor projectName="Mine" initialTree={[readme]} onTreeChange={() => undefined} />);
	fireEvent.click(screen.getByRole("button", { name: "new file" }));
	fireEvent.change(screen.getByLabelText("name"), { target: { value: name } });
	fireEvent.blur(screen.getByLabelText("name"));

	expect(screen.getByRole("alert").textContent).toContain(message);
});
