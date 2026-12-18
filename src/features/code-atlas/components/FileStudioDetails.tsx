import clsx from "clsx";
import { useState, type Dispatch } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { CodeSurface } from "@/shared/ui/code/CodeSurface";
import UiIcon from "@/shared/ui/icons/UiIcon";
import { BaseModal } from "@/shared/ui/modal/BaseModal";
import { SegmentedTabs } from "@/shared/ui/SegmentedTabs";

import type { FileStudio } from "../hooks/use-file-studio";
import type { AtlasAction } from "../lib/atlas-navigation";
import type { StructureId } from "../lib/file-structure";
import { STRUCTURE_TITLES } from "./FileStudioSidebar";
import { EndpointChain } from "./lens/EndpointChain";

const T = translation.CodeAtlas;

const PURPOSES: Record<StructureId, string> = {
	imports: T.PurposeImports,
	types: T.PurposeTypes,
	constants: T.PurposeConstants,
	state: T.PurposeState,
	hooks: T.PurposeHooks,
	functions: T.PurposeFunctions,
	effects: T.PurposeEffects,
	components: T.PurposeComponents,
	exports: T.PurposeExports,
};

type DetailsTab = "details" | "usage" | "code";

const VISIBLE_ITEMS = 8;
const PREVIEW_BEFORE = 2;
const PREVIEW_AFTER = 7;

function CodePreview({ studio, line }: Readonly<{ studio: FileStudio; line: number }>) {
	const { t } = useTranslation();
	const { text } = studio;
	if (text.status !== "ready") {
		const message = {
			loading: T.ReadingFile,
			blocked: T.FileBlocked,
			failed: T.FileUnreadable,
			unavailable: T.FromScan,
		}[text.status];
		return <p className="rounded-lg border border-border p-3 text-xs text-muted">{t(message)}</p>;
	}
	const lines = text.text.split("\n");
	const first = Math.max(1, line - PREVIEW_BEFORE);
	const shown = lines.slice(first - 1, line + PREVIEW_AFTER);
	return (
		<pre className="overflow-x-auto rounded-lg border border-border bg-bg p-2 font-mono text-[11px] leading-relaxed text-text">
			{shown.map((content, at) => {
				const number = first + at;
				return (
					<div key={number} className={clsx("flex gap-3", number === line && "bg-accent/12")}>
						<span className="w-8 shrink-0 select-none text-right tabular-nums text-muted">{number}</span>
						<code className="whitespace-pre">{content}</code>
					</div>
				);
			})}
		</pre>
	);
}

function UsageList({ studio, dispatch }: Readonly<{ studio: FileStudio; dispatch: Dispatch<AtlasAction> }>) {
	const { t } = useTranslation();
	if (!studio.usedBy.length) return <p className="text-xs text-muted">{t(T.NotImported)}</p>;
	return (
		<ul className="flex flex-col gap-0.5">
			{studio.usedBy.map((user) => (
				<li key={user.id}>
					<button
						type="button"
						onClick={() => dispatch({ type: "open", id: user.id })}
						className="flex w-full min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-text hover:bg-text/5 focus-visible:outline-2 focus-visible:outline-accent"
					>
						<UiIcon name="page" className="h-3.5 w-3.5 shrink-0 text-muted" />
						<span className="flex min-w-0 flex-1 flex-col">
							<span className="truncate">{user.name}</span>
							<span className="truncate font-mono text-[10px] text-muted" title={user.path}>
								{user.path}
							</span>
						</span>
					</button>
				</li>
			))}
		</ul>
	);
}

function CodeTab({ studio }: Readonly<{ studio: FileStudio }>) {
	const { t } = useTranslation();
	const [expanded, setExpanded] = useState(false);
	const { file, text } = studio;
	if (text.status !== "ready") return <CodePreview studio={studio} line={1} />;
	return (
		<>
			<button
				type="button"
				onClick={() => setExpanded(true)}
				className="flex items-center gap-1.5 self-end rounded-md px-2 py-1 text-[11px] font-medium text-muted hover:bg-text/5 hover:text-text focus-visible:outline-2 focus-visible:outline-accent"
			>
				<UiIcon name="open-new-window" className="h-3 w-3" />
				{t(T.ExpandCode)}
			</button>
			{expanded ? null : (
				<div className="min-h-64 overflow-hidden rounded-lg border border-border">
					<CodeSurface content={text.text} fileName={file.name} variant="flush" label={file.name} />
				</div>
			)}
			{expanded ? (
				<BaseModal open onClose={() => setExpanded(false)}>
					<div className="flex h-[90vh] w-[min(1200px,94vw)] flex-col overflow-hidden rounded-xl border border-border bg-bg">
						<div className="flex items-center gap-2 border-b border-border px-3 py-2">
							<span className="min-w-0 flex-1 truncate font-mono text-xs text-text">{file.path}</span>
							<button
								type="button"
								onClick={() => setExpanded(false)}
								className="rounded-md px-2 py-1 text-[11px] font-medium text-muted hover:bg-text/5 hover:text-text focus-visible:outline-2 focus-visible:outline-accent"
							>
								{t(T.CloseCode)}
							</button>
						</div>
						<div className="min-h-0 flex-1 overflow-auto">
							<CodeSurface content={text.text} fileName={file.name} variant="flush" label={file.name} />
						</div>
					</div>
				</BaseModal>
			) : null}
		</>
	);
}

interface FileStudioDetailsProps {
	studio: FileStudio;
	dispatch: Dispatch<AtlasAction>;
	onOpenSource: (path: string, line?: number) => void;
}

