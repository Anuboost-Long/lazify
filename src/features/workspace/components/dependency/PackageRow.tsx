import clsx from "clsx";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import type { InstalledPackage } from "@/shared/types/lazify";
import { MonoText, SmallText } from "@/shared/typography";
import { IconButton } from "@/shared/ui/IconButton";

interface PackageRowProps {
	pkg: InstalledPackage;
	removing: boolean;
	disabled: boolean;
	onRemove: () => void;
}

export function PackageRow({ pkg, removing, disabled, onRemove }: Readonly<PackageRowProps>) {
	const { t } = useTranslation();

	return (
		<div
			className={clsx(
				"flex min-h-12 items-center gap-2 border-b border-border px-3 py-2.5 last:border-b-0",
				removing ? "opacity-50" : "transition-colors hover:bg-text/3",
			)}
		>
			<div className="grid min-w-0 flex-1 grid-cols-1 items-center gap-x-3 @lg:grid-cols-[minmax(0,1fr)_35%]">
				<MonoText as="span" title={pkg.name} className="truncate text-[13px] font-semibold text-text">
					{pkg.name}
				</MonoText>
				<MonoText as="span" title={pkg.versionSpec} className="truncate text-xs text-muted">
					{pkg.versionSpec}
				</MonoText>
			</div>

			{/* Type badge */}
			<SmallText as="span" className="w-16 shrink-0 wrap-anywhere text-left text-xs text-muted">
				{pkg.isDev ? t(translation.DependencyPane.DevBadge) : t(translation.DependencyPane.DepBadge)}
			</SmallText>

			{/* Remove button */}
			<IconButton
				icon={removing ? "refresh-circle" : "trash"}
				iconClassName={clsx("h-3.5 w-3.5", removing && "motion-safe:animate-spin text-muted")}
				onClick={onRemove}
				disabled={disabled}
				aria-label={`Remove ${pkg.name}`}
				title={`Remove ${pkg.name}`}
				className="size-7 shrink-0 rounded-md text-muted hover:bg-error/10 hover:text-error"
			/>
		</div>
	);
}

// ─── Search result row ────────────────────────────────────────────────────────
