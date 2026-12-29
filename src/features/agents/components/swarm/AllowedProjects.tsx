import clsx from "clsx";
import { useState } from "react";

import type { SyncedWorkspaceProject } from "@/shared/types/lazify";
import { SearchInput } from "@/shared/ui/form/SearchInput";
import { Switch } from "@/shared/ui/Switch";

const SEARCH_THRESHOLD = 6;

export function AllowedProjects({
	projects,
	allowed,
	onChange,
}: Readonly<{
	projects: SyncedWorkspaceProject[];
	allowed: readonly string[];
	onChange: (projectPath: string, allowed: boolean) => void;
}>) {
	const [query, setQuery] = useState("");
	const needle = query.trim().toLowerCase();
	const shown = needle
		? projects.filter((project) => `${project.projectName} ${project.projectPath}`.toLowerCase().includes(needle))
		: projects;
	const allowedCount = projects.filter((project) => allowed.includes(project.projectPath)).length;

	return (
		<div className="flex flex-col gap-3">
			<div className="flex items-baseline justify-between gap-3">
				<p className="text-xs font-medium text-text">Allow without asking</p>
				{allowedCount > 0 ? (
					<button
						type="button"
						onClick={() => {
							for (const project of projects) onChange(project.projectPath, false);
						}}
						className="rounded text-[11px] text-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent"
					>
						Turn all off · {allowedCount} on
					</button>
				) : null}
			</div>
			<p className="text-[11px] leading-relaxed text-muted">
				Per project. Anything that is off asks you before every start and message.
			</p>

			{projects.length >= SEARCH_THRESHOLD ? (
				<SearchInput label="Search projects" value={query} onValueChange={setQuery} size="sm" spellCheck={false} />
			) : null}

			{shown.length ? (
				<ul data-agent-risk="write" className="max-h-56 divide-y divide-border overflow-y-auto border-y border-border">
					{shown.map((project) => {
						const on = allowed.includes(project.projectPath);
						return (
							<li key={project.projectPath} className="flex min-h-11 items-center gap-3 px-3 py-1.5">
								<span title={project.projectPath} className="min-w-0 flex-1">
									<span className="block truncate text-xs text-text">{project.projectName}</span>
									<span className="block truncate text-[11px] text-muted">{project.projectPath}</span>
								</span>
								<span className={clsx("text-[11px]", on ? "text-warning" : "sr-only")}>
									{on ? "Allowed" : "Asks first"}
								</span>
								<Switch
									checked={on}
									label={`Allow swarms in ${project.projectName} without asking`}
									onChange={(next) => onChange(project.projectPath, next)}
								/>
							</li>
						);
					})}
				</ul>
			) : (
				<p className="text-[11px] text-muted">{projects.length ? "No project matches." : "No synced projects yet."}</p>
			)}
		</div>
	);
}
