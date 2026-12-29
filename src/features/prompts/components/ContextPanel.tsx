import clsx from "clsx";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import type { ContextEntry, ContextScope } from "@/features/prompts/lib/types";
import { translation } from "@/i18n/translation";
import type { SyncedWorkspaceProject } from "@/shared/types/lazify";
import { CaptionText, SmallText } from "@/shared/typography";
import UiIcon from "@/shared/ui/icons/UiIcon";
import { ProjectPickerModal } from "@/shared/ui/project-picker/ProjectPickerModal";

import { useContextEntries } from "../hooks/use-context-entries";
import { usePromptPresets } from "../hooks/use-prompt-presets";
import { ContextColumn } from "./ContextColumn";
import { ContextEntryModal } from "./ContextEntryModal";
import { StoredListErrorToast } from "./StoredListErrorToast";

interface ContextPanelProps {
	projectPath: string;
	projects: SyncedWorkspaceProject[];
	onProjectChange: (projectPath: string) => void;
}

interface Editing {
	scope: ContextScope;
	entry: ContextEntry | null;
}

/**
 * What every prompt quietly carries, both scopes side by side.
 *
 * Global holds for every project and project describes this one; showing them
 * together is the point, since the question being answered here is always "what
 * will the agent be told" rather than "what did I file where".
 */
export function ContextPanel({ projectPath, projects, onProjectChange }: Readonly<ContextPanelProps>) {
	const { t } = useTranslation();
	const { presets, error: presetsError, dismissError: dismissPresetsError } = usePromptPresets();
	const { entries, error, dismissError, create, update, setActive, setPackActive, remove } =
		useContextEntries(projectPath);

	const [editing, setEditing] = useState<Editing | null>(null);
	const [pickingProject, setPickingProject] = useState(false);

	const presetNames = useMemo(() => Object.fromEntries(presets.map((preset) => [preset.id, preset.name])), [presets]);

	const global = entries.filter((entry) => entry.scope === "global");
	const project = entries.filter((entry) => entry.scope === "project");

	const projectName = projects.find((project) => project.projectPath === projectPath)?.projectName ?? "";

	return (
		<div className="@container flex min-h-0 flex-1 flex-col gap-3">
			<div className="flex items-center gap-3">
				<CaptionText tone="muted">{t(translation.PromptBuilder.ContextForProject)}</CaptionText>

				<button
					type="button"
					onClick={() => setPickingProject(true)}
					className={clsx(
						"group flex pointer-coarse:min-h-11 min-w-0 focus-visible:outline-accent items-center gap-2 rounded-lg border border-border bg-soft py-2 pl-2.5 pr-3",
						"transition-colors hover:border-accent/40",
					)}
				>
					<SmallText className="text-text! max-w-55 truncate" title={projectName}>
						{projectName || t(translation.Tasks.NoProject)}
					</SmallText>

					<UiIcon
						name="arrow-right"
						className="h-3 w-3 rotate-90 text-muted transition-colors group-hover:text-accent"
					/>
				</button>
			</div>

			<div className="flex min-h-0 flex-1 flex-col divide-y divide-border overflow-hidden rounded-xl border border-border bg-soft/50 @2xl:flex-row @2xl:divide-x @2xl:divide-y-0">
				<ContextColumn
					scope="global"
					title={t(translation.PromptBuilder.ScopeGlobal)}
					subtitle={t(translation.PromptBuilder.ScopeGlobalHint)}
					entries={global}
					presetNames={presetNames}
					onAdd={() => setEditing({ scope: "global", entry: null })}
					onEdit={(entry) => setEditing({ scope: "global", entry })}
					onToggle={(id, isActive) => void setActive(id, isActive)}
					onTogglePack={(pack, isActive) => void setPackActive("global", "", pack, isActive)}
					onDelete={(id) => void remove(id)}
				/>

				<ContextColumn
					scope="project"
					title={t(translation.PromptBuilder.ScopeProject)}
					subtitle={t(translation.PromptBuilder.ScopeProjectHint)}
					entries={project}
					presetNames={presetNames}
					disabled={!projectPath}
					onAdd={() => setEditing({ scope: "project", entry: null })}
					onEdit={(entry) => setEditing({ scope: "project", entry })}
					onToggle={(id, isActive) => void setActive(id, isActive)}
					onTogglePack={(pack, isActive) => void setPackActive("project", projectPath, pack, isActive)}
					onDelete={(id) => void remove(id)}
				/>
			</div>

			<ProjectPickerModal
				open={pickingProject}
				projects={projects}
				selectedPath={projectPath}
				title={translation.PromptBuilder.ChooseProject}
				emptyMessage={translation.Tasks.SyncFirst}
				onSelect={onProjectChange}
				onClose={() => setPickingProject(false)}
			/>

			<ContextEntryModal
				open={editing !== null}
				scope={editing?.scope ?? "project"}
				scopeKey={editing?.scope === "global" ? "" : projectPath}
				existing={editing?.entry ?? null}
				presets={presets}
				onSave={async (input) => {
					const saved = editing?.entry ? await update(editing.entry.id, input) : await create(input);
					if (saved) setEditing((current) => (current === editing ? null : current));
				}}
				onClose={() => setEditing(null)}
			/>

			<StoredListErrorToast error={error ?? presetsError} onClose={error ? dismissError : dismissPresetsError} />
		</div>
	);
}
