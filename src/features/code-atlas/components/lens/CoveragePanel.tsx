import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";

import type { AnalysisLevel, AtlasProject } from "../../lib/atlas-graph";

const T = translation.CodeAtlas;

const LEVEL_LABELS: Record<AnalysisLevel, string> = {
	calls: T.CoverageLevelCalls,
	routes: T.CoverageLevelRoutes,
	screens: T.CoverageLevelScreens,
	imports: T.CoverageLevelImports,
	none: T.CoverageLevelNone,
};

interface CoveragePanelProps {
	projects: AtlasProject[];
	warnings: string[];
	/** Open from the start: where nothing was analyzed, the panel is the whole answer. */
	expanded?: boolean;
}

/** What was found and how deeply each app was read, so a short list is never mistaken for a short project. */
export function CoveragePanel({ projects, warnings, expanded = false }: Readonly<CoveragePanelProps>) {
	const { t } = useTranslation();
	if (projects.length === 0) return null;
	const names = projects.map((project) => `${project.name} · ${project.framework ?? project.language}`).join("   ");

	return (
		<details open={expanded || undefined} className="shrink-0 rounded-xl border border-border bg-soft text-xs">
			<summary className="flex cursor-pointer items-baseline gap-3 px-4 py-2 focus-visible:outline-2 focus-visible:outline-accent">
				<span className="font-semibold text-text">{t(T.CoverageTitle)}</span>
				<span className="truncate text-muted">{names}</span>
			</summary>
			<ul className="divide-y divide-border border-t border-border">
				{projects.map((project) => (
					<li key={project.id} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 px-4 py-2">
						<span className="font-semibold text-text">{project.name}</span>
						<span className="font-mono text-[11px] text-muted">{project.dir}</span>
						<span className="text-muted">{project.framework ?? project.language}</span>
						<span className="text-text">{t(LEVEL_LABELS[project.analysis])}</span>
						{project.unfollowedCalls ? (
							<span className="text-muted">{t(T.CoverageUnfollowed, { count: project.unfollowedCalls })}</span>
						) : null}
						{project.kind === "unclassified" ? (
							<span className="text-warning">
								{t(T.CoverageUnclassified, { missing: project.missingEvidence ?? "" })}
							</span>
						) : null}
					</li>
				))}
				{warnings.map((warning) => (
					<li key={warning} className="px-4 py-2 text-warning">
						{warning}
					</li>
				))}
			</ul>
		</details>
	);
}
