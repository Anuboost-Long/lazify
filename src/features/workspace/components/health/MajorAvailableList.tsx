import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import type { OutdatedPackageInfo } from "@/shared/types/lazify";
import { MonoText, SmallText } from "@/shared/typography";

/**
 * Packages already at the newest version their range allows. Listed for
 * awareness only — taking these means a deliberate major upgrade.
 */
export function MajorAvailableList({ packages }: Readonly<{ packages: [string, OutdatedPackageInfo][] }>) {
	const { t } = useTranslation();

	return (
		<section className="border-t border-border px-3 py-2">
			<SmallText className="font-semibold text-muted">
				{t(translation.HealthPane.MajorAvailable, { count: packages.length })}
			</SmallText>

			<div className="mt-2 grid grid-cols-1 divide-y divide-border">
				{packages.map(([name, info]) => (
					<div
						key={name}
						className="grid grid-cols-[minmax(0,1fr)_minmax(0,45%)] items-center gap-2 min-h-12 py-2.5 wrap-anywhere text-xs"
					>
						<MonoText title={name} className="min-w-0 flex-1 truncate text-xs text-muted">
							{name}
						</MonoText>
						<MonoText as="span" className="text-xs text-muted">
							{info.current} → <span className="rounded-md bg-text/5 px-1.5 py-0.5 text-text">{info.latest}</span>
						</MonoText>
					</div>
				))}
			</div>
		</section>
	);
}

// ─── Audit section ────────────────────────────────────────────────────────────
