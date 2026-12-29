import clsx from "clsx";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import type { AuditSeverity } from "@/shared/types/lazify";
import { SmallText } from "@/shared/typography";

export const SEVERITY_PILL: Record<AuditSeverity, string> = {
	critical: "bg-error/10 text-error",
	high: "bg-warning/10 text-warning",
	moderate: "bg-warning/10 text-warning",
	low: "bg-text/5 text-muted",
	info: "bg-text/5 text-muted",
};

export const SEVERITY_LABEL: Record<AuditSeverity, string> = {
	critical: translation.HealthPane.AuditCritical,
	high: translation.HealthPane.AuditHigh,
	moderate: translation.HealthPane.AuditModerate,
	low: translation.HealthPane.AuditLow,
	info: translation.HealthPane.AuditInfo,
};

// ─── Outdated section ─────────────────────────────────────────────────────────

export function AuditSeverityPill({ severity }: Readonly<{ severity: AuditSeverity }>) {
	const { t } = useTranslation();
	return (
		<SmallText
			as="span"
			className={clsx("w-fit rounded-md px-1.5 py-0.5 text-xs font-medium", SEVERITY_PILL[severity])}
		>
			{t(SEVERITY_LABEL[severity])}
		</SmallText>
	);
}
