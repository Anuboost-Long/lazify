import { Fragment, type Dispatch } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import UiIcon from "@/shared/ui/icons/UiIcon";

import type { AtlasIndex } from "../lib/atlas-graph";
import type { AtlasAction, AtlasView } from "../lib/atlas-navigation";
import { virtualItemOf } from "../lib/blueprint-model";
import { scopeName } from "../lib/floor-title";

const T = translation.CodeAtlas;

const crumbClass =
	"truncate rounded-sm px-1 text-xs text-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent";

/** Where you are, every level of it a way back. */
export function AtlasStatusBar({
	index,
	view,
	dispatch,
}: Readonly<{ index: AtlasIndex; view: AtlasView; dispatch: Dispatch<AtlasAction> }>) {
	const { t } = useTranslation();
	// The open scope and every scope above it, outermost first: folders, and virtual groups the user entered.
	const projectName = index.graph.project.name;
	const folders: { id: string; name: string }[] = [];
	for (let id: string | null | undefined = view.sceneId; id;) {
		const group = virtualItemOf(index, id);
		const node = index.node(id);
		folders.unshift({ id, name: scopeName(index, id, projectName, t) });
		id = group ? group.parentScopeId : node?.parentId;
	}
	const file = view.selectedId ? index.fileOf(view.selectedId) : undefined;
	const steps = view.journeyId ? index.journeySteps(view.journeyId) : [];
	const inferred = steps.filter((step) => step.edge.confidence === "inferred").length;
	const journey = index.graph.journeys.find((candidate) => candidate.id === view.journeyId);

	return (
		<footer className="flex h-8 shrink-0 items-center gap-3 rounded-lg border border-border bg-soft px-3">
			<nav aria-label={t(T.Breadcrumbs)} className="flex min-w-0 items-center gap-1">
				<button type="button" onClick={() => dispatch({ type: "world" })} className={crumbClass}>
					{t(T.World)}
				</button>
				{folders.map((folder) => (
					<Fragment key={folder.id}>
						<UiIcon name="arrow-right" className="h-3 w-3 shrink-0 text-muted" />
						<button type="button" onClick={() => dispatch({ type: "open", id: folder.id })} className={crumbClass}>
							{folder.name}
						</button>
					</Fragment>
				))}
				{file ? (
					<>
						<UiIcon name="arrow-right" className="h-3 w-3 shrink-0 text-muted" />
						<span className="truncate px-1 font-mono text-xs text-text">{file.name}</span>
					</>
				) : null}
				{journey ? (
					<>
						<UiIcon name="arrow-right" className="h-3 w-3 shrink-0 text-muted" />
						<span className="truncate px-1 font-mono text-xs text-fuchsia-400">{journey.title}</span>
					</>
				) : null}
			</nav>
			<span className="ml-auto shrink-0 text-[11px] text-muted">
				{journey
					? t(T.HopsSummary, { verified: steps.length - inferred, inferred })
					: index.graph.project.simulated && t(T.SampleData)}
			</span>
		</footer>
	);
}
