import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import type { AuditSeverity, AuditVulnerability } from "@/shared/types/lazify";
import { MonoText, SmallText } from "@/shared/typography";

import { AuditSeverityPill } from "./audit-severity";
import { AuditVulnRow } from "./AuditVulnRow";

/** One upgrade decision, with the findings it would resolve underneath it. */
export function AuditFixGroup({ target, vulns }: Readonly<{ target: string; vulns: AuditVulnerability[] }>) {
	const { t } = useTranslation();
	const worst = (["critical", "high", "moderate", "low", "info"] as AuditSeverity[]).find((severity) =>
		vulns.some((vuln) => vuln.severity === severity),
	);

	return (
		<section className="px-3 py-3">
			<div className="flex flex-wrap items-center gap-2">
				<MonoText title={target} className="min-w-0 flex-1 truncate text-[12px] font-semibold text-text">
					{target}
				</MonoText>
				{vulns.length > 1 && worst && <AuditSeverityPill severity={worst} />}
				<SmallText as="span" className="shrink-0 text-xs text-muted">
					{t(translation.HealthPane.ClearsCount, { count: vulns.length })}
				</SmallText>
			</div>

			<div className="mt-1">
				{vulns.map((vuln) => (
					<AuditVulnRow key={vuln.name} vuln={vuln} />
				))}
			</div>
		</section>
	);
}
