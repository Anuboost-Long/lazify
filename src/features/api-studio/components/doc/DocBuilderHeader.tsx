import clsx from "clsx";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import UiIcon from "@/shared/ui/icons/UiIcon";

export type DocTab = "write" | "agent" | "design" | "preview";

interface DocBuilderHeaderProps {
	collectionName: string;
	tab: DocTab;
	saving: boolean;
	sent: boolean;
	openQuestions: number;
	onShowTab: (tab: DocTab) => void;
	onAskAll: () => void;
	onClose: () => void;
}

export function DocBuilderHeader({
	collectionName,
	tab,
	saving,
	sent,
	openQuestions,
	onShowTab,
	onAskAll,
	onClose,
}: Readonly<DocBuilderHeaderProps>) {
	const { t } = useTranslation();

	const status = () => {
		if (saving) return t(translation.ApiStudio.DocSaving);
		if (sent) return t(translation.ApiStudio.DocAskAgentSent);
		if (openQuestions > 0) {
			return t(translation.ApiStudio.DocOpenQuestions, { count: openQuestions });
		}

		return t(translation.ApiStudio.DocNoQuestions);
	};

	const tabs: Array<[DocTab, string]> = [
		["write", t(translation.ApiStudio.DocWrite)],
		["agent", t(translation.ApiStudio.DocAgent)],
		["design", t(translation.ApiStudio.DocDesign)],
		["preview", t(translation.ApiStudio.DocPreview)],
	];

	return (
		<header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border px-5 py-3">
			<span
				title={t(translation.ApiStudio.DocBuilderFor, { collection: collectionName })}
				className="min-w-0 max-w-full truncate text-sm font-semibold text-text"
			>
				{t(translation.ApiStudio.DocBuilderFor, { collection: collectionName })}
			</span>

			<div className="flex flex-wrap items-center gap-0.5">
				{tabs.map(([key, label]) => (
					<button
						key={key}
						type="button"
						onClick={() => onShowTab(key)}
						className={clsx(
							"min-h-8 pointer-coarse:min-h-11 rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
							tab === key ? "bg-accent/10 font-semibold text-text" : "text-muted hover:text-text",
						)}
					>
						{label}
					</button>
				))}
			</div>

			<span className="flex-1" />

			<span className="shrink-0 text-[11px] text-muted">{status()}</span>

			{openQuestions > 0 ? (
				<button
					type="button"
					onClick={onAskAll}
					className={clsx(
						"flex shrink-0 items-center gap-1.5 rounded-lg border border-border bg-bg px-2.5 py-1",
						"text-[11px] font-medium text-text transition-colors hover:border-accent/40",
					)}
				>
					<UiIcon name="sparks" className="h-3.5 w-3.5 text-accent" />
					{t(translation.ApiStudio.DocAskAgentAll, { count: openQuestions })}
				</button>
			) : null}

			<button
				type="button"
				onClick={onClose}
				aria-label={t(translation.ApiStudio.Close)}
				className="inline-flex size-8 shrink-0 items-center justify-center rounded-md pointer-coarse:size-11 text-muted transition-colors hover:text-text"
			>
				<UiIcon name="xmark" className="h-4 w-4" />
			</button>
		</header>
	);
}
