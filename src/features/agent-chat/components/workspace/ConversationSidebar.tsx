import clsx from "clsx";
import { useEffect, useState, type ReactNode } from "react";

import type { ConversationSummary as Row } from "@/shared/lib/agents/chat/contract";
import { SearchInput } from "@/shared/ui/form/SearchInput";
import { IconButton } from "@/shared/ui/IconButton";
import UiIcon from "@/shared/ui/icons/UiIcon";
import { LabelButton } from "@/shared/ui/LabelButton";

import type { ChatSelection } from "./ChatWorkspace";
import { ConversationRow, GroupStatus, type Menu } from "./ConversationRow";
import { useLabels } from "./labels";
import type { useConversations } from "./useConversations";

export const live = (r: Row) => !!r.runId || r.status === "working" || r.status === "needs-you";

const toggleStyle =
	"flex items-center gap-2 rounded-lg px-2 py-2 text-xs font-medium text-muted hover:bg-soft aria-pressed:bg-soft aria-pressed:text-text";
function sections(rows: Row[], now: number) {
	const byGroup = new Map<string, Row[]>();
	for (const r of [...rows].sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id))) {
		const key = r.swarm ? "swarm:" + r.swarm.workspaceId : r.workerOf ? "past:" + r.workerOf : "row:" + r.id;
		const members = byGroup.get(key) ?? [];
		if (r.swarm?.role === "leader") members.unshift(r);
		else members.push(r);
		byGroup.set(key, members);
	}
	const midnight = new Date(now);
	midnight.setHours(0, 0, 0, 0);
	const today = midnight.getTime();
	const yesterday = midnight.setDate(midnight.getDate() - 1);
	const week = midnight.setDate(midnight.getDate() - 6);
	const buckets = { running: [], today: [], yesterday: [], week: [], older: [] } as Record<
		"running" | "today" | "yesterday" | "week" | "older",
		[string, Row[]][]
	>;
	for (const entry of byGroup) {
		const members = entry[1];
		const at = members.reduce((max, r) => Math.max(max, r.updatedAt), 0);
		const label = members.some(live)
			? "running"
			: at >= today
				? "today"
				: at >= yesterday
					? "yesterday"
					: at >= week
						? "week"
						: "older";
		buckets[label].push(entry);
	}
	return (Object.keys(buckets) as (keyof typeof buckets)[])
		.filter((label) => buckets[label].length)
		.map((label) => ({ label, groups: buckets[label] }));
}

