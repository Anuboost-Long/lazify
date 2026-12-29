import clsx from "clsx";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import type { SyncedWorkspaceProject } from "@/shared/types/lazify";
import { SectionTitle } from "@/shared/typography";
import { TextInput } from "@/shared/ui/form/FormInput";
import UiIcon from "@/shared/ui/icons/UiIcon";
import { BaseModal } from "@/shared/ui/modal/BaseModal";

import { SetupStageBody, type SetupStage } from "./monitor/SetupStageBody";
import { SetupSteps } from "./monitor/SetupSteps";
import { useModalHeight } from "./monitor/use-modal-height";

interface AgentMonitorSetupModalProps {
	open: boolean;
	projects: SyncedWorkspaceProject[];
	onClose: () => void;

	onPickScript: (project: SyncedWorkspaceProject, scriptName: string) => void;

	onPickAgentRoute: (project: SyncedWorkspaceProject) => void;
	agentPicker?: ReactNode;
	onBackFromAgentRoute?: () => void;
}

type ModalStage = SetupStage | "agent";

const STAGE_INDEX: Record<SetupStage, number> = {
	project: 0,
	source: 1,
	script: 2,
};

const STAGE_TITLE: Record<SetupStage, string> = {
	project: translation.Agents.MonitorChooseProject,
	source: translation.Agents.MonitorChooseSource,
	script: translation.Agents.MonitorChooseScript,
};

const SEARCH_THRESHOLD = 5;

function matches(query: string, ...fields: string[]) {
	const needle = query.trim().toLowerCase();

	return needle.length === 0 || fields.some((field) => field.toLowerCase().includes(needle));
}

