import clsx from "clsx";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import type { DetectedTool } from "@/shared/types/lazify";
import { BodyText, MonoText, SmallText } from "@/shared/typography";
import { IconButton } from "@/shared/ui/IconButton";
import { LabelButton } from "@/shared/ui/LabelButton";

import { aboutTool } from "../tool-about";
import { actionStyle } from "./action-style";
import { ToolMark } from "./ToolMark";

interface ToolCardProps {
	tool: DetectedTool;
	onAction?: () => void;
	actionLabel?: string;
	onUninstall?: () => void;
	loading?: boolean;
	error?: string;
}

export function ToolCard({ tool, onAction, actionLabel, onUninstall, loading, error }: Readonly<ToolCardProps>) {
	const { t, i18n } = useTranslation();
	const about = aboutTool(tool.name, i18n.language);

	return (
		<article className="flex min-w-0 flex-col gap-4 rounded-xl border border-border bg-soft p-4">
			<div className="flex items-start gap-3">
				<ToolMark name={tool.name} installed={tool.available} />
				<div className="min-w-0 flex-1">
					<BodyText as="h4" className="truncate font-semibold" title={tool.displayName}>
						{tool.displayName}
					</BodyText>
					{about ? <SmallText className="mt-0.5 leading-5">{about}</SmallText> : null}
				</div>
				{onUninstall ? (
					<IconButton
						icon="trash"
						title={t(translation.GlobalTerm.Uninstall)}
						disabled={loading}
						onClick={onUninstall}
						className="-mr-1.5 -mt-1.5 size-8 shrink-0 hover:text-error focus-visible:outline-2 focus-visible:outline-accent pointer-coarse:size-11"
					/>
				) : null}
			</div>

			<div className="mt-auto flex min-h-9 flex-wrap items-center justify-between gap-2">
				{tool.available && tool.version ? (
					<MonoText className="min-w-0 truncate tabular-nums text-text!" title={tool.version}>
						{tool.version}
					</MonoText>
				) : (
					<SmallText>
						{t(tool.available ? translation.Environment.Detected : translation.Environment.NotInstalled)}
					</SmallText>
				)}
				{onAction ? (
					<LabelButton
						label={actionLabel ?? translation.GlobalTerm.Open}
						loading={loading}
						variant={tool.available ? "default" : "accent"}
						onClick={onAction}
						className={clsx(actionStyle, "text-xs!")}
					/>
				) : null}
			</div>

			{error ? (
				<div role="alert" className="wrap-anywhere text-sm text-error">
					{error}
				</div>
			) : null}
		</article>
	);
}
