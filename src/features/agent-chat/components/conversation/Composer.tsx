import { ArrowUp } from "iconoir-react";
import { type ReactNode, useRef, useState, useLayoutEffect } from "react";

import type { ChatSnapshot, ConversationPort, QueuedMessage } from "@/shared/lib/agents/chat/contract";
import { CaptionText } from "@/shared/typography";
import { fieldChromeClassName } from "@/shared/ui/form/FormInput";
import UiIcon from "@/shared/ui/icons/UiIcon";
import { LabelButton } from "@/shared/ui/LabelButton";

import { Action, strongButton } from "./Action";
import { useLabels } from "./labels";

function Entry({
	entry,
	port,
	disabled,
}: Readonly<{ entry: QueuedMessage; port: ConversationPort; disabled: boolean }>) {
	const l = useLabels();
	const [edit, set] = useState<string | null>(null);
	return (
		<div className="flex flex-wrap items-center gap-2 py-1.5 [&+div]:border-t [&+div]:border-border">
			{edit === null ? (
				<>
					<span className="min-w-0 flex-1 whitespace-pre-wrap leading-relaxed">{entry.text}</span>
					<LabelButton disabled={disabled} label={l.edit} onClick={() => set(entry.text)} />
					<LabelButton disabled={disabled} label={l.remove} onClick={() => port.removeQueued(entry.id)} />
				</>
			) : (
				<>
					<textarea
						className={fieldChromeClassName("default", "sm") + " w-full"}
						aria-label={l.edit}
						value={edit}
						onChange={(e) => set(e.target.value)}
					/>
					<LabelButton label={l.cancel} onClick={() => set(null)} />
					<LabelButton
						label={l.save}
						disabled={disabled || !edit.trim()}
						onClick={() => {
							port.editQueued(entry.id, edit);
							set(null);
						}}
					/>
				</>
			)}
		</div>
	);
}
export function Composer({
	snapshot: s,
	controls,
	identity,
	canStop,
	placeholder,
	queueBlocked,
	port,
	draft,
	onDraftChange,
	blocked,
}: Readonly<{
	snapshot: ChatSnapshot;
	controls: ReactNode;
	identity?: string;
	canStop?: boolean;
	placeholder: string;
	queueBlocked: boolean;
	port: ConversationPort;
	draft: string;
	onDraftChange: (text: string) => void;
	blocked: boolean;
}>) {
	const l = useLabels();
	const input = useRef<HTMLTextAreaElement>(null);
	const current = useRef(draft);
	const [wide, setWide] = useState(false);
	useLayoutEffect(() => {
		if (!input.current || typeof ResizeObserver === "undefined") return;
		const pane = input.current.closest("section");
		if (!pane) return;
		const observer = new ResizeObserver(([entry]) => setWide(entry.contentRect.width >= 600));
		observer.observe(pane);
		return () => observer.disconnect();
	}, []);
	const [sending, set] = useState(false);
	const [notice, show] = useState("");
	useLayoutEffect(() => {
		current.current = draft;
		const el = input.current;
		if (el) {
			el.style.height = "auto";
			el.style.height = el.scrollHeight + 2 + "px";
		}
	}, [draft]);
	const enabled = !blocked && !s.hold && (s.state === "idle" || s.state === "working");
	const disabled = !enabled || sending || !draft.trim();
	const noticeOver =
		(notice === l.queued && !s.queue.length) ||
		(notice === l.sending && !s.items.some((item) => item.kind === "message" && item.delivery === "sending"));
	const shownNotice = noticeOver ? "" : notice;
	async function send() {
		if (disabled) return;
		set(true);
		show("");
		try {
			const delivery = await port.send(draft);
			const queued = delivery === "rejected" && port.snapshot().queue.some((entry) => entry.text === draft);
			if (delivery !== "unknown" && (delivery !== "rejected" || queued) && current.current.startsWith(draft))
				onDraftChange(current.current.slice(draft.length));
			show(delivery === "unknown" ? l.uncertain : l[queued ? "queued" : delivery]);
		} catch {
			show(l.rejected);
		} finally {
			set(false);
		}
	}
	return (
		<>
			<div className="rounded-xl border border-border bg-soft/50 focus-within:border-accent/60 focus-within:ring-2 focus-within:ring-accentSoft">
				{!!s.queue.length && (
					<details
						className="group/queue border-b border-border px-3 py-1.5 text-xs"
						open={wide || s.queuePaused || undefined}
					>
						<summary className="flex min-h-6 any-pointer-coarse:min-h-11 cursor-pointer list-none items-center gap-1 font-medium text-muted [&::-webkit-details-marker]:hidden">
							<UiIcon name="arrow-right" className="size-3.5 group-open/queue:rotate-90" />
							{s.queuePaused ? l.paused : l.queued} · {s.queue.length}
						</summary>
						{s.queue.map((entry) => (
							<Entry key={entry.id} entry={entry} port={port} disabled={queueBlocked} />
						))}
						{s.queuePaused && (
							<LabelButton label={l.resumeQueue} disabled={!enabled} onClick={() => port.resumeQueue()} />
						)}
					</details>
				)}
				<div className="p-2">
					<textarea
						ref={input}
						rows={2}
						className={
							"block w-full p-2 bg-transparent text-sm leading-relaxed outline-none resize-none max-h-[min(25cqh,12rem)]"
						}
						placeholder={placeholder}
						aria-label={l.ask}
						value={draft}
						onChange={(e) => {
							show("");
							onDraftChange(e.target.value);
						}}
						onKeyDown={(e) => {
							if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return;
							e.preventDefault();
							if (!e.repeat) void send();
						}}
					/>
					<div className="mt-2 flex flex-wrap items-center gap-2 pl-2 text-xs text-muted [&>button]:h-8 [&>[role=status]]:order-first [&>[role=status]]:basis-full [&>[role=status]]:empty:hidden">
						<span className="mr-auto min-w-0 flex-1 truncate" title={identity}>
							{identity}
						</span>
						{s.state === "working" && (draft.trim() || !canStop) && (
							<LabelButton
								variant="accent"
								className={strongButton}
								label={l.queue}
								disabled={disabled}
								onClick={send}
							/>
						)}
						{controls}
						{s.state !== "working" && !canStop && (
							<Action className={strongButton} label={l.send} disabled={disabled} onClick={send}>
								<ArrowUp aria-hidden="true" className="size-5" />
							</Action>
						)}
					</div>
				</div>
			</div>
			{!shownNotice && <CaptionText className="mt-2 px-2">{l.hint}</CaptionText>}
			<div
				role="status"
				className={
					"mt-2 px-2 text-xs empty:hidden " +
					(shownNotice === l.rejected ? "text-error" : shownNotice === l.uncertain ? "text-warning" : "text-muted")
				}
			>
				{shownNotice}
			</div>
		</>
	);
}
