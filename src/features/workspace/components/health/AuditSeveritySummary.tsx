import clsx from "clsx";
import { useTranslation } from "react-i18next";

import type { AuditSeverity, NpmAuditResult } from "@/shared/types/lazify";
import { SmallText } from "@/shared/typography";

import { SEVERITY_LABEL, SEVERITY_PILL } from "./audit-severity";

export function AuditSeveritySummary({ counts }: Readonly<{ counts: NpmAuditResult["metadata"]["vulnerabilities"] }>) {
	const { t } = useTranslation();
	const severities: AuditSeverity[] = ["critical", "high", "moderate", "low", "info"];
	const active = severities.filter((s) => counts[s] > 0);
	if (active.length === 0) return null;

	return (
		<div className="flex flex-wrap gap-1.5">
			{active.map((s) => (
				<SmallText key={s} as="span" className={clsx("rounded-md px-1.5 py-0.5 text-xs font-medium", SEVERITY_PILL[s])}>
					{counts[s]} {t(SEVERITY_LABEL[s])}
				</SmallText>
			))}
		</div>
	);
}

// ─── Loading / error placeholders ────────────────────────────────────────────