export function ConversationSidebar({
	projects,
	projectPath,
	conversationId,
	narrow,
	close,
	search,
	setSearch,
	inbox,
	setInbox,
	archived,
	setArchived,
	collapsed,
	toggle,
	needs,
	lists,
	loading,
	loadMore,
	refresh,
	onSelectionChange,
	create,
	open,
	setMenu,
	busy,
	children,
}: Readonly<
	Pick<ReturnType<typeof useConversations>, "lists" | "loadMore" | "refresh"> &
		ChatSelection & {
			projects: readonly { projectPath: string; projectName: string }[];
			narrow: boolean;
			close: () => void;
			search: string;
			setSearch: (value: string) => void;
			inbox: boolean;
			setInbox: (v: boolean) => void;
			archived: boolean;
			setArchived: (v: boolean) => void;
			collapsed: Set<string>;
			toggle: (id: string) => void;
			needs: Row[];
			loading: (path: string) => boolean;
			onSelectionChange: (selection: ChatSelection) => void;
			create: (path: string) => void;
			open: (row: Row) => void;
			setMenu: (menu: Menu) => void;
			busy: boolean;
			children: ReactNode;
		}
>) {
	const l = useLabels();
	const paths = projects.map((p) => p.projectPath);
	const isActive = (r: Row) => r.projectPath === projectPath && r.id === conversationId;
	function renderRow(row: Row) {
		return (
			<ConversationRow
				key={row.id}
				row={row}
				active={isActive(row)}
				project={inbox ? projects.find((p) => p.projectPath === row.projectPath)?.projectName : undefined}
				time={relativeTime(row.updatedAt)}
				busy={busy}
				open={open}
				setMenu={setMenu}
			/>
		);
	}
	const [now, setNow] = useState(Date.now);
	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), 60_000);
		return () => clearInterval(timer);
	}, []);
	function relativeTime(at: number) {
		const minutes = Math.floor((now - at) / 60_000);
		if (minutes < 1) return l.now;
		if (minutes < 60) return minutes + l.minute;
		if (minutes < 1440) return Math.floor(minutes / 60) + l.hour;
		return Math.floor(minutes / 1440) + l.day;
	}
	return (
		<nav
			aria-label={l.conversations}
			className="flex h-full min-h-0 flex-col gap-2 bg-bg p-2 text-text [&_button:focus-visible]:outline-2 [&_button:focus-visible]:-outline-offset-2 [&_button:focus-visible]:outline-accent motion-reduce:[&_button]:transition-none"
		>
			<div className="flex items-center gap-1 px-1">
				{narrow && <IconButton icon="sidebar-collapse" title={l.back} onClick={() => close()} />}
				<span className="flex-1 text-sm font-semibold">{l.conversations}</span>
				<IconButton
					icon="plus"
					title={l.newChat}
					disabled={!paths.includes(projectPath)}
					onClick={() => create(projectPath)}
				/>
			</div>
			{!inbox && (
				<SearchInput
					label={l.search}
					value={search}
					onValueChange={setSearch}
					onKeyDown={(e) => {
						if (e.key === "Escape" && search) {
							e.preventDefault();
							e.stopPropagation();
							setSearch("");
						}
					}}
				/>
			)}
			<div className="flex items-center">
				<button
					type="button"
					className={clsx(toggleStyle, "flex-1", needs.length && "text-warning!")}
					aria-label={l["needs-you"] + " · " + needs.length}
					aria-pressed={inbox}
					onClick={() => setInbox(!inbox)}
				>
					<UiIcon name="bell" className="size-3.5" />
					{l["needs-you"]}
					<span className="ml-auto tabular-nums">{needs.length}</span>
				</button>
				{inbox && <LabelButton label={l.back} onClick={() => setInbox(false)} />}
			</div>
			<div
				className="min-h-0 flex-1 overflow-y-auto"
				onKeyDown={(e) => {
					const buttons = Array.from(e.currentTarget.querySelectorAll("button:not(:disabled)")) as HTMLButtonElement[];
					const i = buttons.indexOf(e.target as HTMLButtonElement);
					const next = (
						{ ArrowUp: i - 1, ArrowDown: i + 1, Home: 0, End: buttons.length - 1 } as Record<string, number>
					)[e.key];
					if (buttons[next]) {
						e.preventDefault();
						buttons[next].focus();
					}
				}}
			>
				{inbox && needs.map(renderRow)}
				{projects.map(({ projectName, projectPath: path }) => {
					const list = lists.get(path);
					const rows = list?.rows ?? [];
					const expanded = !!search || !collapsed.has(path);
					return (
						<section key={path}>
							{!inbox && (
								<>
									<div className="group mt-1 flex items-center gap-1 py-1 text-muted">
										<IconButton
											icon="arrow-right"
											iconClassName={expanded ? "rotate-90" : ""}
											aria-expanded={expanded}
											title={projectName}
											onClick={() => toggle(path)}
										/>
										<button
											type="button"
											title={path}
											className={clsx(
												"min-w-0 flex-1 truncate text-left text-sm font-medium",
												path === projectPath && "text-text",
											)}
											onClick={() => {
												if (!expanded) toggle(path);
												onSelectionChange({ projectPath: path, conversationId: null });
												close();
											}}
										>
											{projectName}
											{projects.some((p) => p.projectName === projectName && p.projectPath !== path) && (
												<span className="block truncate text-xs text-muted" dir="rtl">
													{path}
												</span>
											)}
										</button>
										<GroupStatus rows={rows} showCount />
										<IconButton
											className="opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 any-pointer-coarse:opacity-100"
											icon="plus"
											title={l.newChat + " · " + projectName}
											onClick={() => create(path)}
										/>
									</div>
									{expanded && (
										<>
											{sections(rows, now).map(({ label, groups }) => (
												<div key={label}>
													<p className="px-2 pt-3 pb-1 text-[11px] font-medium text-muted">{l[label]}</p>
													{groups.map(([id, members]) => {
														const swarm = members[0].swarm;
														const past = !swarm && members[0].workerOf;
														if (!swarm && !past) return renderRow(members[0]);
														const key = JSON.stringify([path, id]);
														const forced = !!search || (!!past && members.some(isActive));
														const shown = forced || (past ? collapsed.has(key) : !collapsed.has(key));
														return (
															<div key={key} className={clsx(shown && "ml-2 border-l border-border pl-1")}>
																<button
																	type="button"
																	aria-expanded={shown}
																	aria-disabled={forced}
																	className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs font-medium text-muted hover:bg-soft"
																	onClick={() => !forced && toggle(key)}
																>
																	<span className="grid size-5 shrink-0 place-items-center">
																		<UiIcon name="arrow-right" className={clsx("size-3.5", shown && "rotate-90")} />
																	</span>
																	<span className="flex-1 truncate">
																		{swarm ? (
																			swarm.name + " · " + members.length
																		) : (
																			<>
																				<span className="block truncate text-sm font-normal text-text">{past}</span>
																				<span className="text-[11px]">
																					{members.length} {members.length === 1 ? l.singleWorker : l.workers} ·{" "}
																					{relativeTime(members[0].updatedAt)}
																				</span>
																			</>
																		)}
																	</span>
																	{swarm && <GroupStatus rows={members} />}
																</button>
																{shown && members.map(renderRow)}
															</div>
														);
													})}
												</div>
											))}
											{loading(path) && (
												<p role="status" className="p-2 text-xs text-muted">
													{l.loading}
												</p>
											)}
											{list && !list.loading && !list.error && !rows.length && (
												<p className="p-2 text-xs text-muted">{l.empty}</p>
											)}
											{list?.more && (
												<LabelButton label={l.load} disabled={list.loading} onClick={() => loadMore(path)} />
											)}
										</>
									)}
								</>
							)}
							{list?.error && <LabelButton label={l.retry} onClick={refresh} />}
						</section>
					);
				})}
				{inbox && !needs.length && paths.some(loading) ? (
					<p role="status" className="p-2 text-xs text-muted">
						{l.loading}
					</p>
				) : (
					inbox && !needs.length && <p className="p-2 text-xs text-muted">{l.empty}</p>
				)}
			</div>
			{children}
			{!inbox && (
				<button type="button" className={toggleStyle} aria-pressed={archived} onClick={() => setArchived(!archived)}>
					<UiIcon name="folder" className="size-3.5" />
					{l.archived}
				</button>
			)}
		</nav>
	);
}
