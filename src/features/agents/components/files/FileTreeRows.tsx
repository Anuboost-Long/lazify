import clsx from "clsx";
import { type ReactNode } from "react";

import type { ImportedProjectIndexNode } from "@/shared/types/lazify";
import { SmallText } from "@/shared/typography";

import { type AgentFileMatch } from "../../hooks/use-agent-files";

export function findByAbsolutePath(
	nodes: ImportedProjectIndexNode[],
	absolutePath: string,
): ImportedProjectIndexNode | null {
	for (const node of nodes) {
		if (node.absolutePath === absolutePath) return node;

		const nested = findByAbsolutePath(node.children, absolutePath);
		if (nested) return nested;
	}

	return null;
}

export function PanelMessage({ children }: Readonly<{ children: ReactNode }>) {
	return <SmallText className="text-muted! px-1.5 py-2">{children}</SmallText>;
}

export function MatchRow({
	match,
	onOpen,
	onOpenMenu,
}: Readonly<{
	match: AgentFileMatch;
	onOpen: (node: ImportedProjectIndexNode) => void;
	onOpenMenu: (event: React.MouseEvent, node: ImportedProjectIndexNode) => void;
}>) {
	return (
		<button
			type="button"
			onClick={() => onOpen(match.node)}
			onContextMenu={(event) => {
				event.preventDefault();
				onOpenMenu(event, match.node);
			}}
			title={match.node.relativePath}
			className={clsx(
				"flex w-full items-center min-h-8 gap-1.5 px-1.5 py-1.5 text-left pointer-coarse:min-h-11 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent",
				"transition-colors hover:bg-text/6",
			)}
		>
			<span className="min-w-0 flex-1 truncate">
				<SmallText as="span" className="text-text! block truncate font-medium">
					{match.node.name}
				</SmallText>
				{match.directory ? (
					<SmallText as="span" className="text-muted! block truncate">
						{match.directory}
					</SmallText>
				) : null}
			</span>
		</button>
	);
}
