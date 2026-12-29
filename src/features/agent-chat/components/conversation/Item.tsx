import { memo, useState, useEffect, type ReactNode } from "react";

import type { ChatItem, ToolStatus } from "@/shared/lib/agents/chat/contract";
import { DiffView } from "@/shared/ui/code/diff/DiffView";
import UiIcon from "@/shared/ui/icons/UiIcon";
import { LabelButton } from "@/shared/ui/LabelButton";
import { getFileVisual } from "@/shared/ui/project-tree/core/project-tree-visuals";

import { useLabels } from "./labels";
import { Copy, Markdown } from "./Markdown";

export function Disclosure({
	title,
	trailing,
	group,
	status,
	children,
	match,
}: Readonly<{
	title: ReactNode;
	trailing?: ReactNode;
	group?: boolean;
	status?: ToolStatus;
	children: ReactNode;
	match: boolean;
}>) {
	const l = useLabels();
	const [open, set] = useState(status === "failed" || match);
	useEffect(() => {
		if (match || status === "failed") set(true);
	}, [status, match]);
	return (
		<details open={open} onToggle={(e) => set(e.currentTarget.open)} className="min-w-0 text-[13px] py-0.5">
			<summary
				aria-expanded={open}
				className={
					"flex min-h-6 any-pointer-coarse:min-h-11 cursor-pointer list-none items-center gap-1.5 [&::-webkit-details-marker]:hidden " +
					(status === "failed" ? "text-error" : "text-muted hover:text-text")
				}
			>
				<UiIcon name="arrow-right" className={"size-3.5 shrink-0 " + (open ? "rotate-90" : "")} />
				<span className="min-w-0 truncate leading-relaxed">{title}</span>
				{status && status !== "done" && status !== "unknown" && (
					<span
						className={
							status === "failed"
								? "text-error"
								: status === "running"
									? "shrink-0 text-accent motion-safe:animate-pulse"
									: "text-warning"
						}
					>
						{" "}
						· {status === "waiting" ? l.toolWaiting : l[status]}
					</span>
				)}
				{trailing && <span className="ml-auto shrink-0 text-xs tabular-nums">{trailing}</span>}
			</summary>
			{open && (
				<div
					className={group ? "mt-1 pl-4 space-y-1" : "my-2 space-y-2 rounded-xl border border-border bg-soft/50 p-3"}
				>
					{children}
				</div>
			)}
		</details>
	);
}
export const Item = memo(function Item({
	item: i,
	showAgent,
	agent,
	onOpenFile,
	match,
}: Readonly<{
	item: Exclude<ChatItem, { kind: "request" }>;
	agent: string;
	showAgent?: boolean;
	onOpenFile: (path: string) => void;
	match: boolean;
}>) {
	const l = useLabels();
	switch (i.kind) {
		case "message": {
			const user = i.role === "user";
			const speaker = user ? l.you : agent;
			return (
				<article aria-label={speaker} className={"group/message " + (user ? "ml-auto w-fit max-w-3/4" : "")}>
					{showAgent && <strong className="mb-1 block text-xs">{speaker}</strong>}
					<div className={user ? "whitespace-pre-wrap leading-[1.65] rounded-xl bg-soft px-4 py-2.5" : undefined}>
						{user ? i.text : <Markdown text={i.text} />}
						{i.attachments?.map((a, j) => (
							<div key={j} className="text-xs text-muted">
								{a}
							</div>
						))}
					</div>
					<div className={"mt-1 flex flex-wrap items-center gap-2 text-xs text-muted " + (user ? "justify-end" : "")}>
						{i.delivery && i.delivery !== "accepted" && (
							<span>{i.delivery === "unknown" ? l.uncertain : l[i.delivery]}</span>
						)}
						<span className="flex items-center pointer-fine:opacity-0 group-hover/message:opacity-100! group-focus-within/message:opacity-100! any-pointer-coarse:opacity-100!">
							<Copy text={i.text} />
						</span>
						{user && i.at != null && (
							<time>{new Date(i.at).toLocaleTimeString(l.locale, { hour: "2-digit", minute: "2-digit" })}</time>
						)}
					</div>
				</article>
			);
		}
		case "reasoning":
			return (
				<Disclosure
					title={
						<>
							<UiIcon name="sparks" className="mr-1 inline size-4" />
							{l.reasoning}
						</>
					}
					match={match}
				>
					{i.text ? <Markdown text={i.text} /> : l.missing}
				</Disclosure>
			);
		case "tool": {
			const { tool: t, output } = i;
			const icons = {
				command: "terminal",
				read: "page",
				search: "search",
				web: "globe",
				mcp: "network",
				subagent: "sparks",
				other: "tools",
			} as const;
			const name = t.name
				.replace(/^mcp__/, "")
				.replace("__", ": ")
				.replaceAll("_", " ");
			const target = t.target === t.name ? "" : t.target;
			return (
				<Disclosure
					match={match}
					title={
						<span className="flex items-baseline gap-1">
							<span className="min-w-0 truncate">
								<UiIcon name={icons[t.kind]} className="mr-1 inline size-4" />{" "}
								{t.kind === "other" ? l.otherTool : l[t.kind]} {t.kind === "mcp" && name}{" "}
								<code className={i.status === "failed" ? undefined : "text-text"} title={target}>
									{target}
								</code>
							</span>
							{t.exitCode != null && (
								<span className="shrink-0 text-xs tabular-nums">{" · " + l.exit + " " + t.exitCode}</span>
							)}
						</span>
					}
					trailing={
						t.durationMs != null &&
						new Intl.NumberFormat(l.locale, { maximumFractionDigits: 2 }).format(t.durationMs / 1000) + " s"
					}
					status={i.status}
				>
					<div className="flex flex-wrap items-center gap-2">
						<code className="min-w-0 flex-1 whitespace-pre-wrap">{t.input ?? target}</code>
						<Copy text={t.input ?? target} />
						{t.kind === "read" && t.target && <LabelButton label={l.open} onClick={() => onOpenFile(t.target)} />}
					</div>
					{output ? (
						<>
							<pre tabIndex={0} className="max-h-72 overflow-auto border-t border-border pt-2 font-mono text-[13px]/5">
								{output}
							</pre>
							<Copy text={output} />
						</>
					) : (
						l.missing
					)}
				</Disclosure>
			);
		}
		case "file-change":
			return (
				<>
					{i.files.map((f) => {
						const split = Math.max(f.path.lastIndexOf("/"), f.path.lastIndexOf("\\")) + 1;
						const name = f.path.slice(split);
						const visual = getFileVisual(name);
						return (
							<Disclosure
								key={f.path}
								trailing={
									<>
										<span className={f.added ? "text-success" : "text-muted"}>+{f.added}</span>{" "}
										<span className={f.removed ? "text-error" : "text-muted"}>−{f.removed}</span>
									</>
								}
								match={match}
								status={i.status}
								title={
									<>
										<UiIcon name={visual.icon} className={"mr-1 inline size-4 " + visual.color} /> {l[f.kind]}{" "}
										<code className={i.status === "failed" ? undefined : "text-text"} title={f.path}>
											{name}
										</code>{" "}
										<span className="text-xs text-muted" title={f.path}>
											{f.path.slice(0, split)}
										</span>
									</>
								}
							>
								<div className="flex items-center gap-2">
									{f.kind !== "deleted" && <LabelButton label={l.open} onClick={() => onOpenFile(f.path)} />}
									{f.diff && <Copy text={f.diff} />}
									{f.truncated && l.truncated}
								</div>
								{!f.diff ? (
									l.missing
								) : !/^@@ /m.test(f.diff) || f.diff.split("\n").length > 3000 ? (
									<pre className="max-h-80 overflow-auto" tabIndex={0}>
										{f.diff}
									</pre>
								) : (
									<div className="h-64 overflow-auto">
										<DiffView diff={f.diff} fileName={f.path} mode="unified" showHunkHeaders />
									</div>
								)}
							</Disclosure>
						);
					})}
				</>
			);
		case "plan":
			return (
				<Disclosure
					match={match}
					title={
						l.plan + " · " + i.steps.filter((s) => s.status === "done").length + "/" + i.steps.length + " " + l.done
					}
				>
					<ol>
						{i.steps.map((s, j) => (
							<li key={j} className={s.status === "active" ? "text-accent" : "text-muted"}>
								{l[s.status]} · {s.text}
							</li>
						))}
					</ol>
				</Disclosure>
			);
		case "marker":
			return (
				<div className={"border-t border-border pt-2 text-xs " + (i.marker === "error" ? "text-error" : "text-muted")}>
					{l[i.marker]} {i.text}
				</div>
			);
		case "unsupported":
			return (
				<div className="text-xs text-muted">
					{l.unsupported} · {i.label}
				</div>
			);
	}
});
