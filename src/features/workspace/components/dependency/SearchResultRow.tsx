import clsx from "clsx";
import { useTranslation } from "react-i18next";

import { workspaceLabels } from "@/features/workspace/components/labels";
import { translation } from "@/i18n/translation";
import type { NpmPackageSearchResult } from "@/shared/lib/scaffolding/npm-registry";
import { BodyText, MonoText, SmallText } from "@/shared/typography";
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
	const { i18n } = useTranslation();
	return (
		<div
			className={clsx(
				"flex min-h-12 flex-wrap items-center gap-2 border-b border-border px-3 py-2.5 last:border-b-0",
				isInstalled ? "bg-transparent" : "transition-colors hover:bg-text/3",
			)}
		>
			{/* Text content */}
			<div className="min-w-0 flex-[1_1_10rem]">
				<div className="flex flex-wrap items-center gap-2">
					<MonoText as="span" title={pkg.name} className="truncate text-[13px] font-semibold text-text">
						{pkg.name}
					</MonoText>
					<SmallText as="span" className="break-all font-mono text-xs text-muted">
						v{pkg.version}
					</SmallText>
					{pkg.publisher && (
						<SmallText as="span" className="break-all text-xs text-muted">
							{pkg.publisher}
						</SmallText>
					)}
				</div>

				{pkg.description && (
					<BodyText title={pkg.description} className="mt-1 line-clamp-2 text-xs leading-snug text-muted">
						{pkg.description}
					</BodyText>
				)}

				{pkg.keywords.length > 0 && (
					<div className="mt-1.5 flex flex-wrap gap-1">
						{pkg.keywords.slice(0, 4).map((kw) => (
							<span key={kw} className="break-all text-[11px] text-muted">
								{kw}
							</span>
						))}
					</div>
				)}
			</div>

			{/* Action buttons */}
			<div className="ml-auto flex shrink-0 flex-col items-end gap-1.5">
				{isInstalled ? (
					<SmallText as="span" className="text-xs font-bold text-accent">
						{workspaceLabels(i18n.language).installed}
					</SmallText>
				) : (
					<>
						<LabelButton
							label={translation.DependencyPane.InstallAsDep}
							variant="default"
							loading={isActioning}
							disabled={anyActioning}
							onClick={() => onInstall(false)}
						/>
						<LabelButton
							label={translation.DependencyPane.InstallAsDev}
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
