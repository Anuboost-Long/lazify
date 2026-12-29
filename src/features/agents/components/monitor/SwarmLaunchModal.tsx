import clsx from "clsx";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { errorMessage } from "@/platform/error-message";
import type { AgentDescriptor } from "@/shared/lib/agents/agent-registry";
import type { SyncedWorkspaceProject } from "@/shared/types/lazify";
import { CaptionText, OverlineText, SectionTitle } from "@/shared/typography";
import { ContextMenu } from "@/shared/ui/ContextMenu";
import { TextInput } from "@/shared/ui/form/FormInput";
import UiIcon from "@/shared/ui/icons/UiIcon";
import { BaseModal } from "@/shared/ui/modal/BaseModal";

import { normalizedScope, scopeProblem } from "../../lib/swarm/swarm-plan";
import { monitorLabels } from "./monitor-labels";

interface WorkerDraft {
	id: string;
	name: string;
	scope: string;
}

const defaultWorkers = (): WorkerDraft[] => [
	{ id: crypto.randomUUID(), name: "Implementation", scope: "src" },
	{ id: crypto.randomUUID(), name: "Verification", scope: "tests" },
];

interface SwarmLaunchModalProps {
	open: boolean;
	projects: SyncedWorkspaceProject[];
	agents: AgentDescriptor[];
	onClose: () => void;
	onLaunch: (input: {
		project: SyncedWorkspaceProject;
		operation: string;
		objective: string;
		agentId: string;
		workers: WorkerDraft[];
	}) => Promise<void>;
}

