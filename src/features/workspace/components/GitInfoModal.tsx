import clsx from "clsx";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import type { GitStatusEntry, ProjectGitStatusResult } from "@/shared/types/lazify";
import { BodyText, CardTitle, MonoText, SmallText } from "@/shared/typography";
import { IconButton } from "@/shared/ui/IconButton";
import UiIcon from "@/shared/ui/icons/UiIcon";
import { BaseModal } from "@/shared/ui/modal/BaseModal";

import { workspaceLabels } from "./labels";

/**
 * Everything git knows about the project, in one sheet.
 *
 * This replaces a strip of four chips that each opened their own modal to show
 * a single value — four clicks to read four fields, and no way to see the
 * branch list or the changed files at all. Sections are separated by hairlines
 * rather than nested cards, so the sheet stays flat.
 */

interface GitInfoModalProps {
	open: boolean;
	onClose: () => void;
	gitStatus: ProjectGitStatusResult | null;
	loading: boolean;
}

function Section({ label, children }: Readonly<{ label: string; children: React.ReactNode }>) {
	return (
		<section className="border-t border-border px-6 py-5 first:border-t-0">
			<SmallText className="font-semibold mb-2 text-text">{label}</SmallText>
			{children}
		</section>
	);
}

/** A label and a value that may be a long path or URL, so it wraps. */
function Field({ label, value }: Readonly<{ label: string; value: string }>) {
	return (
		<div className="grid grid-cols-[30%_1fr] items-baseline gap-3 py-1.5">
			<BodyText className="text-xs text-muted">{label}</BodyText>
			<MonoText className="break-all text-sm text-text">{value}</MonoText>
		</div>
	);
}

function statusTone(entry: GitStatusEntry): string {
	const codes = `${entry.stagedStatus}${entry.unstagedStatus}`;

	if (codes.includes("D")) return "text-error";
	if (codes.includes("A")) return "text-success";
	if (codes.includes("R")) return "text-warning";
	if (codes.includes("?")) return "text-muted";

	return "text-warning";
}

/** The repository itself: where it lives, which branch, and what has changed. */
function RepoDetails({ gitStatus }: Readonly<{ gitStatus: ProjectGitStatusResult }>) {
	const { t, i18n } = useTranslation();
	const changeCount = gitStatus.entries.length;

	return (
		<>
			<Section label={t(translation.GitStatus.GitRepo)}>
				<Field
					label={workspaceLabels(i18n.language).remote}
					value={gitStatus.remoteUrl || t(translation.GlobalTerm.NotAvailable)}
				/>
				<Field label={t(translation.ProjectTree.ProjectContents)} value={gitStatus.repoRoot ?? gitStatus.projectPath} />
			</Section>

			<Section label={t(translation.GitStatus.CurrentBranch)}>
				<div className="flex flex-wrap items-center gap-2">
					<MonoText className="break-all font-semibold text-sm text-accent">
						{gitStatus.branch ?? t(translation.GitStatus.DetachedHead)}
					</MonoText>
					<SmallText as="span" className="text-muted">
						{t(
							gitStatus.branches.length === 1
								? translation.GitStatus.BranchCountOne
								: translation.GitStatus.BranchCountMany,
							{ count: gitStatus.branches.length },
						)}
					</SmallText>
				</div>
			</Section>

			{gitStatus.branches.length > 0 ? (
				<Section label={t(translation.GitStatus.Branches)}>
					<div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,16rem),1fr))] gap-x-5">
						{gitStatus.branches.map((branch) => (
							<MonoText
								key={branch}
								as="span"
								title={branch}
								className={clsx(
									"flex min-w-0 items-center gap-2 py-1.5 text-xs",
									branch === gitStatus.branch && "font-semibold text-accent",
								)}
							>
								<UiIcon
									name="check-circle"
									className={clsx("size-3.5 shrink-0", branch !== gitStatus.branch && "invisible")}
								/>
								<span className="truncate">{branch}</span>
							</MonoText>
						))}
					</div>
				</Section>
			) : null}

			<Section label={t(translation.GitStatus.WorkingTree)}>
				{!gitStatus.hasUncommittedChanges ? (
					<BodyText className="text-sm text-muted">{t(translation.GitStatus.TreeCleanDesc)}</BodyText>
				) : (
					<>
						<SmallText as="span" className="mb-2 inline-block text-muted">
							{t(changeCount === 1 ? translation.GitStatus.UncommittedOne : translation.GitStatus.UncommittedMany, {
								count: changeCount,
							})}
						</SmallText>

						<div className="grid divide-y divide-border">
							{gitStatus.entries.map((entry) => (
								<div
									key={`${entry.absolutePath}-${entry.stagedStatus}-${entry.unstagedStatus}`}
									className="flex items-center justify-between gap-3 py-2"
								>
									<div className="min-w-0 flex-1">
										<MonoText title={entry.path} className="truncate text-sm">
											{entry.path}
										</MonoText>
										<SmallText as="span" className="mt-0.5 text-muted">
											{entry.stagedStatus === " " ? "—" : entry.stagedStatus} {t(translation.GitStatus.Staged)}
											{" · "}
											{entry.unstagedStatus === " " ? "—" : entry.unstagedStatus} {t(translation.GitStatus.Unstaged)}
										</SmallText>
									</div>
									<SmallText as="span" className={clsx("shrink-0 px-2 py-1 text-xs font-semibold", statusTone(entry))}>
										{entry.statusLabel}
									</SmallText>
								</div>
							))}
						</div>
					</>
				)}
			</Section>
		</>
	);
}

