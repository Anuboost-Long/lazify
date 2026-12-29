import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

import type { ChatHost, ConversationSummary as Row } from "@/shared/lib/agents/chat/contract";
import { ContextMenu } from "@/shared/ui/ContextMenu";
import { TextInput } from "@/shared/ui/form/FormInput";
import { LabelButton } from "@/shared/ui/LabelButton";
import { BaseModal } from "@/shared/ui/modal/BaseModal";
import { ConfirmModal } from "@/shared/ui/modal/ConfirmModal";
import { SplitPane } from "@/shared/ui/split/SplitPane";

import { attention, type Menu } from "./ConversationRow";
import { ConversationSidebar, live } from "./ConversationSidebar";
import { useLabels } from "./labels";
import { useConversations } from "./useConversations";

export type ChatSelection = { projectPath: string; conversationId: string | null };
type Props = {
	projects: readonly { projectName: string; projectPath: string }[];
	host: ChatHost;
	selection: ChatSelection;
	onSelectionChange: (selection: ChatSelection) => void;
	rail: ReactNode;
	newConversation?: ReactNode;
	renderConversation: (conversation: Row) => ReactNode;
	onOpenInMonitor: (conversation: Row) => void;
	onNewConversation: (projectPath: string) => void;
};

export function ChatWorkspace({
	projects,
	host,
	selection,
	onSelectionChange,
	rail,
	newConversation,
	renderConversation,
	onOpenInMonitor,
	onNewConversation,
}: Readonly<Props>) {
	const l = useLabels();
	const root = useRef<HTMLDivElement>(null);
	const thread = useRef<HTMLDivElement>(null);
	const [width, setWidth] = useState(0);
	useLayoutEffect(() => {
		const element = root.current!;
		const measure = (w: number) => {
			if (w) setWidth(w);
		};
		measure(element.clientWidth);
		const observer = new ResizeObserver(([entry]) => measure(entry.contentRect.width));
		observer.observe(element);
		return () => observer.disconnect();
	}, []);
	const narrow = width > 0 && width < 760,
		wide = width >= 1160;
	const [overlay, setOverlay] = useState<"conversations" | "tools" | null>(null);
	const [search, setSearch] = useState("");
	const [archived, setArchived] = useState(false);
	const [inbox, setInbox] = useState(false);
	const [collapsed, setCollapsed] = useState(new Set<string>());
	const [menu, setMenu] = useState<Menu>();
	const [rename, setRename] = useState<Row>();
	const [title, setTitle] = useState("");
	const [archive, setArchive] = useState<Row>();
	const [undo, setUndo] = useState<Row>();
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState(false);
	const { projectPath, conversationId } = selection;
	const paths = projects.map((p) => p.projectPath);
	const { lists, selected, missing, loadMore, refresh } = useConversations(
		host,
		paths,
		inbox ? "" : search.trim(),
		!inbox && archived,
		inbox,
		projectPath,
		conversationId,
	);
	const loading = (path: string) => {
		const list = lists.get(path);
		return !list || (list.loading && !list.rows.length);
	};
	const all = paths.flatMap((path) => lists.get(path)?.rows ?? []);
	const needs = all.filter(attention).sort((a, b) => a.updatedAt - b.updatedAt);
	useEffect(() => {
		if (selected && selected.id !== conversationId) onSelectionChange({ projectPath, conversationId: selected.id });
	}, [selected, conversationId, projectPath, onSelectionChange]);
	useEffect(() => {
		if ((!narrow && overlay === "conversations") || (wide && overlay === "tools")) setOverlay(null);
	}, [narrow, wide, overlay]);
	const toggle = (id: string) =>
		setCollapsed((old) => {
			const next = new Set(old);
			if (next.has(id)) next.delete(id);
			else next.add(id);
			return next;
		});
	function open(row: Row) {
		setOverlay(null);
		if (row.terminalOnly) return onOpenInMonitor(row);
		onSelectionChange({ projectPath: row.projectPath, conversationId: row.id });
		thread.current?.focus();
	}
	function create(path: string) {
		setOverlay(null);
		onNewConversation(path);
	}
	async function mutate(row: Row, action: "rename" | "archive" | "restore") {
		if (!row.key || busy) return;
		setBusy(true);
		setError(false);
		try {
			if (action === "rename") {
				await host.renameConversation(row.key, title.trim());
				setRename(undefined);
			} else {
				await host.setArchived(row.key, action === "archive");
				setUndo(action === "archive" ? row : undefined);
			}
			refresh();
		} catch {
			setError(true);
		} finally {
			setBusy(false);
		}
	}
	const sidebar = (
		<ConversationSidebar
			{...{
				projects,
				projectPath,
				conversationId: newConversation == null ? conversationId : null,
				narrow,
				close: () => setOverlay(null),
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
			}}
		>
			{error && !rename && (
				<p role="alert" className="text-xs text-error">
					{l.error}
				</p>
			)}
			{undo && (
				<div role="status" className="flex items-center gap-1 text-xs">
					<span className="flex-1 truncate">
						{l.archived} · {undo.title}
					</span>
					<LabelButton label={l.undo} disabled={busy} onClick={() => mutate(undo, "restore")} />
				</div>
			)}
		</ConversationSidebar>
	);
	const target = menu?.row;
	const dialogRef = useRef<HTMLDivElement>(null);
	const dialog = (overlay === "conversations" && narrow) || (overlay === "tools" && !wide);
	useEffect(() => {
		if (!dialog) return;
		const trigger = document.activeElement;
		const frame = requestAnimationFrame(() => dialogRef.current?.querySelector<HTMLElement>("button")?.focus());
		return () => {
			cancelAnimationFrame(frame);
			if (trigger instanceof HTMLElement && document.activeElement !== thread.current) trigger.focus();
		};
	}, [dialog]);
	return (
		<div ref={root} className="flex h-full min-h-0 min-w-0 flex-1">
			{width > 0 && (
				<SplitPane
					first={narrow ? null : sidebar}
					defaultSize={wide ? 248 : 216}
					minSize={208}
					maxSize={wide ? 320 : 264}
					minOtherSize={wide && rail ? 840 : 440}
					label={l.conversations}
					className={narrow ? "[&>div:first-child]:hidden [&>[role=separator]]:hidden" : ""}
					second={
						<div className="flex h-full min-w-0">
							<div tabIndex={-1} ref={thread} className="flex min-w-0 flex-1 flex-col outline-none">
								{!wide && (narrow || rail) && (
									<div className="flex justify-between gap-2 border-b border-border p-2">
										{narrow && (
											<LabelButton
												label={l.conversations}
												icon="sidebar-expand"
												onClick={() => setOverlay("conversations")}
											/>
										)}
										{!!rail && <LabelButton label={l.tools} onClick={() => setOverlay("tools")} />}
									</div>
								)}
								{newConversation ??
									(selected && !selected.terminalOnly ? (
										renderConversation(selected)
									) : (
										<div className="m-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-soft/50 p-3 text-sm text-muted">
											{selected ? (
												<LabelButton label={l.terminal} onClick={() => onOpenInMonitor(selected)} />
											) : (
												conversationId && <span>{paths.includes(projectPath) && !missing ? l.loading : l.missing}</span>
											)}
											{paths.includes(projectPath) && (
												<LabelButton
													icon="plus"
													variant="accent"
													label={l.newChat}
													onClick={() => create(projectPath)}
												/>
											)}
										</div>
									))}
							</div>
							{wide && rail}
						</div>
					}
				/>
			)}
			{dialog && (
				<BaseModal open cancellable={!menu && !rename && !archive} onClose={() => setOverlay(null)}>
					<div
						role="dialog"
						aria-modal="true"
						ref={dialogRef}
						onKeyDown={(e) => {
							if (e.key !== "Tab") return;
							const controls = e.currentTarget.querySelectorAll<HTMLElement>(
								"button:not(:disabled),input:not(:disabled),[tabindex='0']",
							);
							const first = controls[0],
								last = controls[controls.length - 1];
							if (e.shiftKey && e.target === first) {
								e.preventDefault();
								last?.focus();
							}
							if (!e.shiftKey && e.target === last) {
								e.preventDefault();
								first?.focus();
							}
						}}
						aria-label={overlay === "conversations" ? l.conversations : l.tools}
						className="flex h-[90dvh] w-[min(100vw,440px)] flex-col overflow-hidden rounded-shell border border-border bg-bg"
					>
						{overlay === "conversations" ? (
							sidebar
						) : (
							<>
								<LabelButton label={l.back} onClick={() => setOverlay(null)} />
								{rail}
							</>
						)}
					</div>
				</BaseModal>
			)}
			{target && (
				<ContextMenu
					position={menu}
					onClose={() => setMenu(undefined)}
					items={[
						{
							key: "rename",
							label: l.rename,
							onSelect: () => {
								setTitle(target.title);
								setError(false);
								setRename(target);
							},
						},
						...(!live(target) || target.archived
							? [
									{
										key: "archive",
										label: target.archived ? l.restore : l.archive,
										onSelect: () => (target.archived ? mutate(target, "restore") : setArchive(target)),
									},
								]
							: []),
					]}
				/>
			)}
			{archive && (
				<ConfirmModal
					open
					title={l.archive}
					description={archive.title || l.untitled}
					confirmLabel={l.archive}
					onCancel={() => setArchive(undefined)}
					onConfirm={() => {
						setArchive(undefined);
						const row = all.find((r) => r.id === archive.id);
						if (row && !live(row)) void mutate(row, "archive");
						else setError(true);
					}}
				/>
			)}
			{rename && (
				<BaseModal open onClose={() => setRename(undefined)}>
					<div
						role="dialog"
						aria-label={l.rename}
						className="flex w-[min(90vw,360px)] flex-col gap-3 rounded-shell border border-border bg-soft p-4"
					>
						<TextInput
							autoFocus
							aria-label={l.rename}
							value={title}
							onChange={(e) => setTitle(e.target.value)}
							onKeyDown={(e) => {
								if (e.key === "Enter" && !e.nativeEvent.isComposing && title.trim()) void mutate(rename, "rename");
							}}
						/>
						{error && <span role="alert">{l.error}</span>}
						<div className="flex justify-end gap-2">
							<LabelButton label={l.cancel} onClick={() => setRename(undefined)} />
							<LabelButton
								label={l.save}
								variant="accent"
								disabled={!title.trim() || busy}
								onClick={() => mutate(rename, "rename")}
							/>
						</div>
					</div>
				</BaseModal>
			)}
		</div>
	);
}
