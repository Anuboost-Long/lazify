import clsx from "clsx";

import { translation } from "@/i18n/translation";
import type { NpmPackageSearchResult } from "@/shared/lib/scaffolding/npm-registry";
import { BodyText, MonoText, PillText } from "@/shared/typography";
import UiIcon from "@/shared/ui/icons/UiIcon";
import { LabelButton } from "@/shared/ui/LabelButton";

interface SearchResultRowProps {
	pkg: NpmPackageSearchResult;
	isInstalled: boolean;
	isActioning: boolean;
	anyActioning: boolean;
	onInstall: (dev: boolean) => void;
}

export function SearchResultRow({
	pkg,
	isInstalled,
	isActioning,
	anyActioning,
	onInstall,
}: Readonly<SearchResultRowProps>) {
	return (
		<div
			className={clsx(
				"relative flex items-start gap-2 border-b border-border px-3 py-2 pl-4 last:border-b-0",
				isInstalled ? "bg-accent/5" : "transition-colors hover:bg-text/3",
			)}
		>
			{/* Left rail */}
			<div
				className={clsx(
					"pointer-events-none absolute inset-y-1.5 left-0 w-0.5 rounded-r-full",
					isInstalled ? "bg-accent opacity-70" : "bg-border/40",
				)}
			/>

			<UiIcon
				name={isInstalled ? "check-circle" : "package"}
				className={clsx("mt-0.5 h-4 w-4 shrink-0", isInstalled ? "text-accent" : "text-muted")}
			/>

			{/* Text content */}
			<div className="min-w-0 flex-1">
				<div className="flex flex-wrap items-center gap-2">
					<MonoText as="span" className="text-[13px] font-semibold text-text">
						{pkg.name}
					</MonoText>
					<PillText as="span" className="text-[10px] text-muted">
						v{pkg.version}
					</PillText>
					{pkg.publisher && (
						<PillText as="span" className="text-[9px] text-muted">
							{pkg.publisher}
						</PillText>
					)}
				</div>

				{pkg.description && (
					<BodyText className="mt-1 line-clamp-1 text-[11px] leading-snug text-muted">{pkg.description}</BodyText>
				)}

				{pkg.keywords.length > 0 && (
					<div className="mt-1.5 flex flex-wrap gap-1">
						{pkg.keywords.slice(0, 4).map((kw) => (
							<span key={kw} className="text-[9px] text-muted/70">
								{kw}
							</span>
						))}
					</div>
				)}
			</div>

			{/* Action buttons */}
			<div className="flex shrink-0 flex-col items-end gap-1.5">
				{isInstalled ? (
					<PillText as="span" className="text-[9px] font-bold uppercase tracking-[0.16em] text-accent">
						installed
					</PillText>
				) : (
					<>
						<LabelButton
							label={translation.DependencyPane.InstallAsDep}
							icon="plus"
							variant="accent"
							loading={isActioning}
							disabled={anyActioning}
							onClick={() => onInstall(false)}
						/>
						<LabelButton
							label={translation.DependencyPane.InstallAsDev}
							icon="plus"
							loading={isActioning}
							disabled={anyActioning}
							onClick={() => onInstall(true)}
						/>
					</>
				)}
			</div>
		</div>
	);
}

// ─── Main pane ────────────────────────────────────────────────────────────────