function ModalBody({ loading, gitStatus }: Readonly<{ loading: boolean; gitStatus: ProjectGitStatusResult | null }>) {
	const { t } = useTranslation();

	if (loading && !gitStatus) {
		return (
			<div className="flex items-center gap-2 px-6 py-5 text-sm text-muted">
				<UiIcon name="refresh-circle" className="h-4 w-4 motion-safe:animate-spin text-accent" />
				{t(translation.GitStatus.CheckingStatus)}
			</div>
		);
	}

	if (!gitStatus?.isGitRepo) {
		return (
			<div className="px-6 py-5">
				<CardTitle className="text-sm">{t(translation.GitStatus.NoRepo)}</CardTitle>
				<BodyText className="mt-1 text-sm text-muted">{t(translation.GitStatus.NoRepoDesc)}</BodyText>
			</div>
		);
	}

	return <RepoDetails gitStatus={gitStatus} />;
}

export function GitInfoModal({ open, onClose, gitStatus, loading }: Readonly<GitInfoModalProps>) {
	const { t } = useTranslation();

	return (
		<BaseModal open={open} onClose={onClose} contentClassName="p-6 md:p-8">
			<div className="flex max-h-[82vh] w-[min(56rem,calc(100vw-4rem))] flex-col overflow-hidden rounded-xl border border-border bg-soft shadow-panel">
				{/* Header */}
				<div className="flex shrink-0 items-center gap-3 border-b border-border px-6 py-4">
					<div className="min-w-0 flex-1">
						<CardTitle className="truncate text-base">{t(translation.GitStatus.Title)}</CardTitle>
						{loading && gitStatus && (
							<BodyText className="text-xs text-muted">{t(translation.GitStatus.CheckingStatus)}</BodyText>
						)}
					</div>
					<IconButton
						icon="xmark"
						iconClassName="h-4 w-4"
						onClick={onClose}
						aria-label={t(translation.GlobalTerm.CloseModal)}
						className="h-9 w-9 shrink-0 rounded-md pointer-coarse:size-11 text-muted hover:border-accent hover:text-text"
					/>
				</div>

				{/* Body */}
				<div className="min-h-0 flex-1 overflow-y-auto bg-bg">
					<ModalBody loading={loading} gitStatus={gitStatus} />
				</div>
			</div>
		</BaseModal>
	);
}
