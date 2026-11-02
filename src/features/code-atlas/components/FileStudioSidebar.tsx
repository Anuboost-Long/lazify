import clsx from "clsx";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import UiIcon from "@/shared/ui/icons/UiIcon";

import type { FileStudio } from "../hooks/use-file-studio";
import type { StructureId } from "../lib/file-structure";

const T = translation.CodeAtlas;

export const STRUCTURE_TITLES: Record<StructureId, string> = {
	imports: T.StructureImports,
	types: T.StructureTypes,
	constants: T.StructureConstants,
	state: T.StructureState,
	hooks: T.StructureHooks,
	functions: T.StructureFunctions,
	effects: T.StructureEffects,
	components: T.StructureComponents,
	exports: T.StructureExports,
};

const extensionOf = (name: string) => (name.includes(".") ? name.slice(name.lastIndexOf(".") + 1).toUpperCase() : "—");

function Row({ label, value }: Readonly<{ label: string; value: string }>) {
	return (
		<div className="flex items-baseline justify-between gap-2 border-b border-border py-1.5 text-xs last:border-b-0">
			<span className="text-muted">{label}</span>
			<span className="font-medium tabular-nums text-text">{value}</span>
		</div>
	);
}

/** The open file's structure, by kind, and an overview of it: the studio's half of the explorer. */
export function FileStudioSidebar({ studio }: Readonly<{ studio: FileStudio }>) {
	const { t } = useTranslation();
	const { file, structure, present, category, lines } = studio;
	const pathText = file.path;

	return (
		<div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-2">
			<section aria-label={t(T.FileStructure)} className="flex flex-col gap-0.5">
				<h3 className="px-2 pb-1 pt-1 text-[11px] font-semibold uppercase tracking-wide text-muted">
					{t(T.FileStructure)}
				</h3>
				{present.map((id) => (
					<button
						key={id}
						type="button"
						aria-pressed={category === id}
						onClick={() => studio.selectCategory(id)}
						className={clsx(
							"flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors",
							"focus-visible:outline-2 focus-visible:outline-accent",
							category === id ? "bg-accent/12 text-text" : "text-muted hover:bg-text/5 hover:text-text",
						)}
					>
						<span className="truncate">{t(STRUCTURE_TITLES[id])}</span>
						<span className="tabular-nums">{structure.categories[id].length}</span>
					</button>
				))}
				<p className="px-2 pt-2 text-[11px] leading-relaxed text-muted">
					{t(structure.source === "text" ? T.FoundByPattern : T.FromScan)}
				</p>
			</section>

			<section aria-label={t(T.FileOverview)} className="rounded-lg border border-border p-3">
				<h3 className="pb-2 text-[11px] font-semibold uppercase tracking-wide text-muted">{t(T.FileOverview)}</h3>
				<div className="flex items-center gap-2 pb-2">
					<UiIcon name="page" className="h-4 w-4 shrink-0 text-muted" />
					<span className="min-w-0 truncate text-sm font-semibold text-text">{file.name}</span>
					<span className="shrink-0 rounded-sm bg-accent/14 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-accent">
						{extensionOf(file.name)}
					</span>
				</div>
				<p className="truncate pb-2 font-mono text-[11px] text-muted" title={pathText}>
					{pathText}
				</p>
				{lines ? <Row label={t(T.StatLines)} value={lines.toLocaleString()} /> : null}
				<Row label={t(T.TabDependencies)} value={String(studio.dependencies)} />
				<Row label={t(T.UsedBy)} value={t(T.UsedByFiles, { count: studio.usedBy.length })} />
			</section>
		</div>
	);
}
