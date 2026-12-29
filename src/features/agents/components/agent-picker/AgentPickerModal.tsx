import clsx from "clsx";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import type { AgentDescriptor } from "@/shared/lib/agents/agent-registry";
import type { AgentSessionSummary } from "@/shared/lib/agents/agent-sessions";
import { SectionTitle } from "@/shared/typography";
import UiIcon from "@/shared/ui/icons/UiIcon";
import { BaseModal } from "@/shared/ui/modal/BaseModal";
import { reportFailure } from "@/shared/ui/toast/failure-toast";

import { monitorLabels } from "../monitor/monitor-labels";
import { SetupSteps } from "../monitor/SetupSteps";
import { useModalHeight } from "../monitor/use-modal-height";
import { AgentChoiceList } from "./AgentChoiceList";
import { CustomAgentForm } from "./CustomAgentForm";
import { ResumeSessionList } from "./ResumeSessionList";

interface CustomAgentInput {
	label: string;
	command: string;
	image?: string;
}

interface AgentPickerModalProps {
	open: boolean;
	agents: AgentDescriptor[];

	projectPath: string;

	onSelect: (agentId: string, resumeSessionId?: string) => void;
	onClose: () => void;
	onCreate: (input: CustomAgentInput) => Promise<void>;
	onDelete: (agentId: string) => Promise<void>;
	onBack?: () => void;
	monitorFlow?: boolean;
	embedded?: boolean;
}

