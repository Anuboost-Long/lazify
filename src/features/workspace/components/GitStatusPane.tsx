import clsx from "clsx";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { BranchSwitcher } from "@/features/workspace/components/BranchSwitcher";
import { CommitBox } from "@/features/workspace/components/git-status/CommitBox";
import { GitStatusGroup } from "@/features/workspace/components/git-status/GitStatusGroup";
import { GitStatusList } from "@/features/workspace/components/git-status/GitStatusList";
import { GitStatusTree } from "@/features/workspace/components/git-status/GitStatusTree";
import { groupEntries } from "@/features/workspace/components/git-status/group-entries";
import { RowAction } from "@/features/workspace/components/git-status/RowAction";
import { translation } from "@/i18n/translation";
import { errorMessage } from "@/platform/error-message";
import type { GitStatusEntry, ProjectGitStatusResult } from "@/shared/types/lazify";
import { BodyText, CardTitle, SmallText } from "@/shared/typography";
import UiIcon from "@/shared/ui/icons/UiIcon";
import { ConfirmModal } from "@/shared/ui/modal/ConfirmModal";
import { Tooltip } from "@/shared/ui/Tooltip";

import { PaneHeader } from "./PaneHeader";

interface GitStatusPaneProps {
	busy: boolean;
	gitStatus: ProjectGitStatusResult | null;
	loading: boolean;
	selectedPath: string | null;
	onSelect: (entry: GitStatusEntry) => void;
	projectPath: string;
	onBranchSwitched: () => void;
	/** "flush" fills a frame that already owns the border and height. */
	chrome?: "card" | "flush";
	/** False when a sidebar shell owns the header. */
	showHeader?: boolean;
	/** Extra header controls, e.g. the close button when hosted in a modal. */
	headerActions?: ReactNode;
}

/** Keyed by project, so a pending discard or a commit message never reaches another one. */
export function GitStatusPane(props: Readonly<GitStatusPaneProps>) {
	return <ProjectGitStatus key={props.projectPath} {...props} />;
}

