import clsx from "clsx";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import UiIcon from "@/shared/ui/icons/UiIcon";

import type { AtlasIndex } from "../lib/atlas-graph";

const T = translation.CodeAtlas;

interface AtlasSearchProps {
	index: AtlasIndex;
	onOpen: (id: string) => void;
}

/** Type a name, pick with the arrows, Enter flies there. */
export function AtlasSearch({ index, onOpen }: Readonly<AtlasSearchProps>) {
	const { t } = useTranslation();
	const [query, setQuery] = useState("");
	const [active, setActive] = useState(0);
	const listId = useId();
	const matches = index.search(query);

	const choose = (id: string) => {
		onOpen(id);
		setQuery("");
		setActive(0);
	};

	return (
		<div className="relative w-72">
			<UiIcon
				name="search"
				className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted"
			/>
			<input
				type="search"
				value={query}
				aria-label={t(T.SearchLabel)}
				aria-controls={listId}
				placeholder={t(T.SearchPlaceholder)}
				onChange={(event) => {
					setQuery(event.target.value);
					setActive(0);
				}}
				onKeyDown={(event) => {
					if (event.key === "ArrowDown" || event.key === "ArrowUp") {
						event.preventDefault();
						const delta = event.key === "ArrowDown" ? 1 : -1;
						setActive((at) => (matches.length ? (at + delta + matches.length) % matches.length : 0));
					} else if (event.key === "Enter" && matches[active]) {
						choose(matches[active].id);
					} else if (event.key === "Escape") {
						setQuery("");
					}
				}}
				className={clsx(
					"h-7 w-full rounded-full border border-border bg-soft pl-8 pr-3 text-xs text-text placeholder:text-muted",
					"focus-visible:border-accent focus-visible:outline-none",
				)}
			/>
			{query.trim() ? (
				<ul
					id={listId}
					className="absolute right-0 top-9 z-40 flex w-96 flex-col gap-0.5 rounded-xl border border-border bg-soft p-1 shadow-panel"
				>
					{matches.length ? (
						matches.map((node, at) => (
							<li key={node.id}>
								<button
									type="button"
									onClick={() => choose(node.id)}
									onMouseEnter={() => setActive(at)}
									className={clsx(
										"flex w-full flex-col rounded-lg px-2.5 py-1.5 text-left",
										at === active ? "bg-accent/12" : "hover:bg-text/5",
									)}
								>
									<span className="truncate text-xs font-medium text-text">{node.name}</span>
									<span className="truncate font-mono text-[11px] text-muted">
										{node.path}
										{node.startLine ? `:${node.startLine}` : ""}
									</span>
								</button>
							</li>
						))
					) : (
						<li className="px-2.5 py-2 text-xs text-muted">{t(T.NoMatches, { query: query.trim() })}</li>
					)}
				</ul>
			) : null}
		</div>
	);
}