/** The right panel of the studio: what the selected kind holds in this file, who uses the file, and its code. */
export function FileStudioDetails({ studio, dispatch, onOpenSource }: Readonly<FileStudioDetailsProps>) {
	const { t } = useTranslation();
	const { file, structure, category, text } = studio;
	const [tab, setTab] = useState<DetailsTab>("details");
	const [pickedLine, setPickedLine] = useState<{ category: StructureId; line: number } | null>(null);
	const [showAll, setShowAll] = useState(false);
	const [flowId, setFlowId] = useState<string | null>(null);
	const flowFunction = studio.functions.find((fn) => fn.id === flowId) ?? studio.functions[0];
	const items = category ? structure.categories[category] : [];
	const focusLine = pickedLine?.category === category ? pickedLine.line : (items[0]?.line ?? 1);
	const shownItems = showAll ? items : items.slice(0, VISIBLE_ITEMS);

	return (
		<div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
			<header className="flex flex-col gap-1">
				<h3 className="text-lg font-semibold text-text">
					{t(T.StudioSelected, { name: category ? t(STRUCTURE_TITLES[category]) : file.name })}
				</h3>
				{category ? <p className="text-xs text-muted">{t(PURPOSES[category])}</p> : null}
			</header>

			<SegmentedTabs
				active={tab}
				onSelect={setTab}
				tabs={[
					{ id: "details", label: T.TabDetails, icon: "page" },
					{ id: "usage", label: T.TabUsage, icon: "git-branch", badge: studio.usedBy.length },
					{ id: "code", label: T.TabCode, icon: "journal-page" },
				]}
			/>

			{tab === "details" ? (
				<>
					{items.length ? (
						<section className="flex flex-col gap-1">
							<h4 className="text-[11px] font-semibold uppercase tracking-wide text-muted">
								{category ? t(STRUCTURE_TITLES[category]) : ""} · {t(T.ItemsCount, { count: items.length })}
							</h4>
							<ul className="flex flex-col gap-0.5">
								{shownItems.map((item) => (
									<li key={`${item.name}:${item.line}`}>
										<button
											type="button"
											onClick={() => category && setPickedLine({ category, line: item.line })}
											aria-pressed={item.line === focusLine}
											className={clsx(
												"flex w-full min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs",
												"focus-visible:outline-2 focus-visible:outline-accent",
												item.line === focusLine ? "bg-accent/12 text-text" : "text-text hover:bg-text/5",
											)}
										>
											<span className="min-w-0 flex-1 truncate font-mono">{item.name}</span>
											{item.detail && category === "imports" ? (
												<span className="shrink-0 text-[10px] text-muted">
													{t(item.detail === "package" ? T.BlueprintPackage : T.BlueprintProject)}
												</span>
											) : null}
											{item.detail && category === "hooks" ? (
												<span className="shrink-0 text-[10px] tabular-nums text-muted">×{item.detail}</span>
											) : null}
											{item.line ? <span className="shrink-0 tabular-nums text-muted">:{item.line}</span> : null}
										</button>
									</li>
								))}
							</ul>
							{items.length > VISIBLE_ITEMS && !showAll ? (
								<button
									type="button"
									onClick={() => setShowAll(true)}
									className="self-center rounded-md px-2 py-1 text-[11px] text-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent"
								>
									{t(T.ShowAllItems, { count: items.length })}
								</button>
							) : null}
						</section>
					) : (
						<p className="text-xs text-muted">{t(T.NoItems)}</p>
					)}

					{flowFunction ? (
						<section className="flex flex-col gap-1.5">
							<h4 className="text-[11px] font-semibold uppercase tracking-wide text-muted">
								{t(STRUCTURE_TITLES.functions)} · {t(T.ItemsCount, { count: studio.functions.length })}
							</h4>
							<ul className="flex flex-col gap-0.5">
								{studio.functions.map((fn) => (
									<li key={fn.id}>
										<button
											type="button"
											onClick={() => setFlowId(fn.id)}
											aria-pressed={fn.id === flowFunction.id}
											className={clsx(
												"flex w-full min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs",
												"focus-visible:outline-2 focus-visible:outline-accent",
												fn.id === flowFunction.id ? "bg-accent/12 text-text" : "text-text hover:bg-text/5",
											)}
										>
											<span className="min-w-0 flex-1 truncate font-mono">{fn.name}</span>
											{fn.startLine ? <span className="shrink-0 tabular-nums text-muted">:{fn.startLine}</span> : null}
										</button>
									</li>
								))}
							</ul>
							<EndpointChain chain={studio.flowOf(flowFunction.id)} firstDepth={1} onOpenSource={onOpenSource} />
						</section>
					) : null}

					<section className="flex flex-col gap-1.5">
						<h4 className="text-[11px] font-semibold uppercase tracking-wide text-muted">{t(T.CodePreview)}</h4>
						<CodePreview studio={studio} line={focusLine} />
					</section>
				</>
			) : null}

			{tab === "usage" ? <UsageList studio={studio} dispatch={dispatch} /> : null}

			{tab === "code" ? <CodeTab studio={studio} /> : null}

			<button
				type="button"
				disabled={text.status === "unavailable"}
				onClick={() => onOpenSource(file.path, focusLine || undefined)}
				className="mt-auto flex w-full items-center justify-center gap-2 rounded-lg bg-accent px-3 py-2 text-xs font-semibold text-white hover:bg-accentHover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50"
			>
				<UiIcon name="open-new-window" className="h-3.5 w-3.5" />
				{t(T.OpenInCode)}
			</button>
		</div>
	);
}
