import clsx from "clsx";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";

import {
	COMPONENT_LIMIT,
	type CallRow,
	type ComponentNode,
	type ScreenFoundation as Foundation,
} from "../../lib/lens-model";
import { Chevron } from "./Chevron";
import { DetailHeader, DetailSection } from "./DetailSection";
import { ConfidenceTag, SourceLink } from "./SourceLink";

const T = translation.CodeAtlas;

interface ScreenFoundationProps {
	foundation: Foundation;
	onOpenSource: (path: string, line: number) => void;
}

type OpenSource = ScreenFoundationProps["onOpenSource"];

const folderOf = (path: string) => path.slice(0, path.lastIndexOf("/") + 1);

const nestedCount = (node: ComponentNode): number =>
	node.children.reduce((total, child) => total + 1 + nestedCount(child), 0);

interface ComponentTreeProps {
	nodes: ComponentNode[];
	/** Components under the screen's own folder read in full strength; shared ones step back. */
	ownFolder: string;
	depth: number;
	onOpenSource: OpenSource;
}

function ComponentTree({ nodes, ownFolder, depth, onOpenSource }: Readonly<ComponentTreeProps>) {
	return (
		<ul className="flex flex-col">
			{nodes.map((node) => {
				const row = (
					<>
						<span
							className={clsx(
								"min-w-0 flex-1 truncate font-mono text-xs",
								node.at.path.startsWith(ownFolder) ? "text-text" : "text-muted",
							)}
						>
							{node.name}
						</span>
						<SourceLink at={node.at} onOpen={onOpenSource} short />
					</>
				);
				if (node.children.length === 0)
					return (
						<li key={node.id} className="flex items-baseline gap-2 py-1 pl-4">
							{row}
						</li>
					);
				return (
					<li key={node.id}>
						<details open={depth === 0} className="group">
							<summary className="flex cursor-pointer items-baseline gap-2 py-1 focus-visible:outline-2 focus-visible:outline-accent">
								<Chevron />
								{row}
								<span className="shrink-0 tabular-nums text-[10px] text-muted">{nestedCount(node)}</span>
							</summary>
							<div className="ml-1.5 border-l border-border pl-2">
								<ComponentTree
									nodes={node.children}
									ownFolder={ownFolder}
									depth={depth + 1}
									onOpenSource={onOpenSource}
								/>
							</div>
						</details>
					</li>
				);
			})}
		</ul>
	);
}

function CallLine({ call, onOpenSource }: Readonly<{ call: CallRow; onOpenSource: OpenSource }>) {
	const { t } = useTranslation();
	const { method, path } = call.request;
	return (
		<li className="py-1.5">
			<div className="flex items-baseline gap-2">
				<span className="w-12 shrink-0 font-mono text-[10px] font-semibold text-accent">{method ?? "?"}</span>
				<span className="min-w-0 flex-1 truncate font-mono text-xs text-text">{path ?? t(T.PathUnknown)}</span>
				<SourceLink at={call.at} onOpen={onOpenSource} short />
			</div>
			{call.via.length ? (
				<p className="mt-0.5 pl-14 text-[11px] text-muted">{t(T.ViaChain, { chain: call.via.join(" → ") })}</p>
			) : null}
		</li>
	);
}

/** What a screen is made of and does: its components, the events it handles, the requests it reaches, the files involved. */
export function ScreenFoundation({ foundation, onOpenSource }: Readonly<ScreenFoundationProps>) {
	const { t } = useTranslation();
	const { screen } = foundation;

	return (
		<div className="flex max-w-xl flex-col">
			<DetailHeader title={screen.name}>
				<div className="mt-1 flex flex-wrap items-center gap-2">
					<SourceLink at={screen.at} onOpen={onOpenSource} />
					<ConfidenceTag confidence={screen.confidence} />
				</div>
				{screen.summary ? <p className="mt-1 text-xs text-muted">{screen.summary}</p> : null}
			</DetailHeader>

			<DetailSection title={t(T.SectionComponents)} count={foundation.components.length} empty={t(T.NoneComponents)}>
				<ComponentTree
					nodes={foundation.components}
					ownFolder={folderOf(screen.at.path)}
					depth={0}
					onOpenSource={onOpenSource}
				/>
				{foundation.truncated ? (
					<p className="mt-1.5 text-[11px] text-muted">{t(T.ComponentsTruncated, { count: COMPONENT_LIMIT })}</p>
				) : null}
			</DetailSection>

			<DetailSection title={t(T.SectionActions)} count={foundation.actions.length} empty={t(T.NoneActions)}>
				<ul className="flex flex-col">
					{foundation.actions.map((action) => (
						<li key={`${action.id}:${action.at.line}`} className="flex items-baseline gap-2 py-1">
							<span className="min-w-0 flex-1 truncate text-xs">
								<span className="font-mono text-text">{action.name}</span>
								<span className="text-muted"> · {action.owner}</span>
							</span>
							{action.calls ? (
								<span className="shrink-0 tabular-nums text-[11px] text-muted">
									{t(T.CallsCount, { count: action.calls })}
								</span>
							) : null}
							<SourceLink at={action.at} onOpen={onOpenSource} short />
						</li>
					))}
				</ul>
			</DetailSection>

			<DetailSection title={t(T.SectionApiCalls)} count={foundation.calls.length} empty={t(T.NoneCalls)}>
				<ul className="flex flex-col">
					{foundation.calls.map((call) => (
						<CallLine key={call.id} call={call} onOpenSource={onOpenSource} />
					))}
				</ul>
			</DetailSection>

			<DetailSection title={t(T.SectionFiles)} count={foundation.files.length} empty="" folded>
				<ul className="flex flex-col">
					{foundation.files.map((file) => (
						<li key={file}>
							<SourceLink at={{ path: file, line: 1 }} onOpen={onOpenSource} />
						</li>
					))}
				</ul>
			</DetailSection>
		</div>
	);
}
