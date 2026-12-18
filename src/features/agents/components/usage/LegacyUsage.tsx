import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import type { LegacyUsageHistory } from "@/shared/types/agents";

export function LegacyUsage({
	history,
	profileId,
	profileLabel,
}: Readonly<{
	history: LegacyUsageHistory[];
	profileId: string;
	profileLabel: string;
}>) {
	const { t } = useTranslation();
	const groups = history.filter((group) => group.accountId === null || group.accountId === profileId);
	if (!groups.length) return null;

	return (
		<details className="border-t border-border px-4 py-3 text-xs text-muted">
			<summary className="cursor-pointer text-text">{t(translation.Agents.LegacyOnly)}</summary>
			<p className="my-2">{t(translation.Agents.LegacyExcluded)}</p>
			{groups.map(({ agentId, accountId, days }) => (
				<section key={JSON.stringify([agentId, accountId])} className="mt-3">
					<h4 className="font-medium text-text">
						{agentId === "codex" ? "Codex" : "Claude"} ·{" "}
						{accountId === null ? t(translation.Agents.LegacyUnknown) : profileLabel}
					</h4>
					<dl className="mt-1 divide-y divide-border tabular-nums">
						{days.map(({ date, total, overlap }) => (
							<div key={date} className="flex flex-wrap justify-between gap-2 py-1">
								<dt>
									{date}
									{overlap ? <span className="ml-2 text-warning">{t(translation.Agents.LegacyOverlap)}</span> : null}
								</dt>
								<dd>
									{total.toLocaleString()} {t(translation.Agents.Tokens)}
								</dd>
							</div>
						))}
					</dl>
				</section>
			))}
		</details>
	);
}
