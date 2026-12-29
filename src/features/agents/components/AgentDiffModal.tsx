import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { MonoText, SmallText } from "@/shared/typography";
import { DiffEditorPanel } from "@/shared/ui/code/diff/DiffEditorPanel";
import { DiffModeToggle } from "@/shared/ui/code/diff/DiffModeToggle";
import type { DiffViewMode } from "@/shared/ui/code/diff/DiffView";
import { IconButton } from "@/shared/ui/IconButton";
import { BaseModal } from "@/shared/ui/modal/BaseModal";

import { splitPath } from "../utils/paths";
import { monitorLabels } from "./monitor/monitor-labels";

interface AgentDiffModalProps {
	projectPath: string;

	filePath: string | null;
	additions: number;
	deletions: number;
	onClose: () => void;
}

export function AgentDiffModal({
	projectPath,
	filePath,
	additions,
	deletions,
	onClose,
}: Readonly<AgentDiffModalProps>) {
	const { t, i18n } = useTranslation();
	const [read, setRead] = useState<{ filePath: string; diff: string | null } | null>(null);
	const [viewMode, setViewMode] = useState<DiffViewMode>("unified");

	useEffect(() => {
		if (!filePath) {
			setRead(null);
			return;
		}

		let cancelled = false;

		void globalThis.lazify.getFileDiff(projectPath, filePath, true).then(
			(diff) => {
				if (!cancelled) setRead({ filePath, diff });
			},
			() => {
				if (!cancelled) setRead({ filePath, diff: null });
			},
		);

		return () => {
			cancelled = true;
		};
	}, [projectPath, filePath]);

	const shown = read?.filePath === filePath ? read : null;
	const { directory, name } = filePath ? splitPath(filePath) : { directory: "", name: "" };

	return (
		<BaseModal open={filePath !== null} onClose={onClose}>
			<div className="flex h-[85vh] w-[min(92vw,72rem)] flex-col overflow-hidden rounded-2xl border border-border bg-soft shadow-2xl">
				<header className="flex items-center gap-2 border-b border-border px-3 py-2">
					<span className="min-w-0">
						<SmallText as="span" className="text-text! block truncate">
							{name}
						</SmallText>
						{directory ? (
							<SmallText as="span" className="text-muted! block truncate">
								{directory}
							</SmallText>
						) : null}
					</span>

					{additions > 0 ? (
						<MonoText as="span" className="text-emerald-700! dark:text-emerald-300! shrink-0 text-[11px]">
							{`+${additions}`}
						</MonoText>
					) : null}
					{deletions > 0 ? (
						<MonoText as="span" className="text-rose-700! dark:text-rose-300! shrink-0 text-[11px]">
							{`-${deletions}`}
						</MonoText>
					) : null}

					<div className="ml-auto flex items-center gap-2">
						<DiffModeToggle value={viewMode} onChange={setViewMode} />

						<IconButton
							icon="xmark"
							aria-label={t(translation.GlobalTerm.Close)}
							onClick={onClose}
							className="text-text"
						/>
					</div>
				</header>

				<div className="min-h-0 flex-1">
					{shown?.diff === null ? (
						<p role="alert" className="px-3 py-2 text-xs text-error">
							{monitorLabels(i18n.resolvedLanguage).diffFailed}
						</p>
					) : (
						<DiffEditorPanel content={shown?.diff ?? ""} mode={viewMode} fileName={name} collapseUnchanged />
					)}
				</div>
			</div>
		</BaseModal>
	);
}