export function SwarmLaunchModal({ open, projects, agents, onClose, onLaunch }: Readonly<SwarmLaunchModalProps>) {
	const availableAgents = agents.filter((agent) => agent.available);
	const [projectPath, setProjectPath] = useState("");
	const [operation, setOperation] = useState("");
	const [objective, setObjective] = useState("");
	const [agentId, setAgentId] = useState("");
	const [workers, setWorkers] = useState(defaultWorkers);
	// Whose folders the workers were made for, and whether someone has changed them since.
	const allocation = useRef<{ projectPath?: string; edited: boolean }>({ edited: false });
	const [busy, setBusy] = useState(false);
	const [failure, setFailure] = useState<string | null>(null);
	const { i18n } = useTranslation();
	const [projectMenu, setProjectMenu] = useState<{ x: number; y: number } | null>(null);
	const [agentMenu, setAgentMenu] = useState<{ x: number; y: number } | null>(null);
	const [scopePicker, setScopePicker] = useState<string | null>(null);
	const [scopeOptions, setScopeOptions] = useState<string[]>([]);
	const scopeTrigger = useRef<HTMLButtonElement>(null);
	const cancelScope = useRef<HTMLButtonElement>(null);
	const picking = open && scopePicker !== null;

	useEffect(() => {
		if (!open) {
			scopeTrigger.current = null;
			setScopePicker(null);
		} else if (picking) {
			cancelScope.current?.focus();
		} else {
			scopeTrigger.current?.focus();
			scopeTrigger.current = null;
		}
	}, [open, picking]);

	const selectedProject = projects.find((project) => project.projectPath === projectPath) ?? projects[0];
	const selectedAgentId = agentId || availableAgents[0]?.id || "";
	const scopes = workers.map((worker) => normalizedScope(worker.scope));
	const scopeMessage = scopeProblem(scopes);
	const hasScopeConflict = scopeMessage !== null;
	const canLaunch = Boolean(
		selectedProject && selectedAgentId && operation.trim() && objective.trim() && !hasScopeConflict && !busy,
	);

	useEffect(() => {
		if (!selectedProject) return;
		let cancelled = false;
		if (allocation.current.projectPath !== selectedProject.projectPath) {
			allocation.current = { projectPath: selectedProject.projectPath, edited: false };
			setScopeOptions([]);
			setWorkers(defaultWorkers());
		}
		void globalThis.lazify
			.importProjectIndexFromDirectory(selectedProject.projectPath)
			.then((result) => {
				if (cancelled) return;
				const folders = result.tree.filter((node) => node.type === "folder").map((node) => node.name);
				setScopeOptions(folders);
				if (allocation.current.edited) return;
				setWorkers((current) =>
					folders.length >= 2
						? folders.slice(0, 3).map((scope, index) => ({
								id: crypto.randomUUID(),
								name:
									index === 0 ? "Primary implementation" : index === 1 ? "Independent review" : "Supporting systems",
								scope,
							}))
						: current,
				);
			})
			.catch(() => undefined);
		return () => {
			cancelled = true;
		};
	}, [selectedProject?.projectPath]);

	const editWorkers = (change: (current: WorkerDraft[]) => WorkerDraft[]) => {
		allocation.current.edited = true;
		setWorkers(change);
	};
	const updateWorker = (id: string, patch: Partial<WorkerDraft>) =>
		editWorkers((current) => current.map((worker) => (worker.id === id ? { ...worker, ...patch } : worker)));

	const launch = async () => {
		if (!selectedProject || !canLaunch) return;
		setBusy(true);
		setFailure(null);
		try {
			await onLaunch({
				project: selectedProject,
				operation: operation.trim(),
				objective: objective.trim(),
				agentId: selectedAgentId,
				workers: workers.map((worker) => ({
					...worker,
					name: worker.name.trim(),
					scope: normalizedScope(worker.scope),
				})),
			});
			allocation.current.edited = false;
			onClose();
		} catch (error) {
			const reason = errorMessage(error, "");
			setFailure(`${monitorLabels(i18n.resolvedLanguage).launchFailed} ${reason}`.trim());
		} finally {
			setBusy(false);
		}
	};

	return (
		<BaseModal open={open} cancellable={!picking} onClose={busy ? undefined : onClose}>
			<>
				<div
					inert={picking}
					className="flex max-h-[88vh] w-[640px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-xl border border-border bg-soft shadow-panel [&_button]:focus-visible:outline-2 [&_button]:focus-visible:outline-accent [&_button]:pointer-coarse:min-h-11"
				>
					<header className="flex items-start justify-between gap-4 border-b border-border px-5 pb-4 pt-4">
						<div>
							<SectionTitle className="text-xl">Start a swarm</SectionTitle>
							<CaptionText tone="muted" className="mt-2 block">
								Workers share this folder, so each receives an exclusive scope.
							</CaptionText>
						</div>
						<button
							type="button"
							disabled={busy}
							onClick={onClose}
							className="shrink-0 rounded-lg p-2 text-muted transition-colors pointer-coarse:p-3.5 hover:bg-text/5 hover:text-text disabled:opacity-45"
						>
							<UiIcon name="xmark" className="h-4 w-4" />
						</button>
					</header>

					<div className="min-h-0 space-y-5 overflow-y-auto px-5 py-5">
						<div className="space-y-3 border-b border-border pb-5">
							<div className="grid grid-cols-2 gap-3">
								<label className="flex min-w-0 flex-col gap-1.5">
									<OverlineText className="text-muted">Project</OverlineText>
									<button
										type="button"
										onClick={(event) => {
											const rect = event.currentTarget.getBoundingClientRect();
											setProjectMenu({ x: rect.left, y: rect.bottom + 4 });
										}}
										className="flex h-10 items-center justify-between rounded-lg border border-border bg-bg px-3 text-left text-sm text-text transition-colors hover:border-accent/50"
									>
										<span title={selectedProject?.projectPath} className="truncate">
											{selectedProject?.projectName ?? "Choose project"}
										</span>
										<UiIcon name="arrow-right" className="h-3.5 w-3.5 shrink-0 rotate-90 text-muted" />
									</button>
								</label>
								<label className="flex min-w-0 flex-col gap-1.5">
									<OverlineText className="text-muted">Agent</OverlineText>
									<button
										type="button"
										onClick={(event) => {
											const rect = event.currentTarget.getBoundingClientRect();
											setAgentMenu({ x: rect.left, y: rect.bottom + 4 });
										}}
										className="flex h-10 items-center justify-between rounded-lg border border-border bg-bg px-3 text-left text-sm text-text transition-colors hover:border-accent/50"
									>
										<span
											title={availableAgents.find((agent) => agent.id === selectedAgentId)?.label}
											className="truncate"
										>
											{availableAgents.find((agent) => agent.id === selectedAgentId)?.label ?? "Choose agent"}
										</span>
										<UiIcon name="arrow-right" className="h-3.5 w-3.5 shrink-0 rotate-90 text-muted" />
									</button>
								</label>
							</div>

							<TextInput
								value={operation}
								onChange={(event) => setOperation(event.target.value)}
								placeholder="Operation name"
								size="md"
							/>
							<TextInput
								value={objective}
								onChange={(event) => setObjective(event.target.value)}
								placeholder="Shared objective"
								size="md"
							/>
						</div>

						<div>
							<div className="flex items-center justify-between gap-2 pb-3">
								<div>
									<OverlineText className="text-text">
										Generated allocation <span aria-hidden>({workers.length})</span>
									</OverlineText>
								</div>
								<button
									type="button"
									onClick={() =>
										editWorkers((current) => [
											...current,
											{ id: crypto.randomUUID(), name: `Specialist ${current.length + 1}`, scope: "" },
										])
									}
									className="group flex min-h-8 rounded-md whitespace-nowrap items-center gap-2 border border-border px-2.5 text-xs font-medium text-muted transition-colors hover:border-accent/50 hover:bg-accent/8 hover:text-accent"
								>
									<UiIcon name="plus" className="h-3.5 w-3.5" />
									<span>Add ownership lane</span>
									<span className="border-l border-border pl-2 font-mono text-[11px] text-muted group-hover:border-accent/30">
										Manual
									</span>
								</button>
							</div>
							<div className="grid grid-cols-[1.25rem_minmax(0,1fr)_minmax(0,1.25fr)_2rem] pointer-coarse:grid-cols-[1.25rem_minmax(0,1fr)_minmax(0,1.25fr)_2.75rem] gap-3 border-y border-border py-2 text-xs font-medium text-muted">
								<span>#</span>
								<span>Worker role</span>
								<span>Exclusive scope</span>
								<span />
							</div>
							{workers.map((worker, index) => (
								<div
									key={worker.id}
									className="grid min-h-14 grid-cols-[1.25rem_minmax(0,1fr)_minmax(0,1.25fr)_2rem] pointer-coarse:grid-cols-[1.25rem_minmax(0,1fr)_minmax(0,1.25fr)_2.75rem] items-center gap-3 border-b border-border py-2.5"
								>
									<span className="font-mono text-xs text-muted">{String(index + 1).padStart(2, "0")}</span>
									<TextInput
										value={worker.name}
										onChange={(event) => updateWorker(worker.id, { name: event.target.value })}
										placeholder={`Worker ${index + 1} name`}
										size="sm"
									/>
									<button
										type="button"
										onClick={(event) => {
											scopeTrigger.current = event.currentTarget;
											setScopePicker(worker.id);
										}}
										className="flex min-h-8 min-w-0 items-center justify-between gap-1 rounded-md border border-border bg-bg px-2 text-left text-sm text-text hover:border-accent/50"
									>
										<span title={worker.scope} className="truncate font-mono">
											{worker.scope || "Select ownership scope"}
										</span>
										<UiIcon name="folder" className="h-4 w-4 shrink-0 text-muted" />
									</button>
									<button
										type="button"
										disabled={workers.length === 1}
										onClick={() => editWorkers((current) => current.filter((candidate) => candidate.id !== worker.id))}
										className="p-2 text-muted hover:text-error disabled:opacity-35"
									>
										<UiIcon name="xmark" className="h-4 w-4" />
									</button>
								</div>
							))}
							{scopeMessage ? <CaptionText className="text-error!">{scopeMessage}</CaptionText> : null}
						</div>
					</div>

					<footer className="flex items-center justify-between gap-3 border-t border-border px-5 py-3">
						{failure ? (
							<p role="alert" className="min-w-0 wrap-anywhere text-xs text-error">
								{failure}
							</p>
						) : (
							<CaptionText tone="muted">Each worker is launched and named in Live Monitor.</CaptionText>
						)}
						<button
							type="button"
							disabled={!canLaunch}
							onClick={() => void launch()}
							className={clsx(
								"shrink-0 whitespace-nowrap rounded-lg border border-accent/50 bg-accent px-4 py-2 text-sm font-semibold text-bg transition-colors",
								"enabled:hover:bg-accent/85 disabled:cursor-not-allowed disabled:opacity-45",
							)}
						>
							{busy ? "Launching…" : "Launch swarm"}
						</button>
					</footer>
				</div>
				<ContextMenu
					position={projectMenu}
					onClose={() => setProjectMenu(null)}
					items={projects.map((project) => ({
						key: project.projectPath,
						label: project.projectName,
						selected: project.projectPath === selectedProject?.projectPath,
						onSelect: () => setProjectPath(project.projectPath),
					}))}
				/>
				<BaseModal
					open={picking}
					onClose={() => setScopePicker(null)}
					contentClassName={picking ? "pointer-events-none [&>div]:pointer-events-auto" : undefined}
				>
					<div className="w-[460px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-border bg-soft shadow-panel [&_button]:focus-visible:outline-2 [&_button]:focus-visible:outline-accent [&_button]:pointer-coarse:min-h-11">
						<header className="border-b border-border px-5 py-4">
							<OverlineText className="text-muted">Ownership scope</OverlineText>
							<SectionTitle className="mt-1 text-xl">Select a folder or file</SectionTitle>
						</header>
						<div className="max-h-[55vh] overflow-y-auto p-2">
							{scopeOptions.map((scope) => (
								<button
									key={scope}
									type="button"
									onClick={() => {
										if (scopePicker) updateWorker(scopePicker, { scope });
										setScopePicker(null);
									}}
									className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm text-text hover:bg-accent/8 hover:text-accent"
								>
									<UiIcon name="folder" className="h-4 w-4 shrink-0 text-muted" />
									<span title={scope} className="truncate font-mono">
										{scope}
									</span>
								</button>
							))}
						</div>
						<footer className="flex justify-end border-t border-border px-5 py-3">
							<button
								ref={cancelScope}
								type="button"
								onClick={() => setScopePicker(null)}
								className="rounded-lg border border-border px-4 py-2 text-sm text-text hover:bg-text/5"
							>
								Cancel
							</button>
						</footer>
					</div>
				</BaseModal>
				<ContextMenu
					position={agentMenu}
					onClose={() => setAgentMenu(null)}
					items={availableAgents.map((agent) => ({
						key: agent.id,
						label: agent.label,
						selected: agent.id === selectedAgentId,
						onSelect: () => setAgentId(agent.id),
					}))}
				/>
			</>
		</BaseModal>
	);
}