export function AgentPickerModal({
	open,
	agents,
	projectPath,
	onSelect,
	onClose,
	onCreate,
	onDelete,
	onBack,
	monitorFlow = false,
	embedded = false,
}: Readonly<AgentPickerModalProps>) {
	const { t, i18n } = useTranslation();
	const labels = monitorLabels(i18n.resolvedLanguage);
	const [creating, setCreating] = useState(false);

	const [browsing, setBrowsing] = useState(false);
	const [sessions, setSessions] = useState<AgentSessionSummary[] | null>(null);
	const [sessionsFailed, setSessionsFailed] = useState(false);
	const [createFailed, setCreateFailed] = useState(false);
	const [label, setLabel] = useState("");
	const [command, setCommand] = useState("");
	const [image, setImage] = useState<string | undefined>(undefined);
	const [busy, setBusy] = useState(false);
	const fileInputRef = useRef<HTMLInputElement>(null);

	const resetForm = () => {
		setCreating(false);
		setBrowsing(false);
		setLabel("");
		setCommand("");
		setImage(undefined);
		setBusy(false);
		setCreateFailed(false);
	};

	const handleClose = () => {
		resetForm();
		onClose();
	};

	const handleSelect = (agentId: string, resumeSessionId?: string) => {
		onSelect(agentId, resumeSessionId);
		handleClose();
	};

	useEffect(() => {
		if (!browsing || !projectPath) return;

		let cancelled = false;
		setSessions(null);
		setSessionsFailed(false);

		void globalThis.lazify.listAgentSessions(projectPath).then(
			(result) => {
				if (!cancelled) setSessions(result);
			},
			() => {
				if (!cancelled) setSessionsFailed(true);
			},
		);

		return () => {
			cancelled = true;
		};
	}, [browsing, projectPath]);

	const resumable = (sessions ?? []).filter((session) =>
		agents.some((agent) => agent.id === session.agentId && agent.available),
	);

	const handlePickImage = (event: React.ChangeEvent<HTMLInputElement>) => {
		const file = event.target.files?.[0];
		if (!file) return;

		const reader = new FileReader();
		reader.onload = () => setImage(typeof reader.result === "string" ? reader.result : undefined);
		reader.readAsDataURL(file);
	};

	const canSubmit = label.trim().length > 0 && command.trim().length > 0 && !busy;
	const pickerStage = creating ? "create" : browsing ? "resume" : "agents";
	const { bodyRef, headerRef, height } = useModalHeight(!embedded && open, [
		pickerStage,
		agents.length,
		resumable.length,
		sessionsFailed,
		createFailed,
	]);

	const handleCreate = async () => {
		if (!canSubmit) return;

		setBusy(true);
		setCreateFailed(false);
		try {
			await onCreate({ label: label.trim(), command: command.trim(), image });
			resetForm();
		} catch {
			setBusy(false);
			setCreateFailed(true);
		}
	};

	const handleDelete = async (event: React.MouseEvent, agentId: string) => {
		event.stopPropagation();
		await onDelete(agentId).catch(() => reportFailure(labels.saveFailed, labels.saveFailedDesc));
	};

	const title = () => {
		if (creating) return t(translation.Agents.CustomAgentTitle);
		if (browsing) return t(translation.Agents.ResumeSession);

		return t(translation.Agents.ChooseAgent);
	};

	const body = () => {
		if (creating) {
			return (
				<CustomAgentForm
					label={label}
					command={command}
					image={image}
					canSubmit={canSubmit}
					failure={createFailed ? `${labels.saveFailed}. ${labels.saveFailedDesc}` : null}
					fileInputRef={fileInputRef}
					onLabelChange={setLabel}
					onCommandChange={setCommand}
					onPickImage={handlePickImage}
					onCancel={resetForm}
					onCreate={() => void handleCreate()}
				/>
			);
		}

		if (browsing) {
			return (
				<ResumeSessionList
					sessions={sessions}
					failure={sessionsFailed ? labels.sessionsFailed : null}
					resumable={resumable}
					onSelect={handleSelect}
				/>
			);
		}

		return (
			<AgentChoiceList
				agents={agents}
				projectPath={projectPath}
				onSelect={handleSelect}
				onDelete={(event, agentId) => void handleDelete(event, agentId)}
				onBrowse={() => setBrowsing(true)}
				onCreate={() => setCreating(true)}
			/>
		);
	};

	const content = (
		<div key={pickerStage} className="motion-safe:animate-monitorStageIn motion-reduce:animate-none">
			{body()}
		</div>
	);

	if (embedded) {
		return content;
	}

	return (
		<BaseModal open={open} onClose={handleClose}>
			<div
				className={clsx(
					monitorFlow ? "w-[640px]" : "w-[500px]",
					"max-w-[calc(100vw-2rem)] overflow-hidden",
					"rounded-xl border border-border bg-soft shadow-panel",
					"motion-safe:transition-[height] motion-safe:duration-240 motion-safe:ease-[cubic-bezier(0.16,1,0.3,1)]",
					"motion-reduce:transition-none",
				)}
				style={height === null ? undefined : { height }}
			>
				<header
					ref={headerRef}
					className={clsx(
						"relative overflow-hidden border-b border-border px-5 pb-4 pt-4",
						!monitorFlow && "px-5 py-4",
					)}
				>
					<div className="flex items-center justify-between gap-4">
						<div className="flex items-center gap-3">
							{creating || browsing || onBack ? (
								<button
									type="button"
									onClick={creating || browsing ? resetForm : onBack}
									aria-label={t(translation.GlobalTerm.Back)}
									className={clsx(
										"rounded-lg p-2 pointer-coarse:p-3.5 hover:bg-text/5 transition-colors duration-150",
										"text-muted hover:border-accent/30 hover:text-text",
									)}
								>
									<UiIcon name="arrow-left" className="h-4 w-4" />
								</button>
							) : null}
							<div>
								<SectionTitle className="text-xl">{title()}</SectionTitle>
							</div>
						</div>
						<button
							type="button"
							onClick={handleClose}
							aria-label={t(translation.GlobalTerm.Close)}
							className={clsx(
								"rounded-lg p-2 pointer-coarse:p-3.5 hover:bg-text/5 transition-colors duration-150",
								"text-muted hover:border-accent/30 hover:text-text",
							)}
						>
							<UiIcon name="xmark" className="h-4 w-4" />
						</button>
					</div>

					{monitorFlow ? (
						<div className="mt-4">
							<SetupSteps
								current={2}
								steps={[
									t(translation.Agents.MonitorStepProject),
									t(translation.Agents.MonitorStepSource),
									t(translation.Agents.ChooseAgent),
								]}
							/>
						</div>
					) : null}
				</header>

				<div ref={bodyRef}>{content}</div>
			</div>
		</BaseModal>
	);
}
