import { ArrowDown } from "iconoir-react";
import { useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import { AgentMark } from "@/features/agent-chat/components/AgentMark";
import type {
	ChatItem,
	ConversationPort,
	ConversationSummary,
	ConversationKey,
} from "@/shared/lib/agents/chat/contract";
import { CardTitle } from "@/shared/typography";
import { SearchInput } from "@/shared/ui/form/SearchInput";
import { IconButton } from "@/shared/ui/IconButton";
import UiIcon from "@/shared/ui/icons/UiIcon";
import { LabelButton } from "@/shared/ui/LabelButton";

import { Action, strongButton } from "./Action";
import { conversationRows, isWork, summary } from "./Activity";
import { Composer } from "./Composer";
import { Disclosure, Item } from "./Item";
import { useLabels } from "./labels";
import { Request } from "./Request";

function searchable(item: ChatItem): string {
	switch (item.kind) {
		case "message":
			return [item.text, ...(item.attachments ?? [])].join(" ");
		case "reasoning":
		case "marker":
			return item.text ?? "";
		case "plan":
			return item.steps.map((step) => step.text).join(" ");
		case "unsupported":
			return item.label;
		case "tool":
			return [item.tool.name, item.tool.target, item.tool.input, item.output].join(" ");
		case "file-change":
			return item.files.map((f) => [f.path, f.diff].join(" ")).join(" ");
		case "request": {
			const request = item.request;
			switch (request.kind) {
				case "terminal":
					return "";
				case "plan":
					return request.plan;
				case "approval":
					return [
						request.title,
						request.detail,
						request.reason,
						request.folder,
						...(request.preview ?? []).flatMap((f) => [f.path, f.diff]),
					].join(" ");
				case "question":
					return request.questions
						.flatMap((q) => [q.text, ...q.options.flatMap((o) => [o.label, o.description])])
						.join(" ");
			}
		}
	}
}

type Props = Readonly<{
	conversation: ConversationSummary;
	port: ConversationPort;
	draft: string;
	onDraftChange: (text: string) => void;
	onOpenInMonitor: () => void;
	onOpenFile: (path: string) => void;
	onResume: () => void;
	onPickTranscript: (key: ConversationKey) => void;
}>;
export function Conversation(props: Props) {
	return <Session key={props.conversation.id} {...props} />;
}
function relativeTime(time: number, locale: string) {
	const seconds = (time - Date.now()) / 1000;
	const formatter = new Intl.RelativeTimeFormat(locale, { numeric: "auto", style: "short" });
	for (const [unit, size] of [
		["year", 31536000],
		["month", 2592000],
		["day", 86400],
		["hour", 3600],
		["minute", 60],
	] as const) {
		if (Math.abs(seconds) >= size) return formatter.format(Math.trunc(seconds / size), unit);
	}
	return formatter.format(0, "second");
}
const column = "mx-auto w-full max-w-[888px] px-3 @min-[600px]:px-6";
function Session({
	conversation: c,
	port,
	draft,
	onDraftChange,
	onOpenInMonitor,
	onOpenFile,
	onResume,
	onPickTranscript,
}: Props) {
	const l = useLabels();
	const store = useMemo(() => ({ subscribe: port.subscribe.bind(port), read: port.snapshot.bind(port) }), [port]);
	const s = useSyncExternalStore(store.subscribe, store.read, store.read);
	const caps = s.capabilities;
	const history = s.state === "history-only";
	const blocked =
		history ||
		!!c.candidates?.length ||
		s.state === "disconnected" ||
		s.state === "signed-out" ||
		s.hold === "session-unknown" ||
		s.hold === "not-running";
	const monitor = caps.openInMonitor ? onOpenInMonitor : undefined;
	const owner = [c.projectPath, c.agentLabel, c.accountLabel].join(" · ");
	const project = c.projectPath.split(/[\\/]/).filter(Boolean).at(-1) ?? c.projectPath;
	const scroll = useRef<HTMLDivElement>(null);
	const list = useRef<HTMLOListElement>(null);
	const follow = useRef(true);
	const [away, setAway] = useState(false);
	const [loading, load] = useState(false);
	const [error, fail] = useState(false);
	const [stopping, stop] = useState(false);
	const [query, find] = useState<string | null>(null);
	const [index, select] = useState(0);
	const search = useRef<HTMLInputElement>(null);
	const anchor = useRef<{ node: Element; top: number } | null>(null);
	const pending = useMemo(() => s.items.filter((i) => i.kind === "request" && !i.resolution), [s.items]);
	const matches = useMemo(
		() =>
			query?.trim() ? s.items.filter((i) => searchable(i).toLowerCase().includes(query.trim().toLowerCase())) : [],
		[query, s.items],
	);
	const match = matches[index % matches.length];
	function latest() {
		const el = scroll.current;
		if (el) {
			el.scrollTop = el.scrollHeight;
			follow.current = true;
			setAway(false);
		}
	}
	useLayoutEffect(() => {
		const el = scroll.current;
		if (!el) return;
		const saved = anchor.current;
		if (saved && saved.node.isConnected && (saved.node !== list.current?.firstElementChild || !loading)) {
			el.scrollTop += saved.node.getBoundingClientRect().top - saved.top;
			anchor.current = null;
		} else if (follow.current && !saved && window.getSelection()?.isCollapsed !== false) latest();
	}, [s, loading]);
	useLayoutEffect(() => {
		if (typeof ResizeObserver === "undefined") return;
		const observer = new ResizeObserver(() => {
			if (follow.current && !anchor.current && window.getSelection()?.isCollapsed !== false) latest();
		});
		observer.observe(scroll.current!);
		observer.observe(list.current!);
		return () => observer.disconnect();
	}, []);
	useLayoutEffect(() => {
		if (match) {
			follow.current = false;
			setAway(true);
			list.current?.querySelector("[data-match]")?.scrollIntoView?.({ block: "center" });
		}
	}, [match?.id]);
	async function earlier() {
		const node = list.current?.firstElementChild;
		if (node) {
			anchor.current = { node, top: node.getBoundingClientRect().top };
			follow.current = false;
		}
		load(true);
		fail(false);
		try {
			await port.loadEarlier();
		} catch {
			fail(true);
		} finally {
			load(false);
		}
	}
	function review() {
		const card = list.current?.querySelector<HTMLElement>("[data-pending]");
		card?.focus();
		card?.scrollIntoView?.({ block: "center" });
	}
	function move(step: number) {
		if (matches.length) select((index + step + matches.length) % matches.length);
	}
	const clock = useMemo(() => new Intl.DateTimeFormat(l.locale, { hour: "2-digit", minute: "2-digit" }), [l.locale]);
	const rows = useMemo(
		() => (
			<ol ref={list} className="flex flex-col gap-2">
				{conversationRows(s.items).map(({ first: i, steps, showAgent, day, connected }) => {
					const user = i.kind === "message" && i.role === "user";
					const at = i.at ?? (i.kind === "request" ? i.request.raisedAt : undefined);
					const grouped = steps && steps.length > 1;
					const found = match === i || !!steps?.some((step) => step === match);
					return (
						<li
							key={i.id}
							data-match={found ? "" : undefined}
							className={
								(connected ? "-mb-2 " : "") +
								(user || showAgent ? "mt-4 first:mt-0 " : "") +
								(i.parentId ? (isWork(i) ? "ml-5 " : "ml-4 border-l border-border pl-3 ") : "") +
								(found ? "bg-accentSoft" : "")
							}
							style={
								i.kind === "request" || found
									? undefined
									: { contentVisibility: "auto", containIntrinsicSize: "auto 48px" }
							}
						>
							{day != null && (
								<div className="mb-4 flex items-center gap-3 text-xs text-muted before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">
									{new Date(day).toLocaleDateString(l.locale, { dateStyle: "medium" })}
								</div>
							)}
							{showAgent && (
								<div className="mb-2 flex items-center gap-2">
									<AgentMark agentId={c.agentId} />
									<strong className="font-semibold">{c.agentLabel}</strong>
									{at != null && <time className="text-xs text-muted">{clock.format(at)}</time>}
								</div>
							)}
							<div
								className={
									isWork(i)
										? "ml-[34px] border-l border-border pl-3 " + (connected ? "pb-2" : "")
										: user || i.kind === "marker"
											? undefined
											: "pl-7"
								}
							>
								{i.kind === "request" ? (
									<Request
										key={i.request.id}
										request={i.request}
										resolution={i.resolution}
										incomplete={i.truncated}
										owner={owner}
										port={caps.respond && !blocked && s.driver === "structured" ? port : undefined}
										monitor={history ? undefined : monitor}
									/>
								) : grouped ? (
									<Disclosure group title={summary(steps, l)} match={found}>
										{steps.map((step) => (
											<div key={step.id} className={step === match ? "bg-accentSoft" : undefined}>
												<Item item={step} agent={c.agentLabel} onOpenFile={onOpenFile} match={step === match} />
												{step.truncated && <div className="text-xs text-warning">{l.truncated}</div>}
											</div>
										))}
									</Disclosure>
								) : (
									<Item item={i} agent={c.agentLabel} onOpenFile={onOpenFile} match={match === i} />
								)}
								{!grouped && i.truncated && <div className="text-xs text-warning">{l.truncated}</div>}
							</div>
						</li>
					);
				})}
			</ol>
		),
		[
			clock,
			c.agentId,
			s.items,
			s.driver,
			match,
			owner,
			c.agentLabel,
			caps.respond,
			blocked,
			port,
			history,
			monitor,
			onOpenFile,
			l,
		],
	);
	const first = pending[0];
	const status = c.candidates?.length
		? l["session-unknown"]
		: s.hold && !history
			? l[s.hold]
			: first?.kind === "request" && first.request.kind === "approval" && !blocked
				? l.approval
				: l[s.state];
	const empty = !s.items.length && !s.hasEarlier && s.state === "idle" && caps.send && !s.hold && !blocked;
	const badge = ["working", "waiting", "failed", "limited"].includes(s.state);
	const statusInBadge = badge && status === l[s.state];
	const canStop =
		caps.stop && !blocked && (s.state === "working" || (s.state === "waiting" && s.driver === "structured"));
	const controls = (
		<>
			<span
				role="status"
				aria-atomic="true"
				className={"mr-auto " + ((!status || statusInBadge) && s.limitResetsAt == null ? "sr-only" : "")}
			>
				<span className={statusInBadge ? "sr-only" : undefined}>{status}</span>{" "}
				{s.limitResetsAt != null && l.retry + " · " + new Date(s.limitResetsAt).toLocaleString()}
			</span>
			{!!pending.length && !history && (
				<div
					ref={(el) => {
						el?.querySelector("button")?.setAttribute("data-agent-risk", "write");
					}}
				>
					<LabelButton label={l.review + " (" + pending.length + ")"} onClick={review} />
				</div>
			)}
			{canStop && (
				<Action
					className="bg-text text-bg hover:opacity-80"
					disabled={stopping}
					label={stopping ? l.stopping : l.stop}
					onClick={async () => {
						stop(true);
						fail(false);
						try {
							await port.stop();
						} catch {
							fail(true);
						} finally {
							stop(false);
						}
					}}
				>
					<span aria-hidden="true" className="size-3 rounded-[2px] bg-current" />
				</Action>
			)}
			{caps.resume && (history || s.hold === "not-running" || (s.state === "failed" && !c.runId)) && (
				<LabelButton variant="accent" className={strongButton} label={l.resume} onClick={onResume} />
			)}
		</>
	);
	return (
		<section
			className="@container any-pointer-coarse:[&_button]:min-h-11! any-pointer-coarse:[&_button]:min-w-11! [&_button]:normal-case [&_button]:tracking-normal [&_button]:text-xs flex h-full min-h-0 min-w-0 flex-col overflow-hidden bg-bg font-body text-sm leading-[22px] text-text [overflow-wrap:anywhere] [&_:focus-visible]:outline-accent [&_:focus-visible:not(textarea)]:outline-2 [&_:focus-visible]:outline-offset-2"
			style={{ containerType: "size" }}
			onKeyDown={(e) => {
				if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "f" && !e.defaultPrevented) {
					e.preventDefault();
					find(query ?? "");
					search.current?.focus();
				}
			}}
		>
			<header className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2 @min-[600px]:px-6">
				<AgentMark agentId={c.agentId} className="size-8! [&_svg]:size-4" />
				<div className="min-w-0 flex-1">
					<div className="flex items-center gap-2">
						<div className="truncate font-semibold" title={c.projectPath + " / " + c.title}>
							{c.title}
						</div>
						{badge && (
							<span
								className={
									"max-w-1/2 truncate rounded-md px-2 py-0.5 text-[11px] leading-relaxed " +
									(s.state === "failed"
										? "bg-error/10 text-error"
										: s.state === "working"
											? away
												? "bg-accentSoft text-accent"
												: "sr-only"
											: "bg-warning/10 text-warning")
								}
							>
								{l[s.state]}
							</span>
						)}
					</div>
					<div
						className="truncate text-xs leading-relaxed text-muted"
						title={[project, c.accountLabel, s.model].filter(Boolean).join(" · ")}
					>
						{[project, c.accountLabel, s.model].filter(Boolean).join(" · ")}
					</div>
				</div>
				<IconButton icon="search" title={l.find} onClick={() => find(query === null ? "" : null)} />
				{monitor && (
					<Action label={l.monitor} onClick={monitor} className="text-muted hover:bg-soft hover:text-text">
						<UiIcon name="multi-window" className="size-4" />
					</Action>
				)}
			</header>
			{query !== null && (
				<div className={column + " flex flex-wrap items-center gap-1 py-1 text-xs"}>
					<SearchInput
						ref={search}
						autoFocus
						size="sm"
						className="min-w-24 flex-1"
						label={l.find}
						value={query}
						onValueChange={(v) => {
							find(v);
							select(0);
						}}
						onKeyDown={(e) => {
							if (e.key === "Escape") find(null);
							if (e.key === "Enter") move(e.shiftKey ? -1 : 1);
						}}
					/>
					{matches.length ? (index % matches.length) + 1 : 0}/{matches.length} {s.hasEarlier && l.loaded}
					<IconButton icon="arrow-left" title={l.previous} onClick={() => move(-1)} />
					<IconButton icon="arrow-right" title={l.next} onClick={() => move(1)} />
					<IconButton icon="xmark" title={l.close} onClick={() => find(null)} />
				</div>
			)}
			<div
				ref={scroll}
				data-agent-terminal=""
				aria-busy={loading || s.state === "starting"}
				className={empty ? "hidden" : "min-h-0 flex-1 overflow-y-auto [overflow-anchor:none] select-text"}
				onScroll={(e) => {
					const el = e.currentTarget;
					follow.current = el.scrollHeight - el.scrollTop - el.clientHeight <= 48;
					setAway(!follow.current);
				}}
			>
				<div className={column + " py-4"}>
					{s.hasEarlier && <LabelButton className="mx-auto" label={l.earlier} disabled={loading} onClick={earlier} />}
					{rows}
					{s.state === "working" && (
						<div className="mt-2 flex items-center gap-2 pl-7 text-xs text-muted">
							<span className="size-2 rounded-full bg-accent motion-safe:animate-pulse" />
							{l.working}
						</div>
					)}
				</div>
			</div>
			{away && (
				<div className="relative z-10">
					<Action
						label={l.latest}
						className="absolute bottom-2 left-1/2 -translate-x-1/2 border border-border bg-bg shadow-md hover:bg-soft"
						onClick={latest}
					>
						<ArrowDown aria-hidden="true" className="size-4" />
					</Action>
				</div>
			)}
			<footer className={column + " overflow-auto pb-3 " + (empty ? "my-auto" : "max-h-[50%]")}>
				{c.candidates?.length ? (
					<div className="flex flex-col gap-2">
						<h2 className="font-semibold">{l.pick}</h2>
						<p className="text-muted">{l.pickReason}</p>
						{c.candidates.map((k) => (
							<button
								type="button"
								key={k.accountId + k.sessionId}
								className="block w-full border-t border-border px-2 py-2 text-left hover:bg-soft"
								onClick={() => onPickTranscript({ accountId: k.accountId, agentId: k.agentId, sessionId: k.sessionId })}
							>
								<span className="block truncate font-medium" title={k.title}>
									{k.title}
								</span>
								<span className="text-xs text-muted">
									{k.accountId === c.accountId ? c.accountLabel : k.accountId} · {relativeTime(k.updatedAt, l.locale)}
								</span>
							</button>
						))}
					</div>
				) : null}
				{(error || s.problem) && (
					<div role="alert" className="mb-2 px-2 text-xs leading-relaxed text-error">
						{s.problem ?? l.failed}
					</div>
				)}
				{empty && (
					<div className="py-4">
						<CardTitle as="h2" className="mb-3">
							{l.start} · {project}
						</CardTitle>
						<div className="flex flex-wrap gap-2">
							{[l.explain, l.changes].map((prompt) => (
								<LabelButton key={prompt} label={prompt} disabled={!!draft} onClick={() => onDraftChange(prompt)} />
							))}
						</div>
					</div>
				)}
				{!c.candidates?.length &&
					(caps.send && !history ? (
						<Composer
							snapshot={s}
							controls={controls}
							identity={[c.agentLabel, c.accountLabel].join(" · ")}
							canStop={canStop}
							placeholder={empty ? l.askProject.replace("{project}", () => project) : l.ask}
							queueBlocked={blocked}
							port={port}
							draft={draft}
							onDraftChange={onDraftChange}
							blocked={blocked || !!pending.length || stopping}
						/>
					) : (
						<div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-soft/50 p-3 text-xs text-muted">
							{controls}
						</div>
					))}
			</footer>
		</section>
	);
}
