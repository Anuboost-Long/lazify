import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import type { OutdatedPackageInfo } from "@/shared/types/lazify";
import { MonoText } from "@/shared/typography";

export function OutdatedRow({
	name,
	info,
}: Readonly<{
	name: string;
	info: OutdatedPackageInfo;
}>) {
	const { t } = useTranslation();
	// Only worth mentioning: a major exists beyond the update we are asking for.
	const hasNewerMajor = info.latest && info.latest !== info.wanted;

	return (
		<div className="@container min-h-12 px-3 py-2.5 wrap-anywhere">
			<MonoText title={name} className="block truncate text-[12px] font-semibold text-text">
				{name}
			</MonoText>

			<div className="mt-1 grid gap-x-3 gap-y-1 @sm:grid-cols-3 text-xs text-muted">
				<span>
					{t(translation.HealthPane.OutdatedCurrent)}&nbsp;
					<MonoText as="span" className="text-xs text-text">
						{info.current}
					</MonoText>
				</span>
				<span>
					{t(translation.HealthPane.OutdatedWanted)}&nbsp;
					<MonoText as="span" className="text-xs font-semibold text-accent">
						{info.wanted}
					</MonoText>
				</span>
				{hasNewerMajor && (
					<>
						<span className="w-fit rounded-md bg-text/5 px-1.5 py-0.5 text-text">
							{t(translation.HealthPane.OutdatedLatest)}&nbsp;
							<MonoText as="span" className="text-xs text-muted">
								{info.latest}
							</MonoText>
						</span>
					</>
				)}
			</div>
		</div>
	);
}

/** A package can carry a dozen advisories; enough to identify it, not all of them. */