export function AgentMonitorSetupModal({
	open,
	projects,
	onClose,
	onPickScript,
	onPickAgentRoute,
	agentPicker,
	onBackFromAgentRoute,
}: Readonly<AgentMonitorSetupModalProps>) {
	const { t } = useTranslation();
	const [chosenStage, setStage] = useState<SetupStage>("project");
	const [picked, setProject] = useState<SyncedWorkspaceProject | null>(null);
	const onlyProject = projects.length === 1 ? projects[0] : null;
	const project = picked ?? onlyProject;
	const firstStage: SetupStage = onlyProject ? "source" : "project";
	const stage = chosenStage === "project" ? firstStage : chosenStage;
	const skippedSteps = onlyProject ? 1 : 0;
	const [query, setQuery] = useState("");

	const [scripts, setScripts] = useState<Record<string, string> | null>(null);
	const [scriptsFailed, setScriptsFailed] = useState(false);

	useEffect(() => {
		if (!open || stage !== "script" || !project) return;

		let cancelled = false;
		setScripts(null);
		setScriptsFailed(false);

		void globalThis.lazify.listScripts(project.projectPath).then(
			(result) => {
				if (!cancelled) setScripts(result);
			},
			() => {
				if (!cancelled) setScriptsFailed(true);
			},
		);

		return () => {
			cancelled = true;
		};
	}, [open, stage, project]);

	useEffect(() => setQuery(""), [stage]);

	const reset = () => {
		setStage("project");
		setProject(null);
		setScripts(null);
		setQuery("");
	};

	const handleClose = () => {
		reset();
		onClose();
	};

	const modalStage: ModalStage = agentPicker ? "agent" : stage;
	const title = t(modalStage === "agent" ? translation.Agents.ChooseAgent : STAGE_TITLE[modalStage]);

	const visibleProjects = useMemo(
		() => projects.filter((candidate) => matches(query, candidate.projectName, candidate.projectPath)),
		[projects, query],
	);

	const visibleScripts = useMemo(
		() => Object.entries(scripts ?? {}).filter(([name, command]) => matches(query, name, command)),
		[scripts, query],
	);

	const searchable =
		(stage === "project" && projects.length >= SEARCH_THRESHOLD) ||
		(stage === "script" && Object.keys(scripts ?? {}).length >= SEARCH_THRESHOLD);
	const { bodyRef, headerRef, height } = useModalHeight(open, [
		modalStage,
		visibleProjects,
		visibleScripts,
		scriptsFailed,
		searchable,
	]);

	return (
		<BaseModal open={open} onClose={handleClose}>
			<div
				className={clsx(
					"flex max-h-[min(44rem,88vh)] w-[640px] max-w-[calc(100vw-2rem)] flex-col",
					"overflow-hidden rounded-xl border border-border bg-soft shadow-panel",
					"motion-safe:transition-[height] motion-safe:duration-240 motion-safe:ease-[cubic-bezier(0.16,1,0.3,1)]",
					"motion-reduce:transition-none",
				)}
				style={height === null ? undefined : { height }}
			>
				<header ref={headerRef} className="shrink-0 border-b border-border px-5 pb-4 pt-4">
					<div className="flex items-center justify-between gap-4">
						<div className="flex min-w-0 items-center gap-3">
							{modalStage === firstStage ? null : (
								<button
									type="button"
									onClick={() => {
										if (modalStage === "agent") {
											onBackFromAgentRoute?.();
											return;
										}

										setStage(stage === "script" ? "source" : "project");
									}}
									aria-label={t(translation.GlobalTerm.Back)}
									className={clsx(
										"mt-0.5 shrink-0 rounded-lg p-2 pointer-coarse:p-3.5 hover:bg-text/5",
										"text-muted transition-colors duration-150 hover:border-accent/30 hover:text-text",
									)}
								>
									<UiIcon name="arrow-left" className="h-4 w-4" />
								</button>
							)}

							<div className="min-w-0">
								<SectionTitle title={title} className="truncate text-xl">
									{title}
								</SectionTitle>
							</div>
						</div>

						<button
							type="button"
							onClick={handleClose}
							aria-label={t(translation.GlobalTerm.Close)}
							className={clsx(
								"shrink-0 rounded-lg p-2 pointer-coarse:p-3.5 hover:bg-text/5",
								"text-muted transition-colors duration-150 hover:border-accent/30 hover:text-text",
							)}
						>
							<UiIcon name="xmark" className="h-4 w-4" />
						</button>
					</div>

					<div className="mt-4">
						<SetupSteps
							current={(modalStage === "agent" ? 2 : STAGE_INDEX[modalStage]) - skippedSteps}
							steps={[
								t(translation.Agents.MonitorStepProject),
								t(translation.Agents.MonitorStepSource),
								t(translation.Agents.MonitorStepScript),
							].slice(skippedSteps)}
						/>
					</div>

					{searchable ? (
						<TextInput
							autoFocus
							value={query}
							onChange={(event) => setQuery(event.target.value)}
							icon="search"
							size="sm"
							spellCheck={false}
							placeholder={t(
								stage === "project"
									? translation.Agents.MonitorSearchProjects
									: translation.Agents.MonitorSearchScripts,
							)}
							className="mt-4"
						/>
					) : null}
				</header>

				<div ref={bodyRef} className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto py-5">
					<div key={modalStage} className="motion-safe:animate-monitorStageIn motion-reduce:animate-none">
						{modalStage === "agent" ? (
							agentPicker
						) : (
							<SetupStageBody
								stage={modalStage}
								projects={visibleProjects}
								project={project}
								scripts={scripts}
								scriptsFailed={scriptsFailed}
								visibleScripts={visibleScripts}
								query={query}
								onPickProject={(candidate) => {
									setProject(candidate);
									setStage("source");
								}}
								onPickAgentRoute={() => {
									if (!project) return;
									onPickAgentRoute(project);
								}}
								onPickScriptRoute={() => setStage("script")}
								onPickScript={(name) => {
									if (!project) return;
									reset();
									onPickScript(project, name);
								}}
							/>
						)}
					</div>
				</div>
			</div>
		</BaseModal>
	);
}
