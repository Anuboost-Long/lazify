import clsx from "clsx";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { errorMessage } from "@/platform/error-message";
import type { SyncedWorkspaceProject } from "@/shared/types/lazify";
import UiIcon from "@/shared/ui/icons/UiIcon";

import { studioLabels } from "./labels";

interface CollectionEmptyStateProps {
	hasProject: boolean;
	scanning: boolean;
	scanError: string | null;
	searching: boolean;
	onSyncProject: () => Promise<SyncedWorkspaceProject | null>;
}

export function CollectionEmptyState({
	hasProject,
	scanning,
	scanError,
	searching,
	onSyncProject,
}: Readonly<CollectionEmptyStateProps>) {
	const { t, i18n } = useTranslation();
	const [syncing, setSyncing] = useState(false);
	const [syncError, setSyncError] = useState<string | null>(null);

	const syncProject = async () => {
		try {
			setSyncError(null);
			setSyncing(true);
			await onSyncProject();
		} catch (error) {
			setSyncError(errorMessage(error, t(translation.Workspace.SyncError)));
		} finally {
			setSyncing(false);
		}
	};

	if (scanning) {
		return (
			<p role="status" className="flex items-center gap-2 px-1 py-2 text-xs text-muted">
				<UiIcon name="refresh-circle" className="h-3.5 w-3.5 motion-safe:animate-spin" />
				{t(translation.ApiStudio.Scanning)}
			</p>
		);
	}

	if (scanError) {
		return (
			<div role="alert" className="px-1 py-2">
				<p className="text-xs font-semibold text-error">{t(translation.ApiStudio.ScanFailed)}</p>
				<p className="mt-1.5 wrap-anywhere text-xs leading-5 text-muted">{scanError}</p>
				<p className="mt-2 text-xs leading-5 text-text">{studioLabels(i18n.language).retry}</p>
			</div>
		);
	}

	if (searching) {
		return (
			<p className="px-1 py-2 leading-5 text-xs text-muted">
				{t(translation.ApiStudio.NoMatchingRoutes)}
				<span className="mt-1 block leading-5">{studioLabels(i18n.language).search}</span>
			</p>
		);
	}

	return (
		<div className="px-1 py-2">
			<p className="text-xs font-semibold text-text">
				{t(hasProject ? translation.ApiStudio.NoRoutesTitle : translation.ApiStudio.SyncProjectFirst)}
			</p>
			<p className="mt-1.5 text-xs leading-5 text-muted">
				{t(hasProject ? translation.ApiStudio.NoRoutesDescription : translation.ApiStudio.SyncProjectDescription)}
			</p>
			{!hasProject ? (
				<>
					<button
						type="button"
						disabled={syncing}
						onClick={() => void syncProject()}
						className={clsx(
							"mt-3 flex h-9 items-center gap-2 rounded-lg bg-accent px-3.5",
							"text-xs font-semibold text-bg transition-colors",
							"hover:bg-accentHover disabled:cursor-not-allowed disabled:opacity-60",
						)}
					>
						<UiIcon name="refresh-circle" className={clsx("h-3.5 w-3.5", syncing && "motion-safe:animate-spin")} />
						{t(translation.Workspace.SyncProject)}
					</button>
					{syncError ? <p className="mt-2 wrap-anywhere text-xs leading-5 text-error">{syncError}</p> : null}
				</>
			) : null}
		</div>
	);
}