function ProjectGitStatus({
	busy,
	gitStatus: latestStatus,
	loading,
	selectedPath,
	onSelect,
	projectPath,
	onBranchSwitched,
	chrome = "card",
	headerActions,
}: Readonly<GitStatusPaneProps>) {
	const { t } = useTranslation();
	const flush = chrome === "flush";
	// Right after a project change, the status at hand can still be the last project's.
	const gitStatus = latestStatus?.projectPath === projectPath ? latestStatus : null;
	// Git lists paths from the repository root, which can be above the project.
	const repoRoot = gitStatus?.repoRoot ?? projectPath;
	const [viewMode, setViewMode] = useState<"list" | "tree">("list");
	// Discard destroys uncommitted work, so it is the one action behind a gate.
	const [pendingDiscard, setPendingDiscard] = useState<GitStatusEntry[] | null>(null);

	const [actionError, setActionError] = useState<string | null>(null);

	const runAction = async (
		action: (paths: string[]) => Promise<{ success: boolean; message: string }>,
		entries: GitStatusEntry[],
	) => {
		if (entries.length === 0) return;

		setActionError(null);

		try {
			const result = await action(entries.map((entry) => entry.path));

			if (result.success) onBranchSwitched();
			else setActionError(result.message);
		} catch (error) {
			setActionError(errorMessage(error));
		}
	};

	const stage = (entries: GitStatusEntry[]) =>
		void runAction((paths) => globalThis.lazify.stageFiles(repoRoot, paths), entries);
	const unstage = (entries: GitStatusEntry[]) =>
		void runAction((paths) => globalThis.lazify.unstageFiles(repoRoot, paths), entries);
	const discard = (entries: GitStatusEntry[]) =>
		void runAction((paths) => globalThis.lazify.discardChanges(repoRoot, paths), entries);

	/** The list area: what is loading, what is clean, or what has changed. */
	const workingTree = (repo: ProjectGitStatusResult) => {
		if (loading) {
			return (
				<div className="flex flex-1 items-start px-3 py-3 gap-2 text-sm text-muted">
					<UiIcon name="refresh-circle" className="h-4 w-4 motion-safe:animate-spin text-accent" />
					{t(translation.GitStatus.Refreshing)}
				</div>
			);
		}

		if (!repo.hasUncommittedChanges) {
			return (
				<div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
					<CardTitle className="text-sm">{t(translation.GitStatus.TreeClean)}</CardTitle>
				</div>
			);
		}

		return (
			<div className="mt-2 min-h-0 flex-1 divide-y divide-border overflow-y-auto border-t border-border">
				{(() => {
					const groups = groupEntries(repo.entries);

					const renderEntries = (entries: GitStatusEntry[], group: "staged" | "unstaged") => {
						const shared = {
							entries,
							selectedPath,
							group,
							onSelect,
							onStage: (entry: GitStatusEntry) => stage([entry]),
							onUnstage: (entry: GitStatusEntry) => unstage([entry]),
							onDiscard: (entry: GitStatusEntry) => setPendingDiscard([entry]),
						};

						return viewMode === "list" ? <GitStatusList {...shared} /> : <GitStatusTree {...shared} />;
					};

					return (
						<>
							<GitStatusGroup
								label={t(translation.GitStatus.StagedChanges)}
								count={groups.staged.length}
								actions={
									<RowAction
										icon="arrow-left"
										label={translation.GitStatus.UnstageAll}
										onClick={() => unstage(groups.staged)}
									/>
								}
							>
								{renderEntries(groups.staged, "staged")}
							</GitStatusGroup>

							<GitStatusGroup
								label={t(translation.GitStatus.Changes)}
								count={groups.unstaged.length}
								actions={
									<RowAction
										icon="plus"
										label={translation.GitStatus.StageAll}
										onClick={() => stage(groups.unstaged)}
									/>
								}
							>
								{renderEntries(groups.unstaged, "unstaged")}
							</GitStatusGroup>
						</>
					);
				})()}
			</div>
		);
	};

	return (
		<div
			className={clsx(
				"flex flex-col overflow-hidden bg-soft/50",
				flush ? "h-full" : "h-176 rounded-xl border border-border",
			)}
		>
			{/* Header */}
			<PaneHeader icon="git-branch" title={t(translation.GitStatus.Title)}>
				{gitStatus?.isGitRepo && (
					<span
						title={t(
							gitStatus.entries.length === 1
								? translation.GitStatus.UncommittedOne
								: translation.GitStatus.UncommittedMany,
							{ count: gitStatus.entries.length },
						)}
						className="text-xs tabular-nums text-muted"
					>
						{gitStatus.entries.length}
					</span>
				)}
				{(busy || loading) && (
					<SmallText as="span" className="text-accent">
						{t(translation.GlobalTerm.Checking)}
					</SmallText>
				)}
				{/* Flat list or folder tree, the way source control views let you
            choose once a change set gets deep. */}
				<Tooltip
					content={t(viewMode === "list" ? translation.GitStatus.ViewAsTree : translation.GitStatus.ViewAsList)}
					side="top"
				>
					<button
						type="button"
						onClick={() => setViewMode((current) => (current === "list" ? "tree" : "list"))}
						aria-label={t(viewMode === "list" ? translation.GitStatus.ViewAsTree : translation.GitStatus.ViewAsList)}
						className="flex h-7 w-7 pointer-coarse:size-11 focus-visible:ring-2 focus-visible:ring-accent shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-accent/10 hover:text-accent"
					>
						<UiIcon name={viewMode === "list" ? "folder" : "menu"} className="h-3.5 w-3.5" />
					</button>
				</Tooltip>
				{headerActions}
			</PaneHeader>

			{/* Body */}
			<div className="flex min-h-0 flex-1 flex-col pt-2">
				{/* Initial load — no data yet */}
				{loading && !gitStatus && (
					<div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
						<CardTitle className="text-sm">{t(translation.GitStatus.CheckingStatus)}</CardTitle>
						<BodyText className="mt-1 text-xs text-muted">{t(translation.GitStatus.CheckingDesc)}</BodyText>
					</div>
				)}

				{/* Not a git repo */}
				{!loading && gitStatus && !gitStatus.isGitRepo && (
					<div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
						<CardTitle className="text-sm">{t(translation.GitStatus.NoRepo)}</CardTitle>
						<BodyText className="mt-1 text-xs text-muted">{t(translation.GitStatus.NoRepoDesc)}</BodyText>
					</div>
				)}

				{/* Git repo — branch info always visible, list area shows loading or entries */}
				{gitStatus?.isGitRepo && (
					<>
						{/* One row instead of two stacked boxes: the branch, switchable,
                with the repo path as its hover title. */}
						<div className="px-1">
							<BranchSwitcher
								projectPath={projectPath}
								branch={gitStatus.branch}
								branches={gitStatus.branches}
								repoRoot={gitStatus.repoRoot ?? gitStatus.projectPath}
								disabled={busy || loading}
								onSwitched={onBranchSwitched}
							/>
						</div>

						<div className="mt-2 px-1">
							<CommitBox
								projectPath={projectPath}
								branch={gitStatus.branch}
								stagedCount={groupEntries(gitStatus.entries).staged.length}
								disabled={busy || loading}
								onChanged={onBranchSwitched}
							/>
						</div>

						{actionError ? (
							<BodyText className="mt-1.5 max-h-32 shrink-0 overflow-y-auto whitespace-pre-wrap wrap-break-word px-3 text-[11px] leading-5 text-error">
								{actionError}
							</BodyText>
						) : null}

						{workingTree(gitStatus)}
					</>
				)}
			</div>

			<ConfirmModal
				open={pendingDiscard !== null}
				title={t(translation.GitStatus.DiscardTitle)}
				description={t(translation.GitStatus.DiscardDesc, {
					name: pendingDiscard?.map((entry) => entry.path).join(", ") ?? "",
				})}
				confirmLabel={t(translation.GitStatus.Discard)}
				destructive
				onConfirm={() => {
					if (pendingDiscard) discard(pendingDiscard);
					setPendingDiscard(null);
				}}
				onCancel={() => setPendingDiscard(null)}
			/>
		</div>
	);
}
