import clsx from "clsx";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import type { PackageOption } from "@/shared/types/lazify";
import { IconButton } from "@/shared/ui/IconButton";

import { getFallbackPackageOption } from "./utils";

interface SelectedPackageListProps {
	packages: string[];
	packageDetails: Record<string, PackageOption>;
	busy: boolean;
	onRemove: (name: string) => void;
}

export function SelectedPackageList({ packages, packageDetails, busy, onRemove }: Readonly<SelectedPackageListProps>) {
	const { t } = useTranslation();

	if (packages.length === 0) return null;

	return (
		<ul className="flex flex-wrap gap-1.5">
			{packages.map((packageName) => {
				const pkg = packageDetails[packageName] ?? getFallbackPackageOption(packageName);

				return (
					<li
						key={packageName}
						title={pkg.description || undefined}
						className={clsx(
							"inline-flex max-w-full min-h-8 items-center gap-1 rounded-lg",
							"bg-text/5",
							"border border-border",
							"text-xs font-medium text-text",
							"pl-2.5 pr-1",
						)}
					>
						<span className="truncate" title={packageName}>
							{packageName}
						</span>
						<IconButton
							icon="xmark"
							type="button"
							disabled={busy}
							onClick={() => onRemove(packageName)}
							aria-label={t(translation.PackageSearch.RemovePackage, { name: packageName })}
							className="size-7 shrink-0 rounded-md pointer-coarse:size-11 focus-visible:outline-2 focus-visible:outline-accent"
						/>
					</li>
				);
			})}
		</ul>
	);
}
