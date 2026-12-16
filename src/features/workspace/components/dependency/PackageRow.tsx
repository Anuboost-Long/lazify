import clsx from "clsx";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import type { InstalledPackage } from "@/shared/types/lazify";
import { MonoText, PillText } from "@/shared/typography";
import { IconButton } from "@/shared/ui/IconButton";
import UiIcon from "@/shared/ui/icons/UiIcon";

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
				"group relative flex min-h-12 items-center gap-2 border-b border-border px-3 py-2 pl-4 last:border-b-0",
				removing ? "opacity-50" : "transition-colors hover:bg-text/3",
			)}
		>
			{/* Left accent rail */}
			<div
				className={clsx(
					"pointer-events-none absolute inset-y-1.5 left-0 w-0.5 rounded-r-full",
					pkg.isDev ? "bg-border/60" : "bg-accent opacity-60 group-hover:opacity-100",
				)}
			/>

			<UiIcon name="package" className={clsx("h-4 w-4 shrink-0", pkg.isDev ? "text-muted" : "text-accent")} />

			{/* Name + version */}
			<div className="min-w-0 flex-1">
				<MonoText
					as="span"
					className={clsx(
						"block truncate text-[13px] font-semibold leading-tight",
						pkg.isDev ? "text-text/80" : "text-text",
					)}
				>
					{pkg.name}
				</MonoText>
				<MonoText as="span" className="mt-0.5 block text-[11px] leading-tight text-muted">
					{pkg.versionSpec}
				</MonoText>
			</div>

			{/* Type badge */}
			<PillText
				as="span"
				className={clsx(
					"shrink-0 text-[9px] font-bold uppercase tracking-[0.16em]",
					pkg.isDev ? "text-muted/60" : "text-accent",
				)}
			>
				{pkg.isDev ? t(translation.DependencyPane.DevBadge) : t(translation.DependencyPane.DepBadge)}
			</PillText>

			{/* Remove button */}
			<IconButton
				icon={removing ? "refresh-circle" : "trash"}
				iconClassName={clsx("h-3.5 w-3.5", removing && "animate-spin text-muted")}
				onClick={onRemove}
				disabled={disabled}
				aria-label={`Remove ${pkg.name}`}
				className={clsx(
					"h-7 w-7 shrink-0 rounded-md border transition-all duration-150",
					removing
						? "cursor-default border-red-300/30 bg-red-500/10 text-red-400"
						: "border-red-300/40 bg-red-500/8 text-red-400/70 hover:border-red-400/50 hover:bg-red-500/15 hover:text-red-500 dark:border-red-400/20 dark:bg-red-500/10 dark:text-red-400/60 dark:hover:border-red-400/35 dark:hover:bg-red-500/18 dark:hover:text-red-400",
				)}
			/>
		</div>
	);
}

// ─── Search result row ────────────────────────────────────────────────────────
