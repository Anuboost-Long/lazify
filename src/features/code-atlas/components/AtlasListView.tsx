import clsx from "clsx";
import type { Dispatch } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";

import type { AtlasIndex } from "../lib/atlas-graph";
import { DISTRICT_STYLES } from "../lib/atlas-layout";
import type { AtlasAction, AtlasView } from "../lib/atlas-navigation";

const T = translation.CodeAtlas;

interface AtlasListViewProps {
	index: AtlasIndex;
	view: AtlasView;
	dispatch: Dispatch<AtlasAction>;
}

/** The world as plain lists, for low-spec machines, high contrast and anyone who'd rather read than fly. */
export function AtlasListView({ index, view, dispatch }: Readonly<AtlasListViewProps>) {
	const { t } = useTranslation();
	const selectedFile = view.selectedId ? index.fileOf(view.selectedId)?.id : undefined;

	return (
		<div className="h-full overflow-y-auto bg-bg p-4">
			<div className="flex flex-col gap-4">
				{index.graph.districts.map((district) => {
					const node = index.node(district.nodeId);
					const style = DISTRICT_STYLES[district.role];
					return (
						<section key={district.nodeId} className="rounded-xl border border-border bg-soft">
							<button
								type="button"
								onClick={() => dispatch({ type: "select", id: district.nodeId })}
								className="flex w-full items-baseline gap-2 px-4 py-3 text-left focus-visible:outline-2 focus-visible:outline-accent"
							>
								<span aria-hidden style={{ color: style.color }}>
									{style.icon}
								</span>
								<span className="text-sm font-semibold text-text">{node?.name}</span>
								<span className="font-mono text-[11px] text-muted">{node?.path}</span>
								<span className="ml-auto text-xs text-muted">{district.description}</span>
							</button>
							<ul className="divide-y divide-border border-t border-border">
								{index.filesIn(district.nodeId).map((file) => {
									const { incoming, outgoing } = index.edgesOf(file.id);
									return (
										<li key={file.id}>
											<button
												type="button"
												onClick={() => dispatch({ type: "open", id: file.id })}
												aria-current={selectedFile === file.id ? "true" : undefined}
												className={clsx(
													"grid w-full grid-cols-[minmax(0,14rem)_minmax(0,1fr)_auto] items-baseline gap-3 px-4 py-2 text-left",
													"focus-visible:outline-2 focus-visible:outline-accent",
													selectedFile === file.id ? "bg-accent/12" : "hover:bg-text/5",
												)}
											>
												<span className="truncate font-mono text-xs text-text">{file.name}</span>
												<span className="truncate text-xs text-muted">{file.summary}</span>
												<span className="whitespace-nowrap text-[11px] tabular-nums text-muted">
													{t(T.SymbolsCount, { count: index.children(file.id).length })} ·{" "}
													{t(T.LinksCount, { count: incoming.length + outgoing.length })}
												</span>
											</button>
										</li>
									);
								})}
							</ul>
						</section>
					);
				})}
			</div>
		</div>
	);
}
