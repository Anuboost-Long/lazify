import clsx from "clsx";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import type { AuditVulnerability } from "@/shared/types/lazify";
import { BodyText, MonoText, SmallText } from "@/shared/typography";

import { AuditSeverityPill } from "./audit-severity";

export function AuditVulnRow({ vuln }: Readonly<{ vuln: AuditVulnerability }>) {
	const { t } = useTranslation();

	const isFixable =
		vuln.fixAvailable === true || (typeof vuln.fixAvailable === "object" && !vuln.fixAvailable.isSemVerMajor);
	const isForceFixable = typeof vuln.fixAvailable === "object" && vuln.fixAvailable.isSemVerMajor;

	const firstVia = vuln.via[0];
	const title = typeof firstVia === "object" && "title" in firstVia ? firstVia.title : null;

	return (
		<div className="@container border-b border-border min-h-12 py-2.5 wrap-anywhere last:border-b-0">
			<div className="flex items-start gap-2">
				<div className="min-w-0 flex-1">
					<div className="flex flex-wrap items-center gap-2 @lg:grid @lg:grid-cols-[minmax(0,1fr)_7rem_8rem]">
						<MonoText title={vuln.name} className="truncate text-[12px] font-semibold text-text">
							{vuln.name}
						</MonoText>
						<AuditSeverityPill severity={vuln.severity} />
						{(isFixable || isForceFixable) && (
							<SmallText
								as="span"
								className={clsx("text-xs font-semibold", isFixable ? "text-accent" : "text-warning")}
							>
								{t(translation.HealthPane.AuditFixable)}
								{isForceFixable && " (major)"}
							</SmallText>
						)}
						{!vuln.fixAvailable && (
							<SmallText as="span" className="text-xs text-muted">
								{t(translation.HealthPane.AuditNoFix)}
							</SmallText>
						)}
					</div>
					{title && <BodyText className="mt-1 text-xs text-muted">{title}</BodyText>}
				</div>
			</div>
		</div>
	);
}

/** One upgrade decision, with the findings it would resolve underneath it. */
