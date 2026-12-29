// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import "@/i18n/i18n";
import { MonitorProjects, MonitorTasks } from "@/features/agents/components/monitor/MonitorNavigation";

afterEach(cleanup);

it("distinguishes the selected project from its task filter and keeps task actions available", () => {
	const project = { projectPath: "/demo", projectName: "Demo" };
	const task = { ...project, id: "build", name: "Build", createdAt: "" };
	const select = vi.fn();
	const remove = vi.fn();
	const create = vi.fn();
	render(
		<>
			<MonitorProjects projects={[project]} path={project.projectPath} select={select} onCloseAll={vi.fn()} />
			<MonitorTasks
				project={project}
				panels={[]}
				workspaces={[task]}
				active={task}
				select={select}
				remove={remove}
				create={create}
			/>
		</>,
	);
	const projects = within(screen.getByRole("navigation", { name: "Projects" }));
	const tasks = within(screen.getByRole("group", { name: "Tasks" }));
	fireEvent.click(projects.getByRole("button", { name: "All activity", pressed: false }));
	expect(select).toHaveBeenLastCalledWith(null);
	fireEvent.click(projects.getByRole("button", { name: "Demo", pressed: true }));
	expect(select).toHaveBeenLastCalledWith(null, "/demo");
	fireEvent.click(tasks.getByRole("button", { name: "Build", pressed: true }));
	expect(select).toHaveBeenLastCalledWith("build");
	fireEvent.click(tasks.getByRole("button", { name: "All agents", pressed: false }));
	expect(select).toHaveBeenLastCalledWith(null, "/demo");
	fireEvent.click(tasks.getByRole("button", { name: "Remove workspace · Build" }));
	expect(remove).toHaveBeenCalledWith("build");
	fireEvent.click(screen.getByRole("button", { name: "New task", expanded: false }));
	fireEvent.change(screen.getByRole("textbox", { name: "Task name" }), { target: { value: "Review" } });
	fireEvent.click(screen.getByRole("button", { name: "Create task" }));
	expect(create).toHaveBeenCalledWith({ ...project, kind: "task", name: "Review" }, []);
});
