import { useTranslation } from "react-i18next";

import { initLabels } from "@/features/init/labels";
import { translation } from "@/i18n/translation";
import { SmallText } from "@/shared/typography";

import type { TemplatePackagePreview } from "./types";

interface TemplatePackagesPanelProps {
	loading: boolean;
	error: string;
	packages: TemplatePackagePreview[];
}

/** What the template installs on its own, shown so the search below isn't used to add it twice. */
export function TemplatePackagesPanel({ loading, error, packages }: Readonly<TemplatePackagesPanelProps>) {
	const { t, i18n } = useTranslation();
	const copy = initLabels(i18n.resolvedLanguage);

	const body = () => {
		if (loading) return <SmallText aria-live="polite">{t(translation.PackageSearch.QueryingNpm)}</SmallText>;
		if (error)
			return (
				<SmallText tone="error" className="wrap-anywhere">
					{error} {copy.preview}
				</SmallText>
			);
		if (packages.length === 0) return <SmallText>{t(translation.PackageSearch.NoTemplateEntries)}</SmallText>;

		return (
			<ul className="flex flex-wrap gap-x-4 gap-y-1">
				{packages.map((pkg) => (
					<li
						key={pkg.name}
						title={pkg.description || undefined}
						className="inline-flex max-w-full items-baseline gap-1.5 text-xs text-text"
					>
						<span title={pkg.name} className="truncate">
							{pkg.name}
						</span>
						<span className="font-mono text-muted wrap-anywhere">{pkg.version || pkg.requestedVersion}</span>
					</li>
				))}
			</ul>
		);
	};

	return (
		<div className="flex flex-col gap-2">
			<SmallText tone="text" className="font-medium">
				{t(translation.PackageSearch.TemplatePackages)}
			</SmallText>
			{body()}
		</div>
	);
}
