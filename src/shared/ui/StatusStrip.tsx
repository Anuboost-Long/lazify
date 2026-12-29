import clsx from "clsx";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import type { EnvironmentSummary, WorkflowStatus } from "@/shared/types/lazify";
import { BodyText, OverlineText, PillText } from "@/shared/typography";

import UiIcon from "./icons/UiIcon";

interface StatusStripProps {
	environment: EnvironmentSummary | null;
	label?: string;
	workflowStatus: WorkflowStatus;
	statusMessage: string;
}

export function StatusStrip({ environment, label, workflowStatus, statusMessage }: StatusStripProps) {
	const { t } = useTranslation();

	const statusIcon =
		workflowStatus === "error" ? "warning-triangle" : workflowStatus === "success" ? "check-circle" : "activity";
	const tone = workflowStatus === "error" ? "text-error" : workflowStatus === "success" ? "text-success" : "text-muted";

	return (
		<div className="rounded-xl border border-border bg-soft/50 px-4 py-3">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<div className="flex min-w-0 items-start gap-3">
					<UiIcon name={statusIcon} className={clsx("mt-0.5 h-4 w-4 shrink-0", tone)} />
					<div className="min-w-0 wrap-anywhere">
						<OverlineText>{label ?? t(translation.StatusStrip.RuntimeHealth)}</OverlineText>
						<BodyText className="mt-1">{statusMessage}</BodyText>
					</div>
				</div>
				{environment ? (
					<div className="flex flex-wrap gap-x-4 gap-y-1 tabular-nums">
						<PillText>Node {environment.nodeVersion}</PillText>
						<PillText>npm {environment.npmVersion}</PillText>
						<PillText>yarn {environment.yarnVersion}</PillText>
					</div>
				) : null}
			</div>
		</div>
	);
}
