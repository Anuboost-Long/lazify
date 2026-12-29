import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import type { DetectedTool, ToolCategory } from "@/shared/types/lazify";
import { BodyText, SmallText } from "@/shared/typography";

import { environmentLabels } from "../labels";
import { ToolCard } from "./ToolCard";

interface CategorySectionProps {
	category: ToolCategory;
	tools: DetectedTool[];
	checks: Record<string, "loading" | { error: string } | undefined>;
	onNvmAction: () => void;
	onInstall: (tool: DetectedTool) => void;
	onUpdate: (tool: DetectedTool) => void;
	/** Only ever passed for tools that report an uninstall command. */
	onUninstall: (tool: DetectedTool) => void;
}

const categoryLabels: Record<ToolCategory, string> = {
	agents: translation.Environment.CategoryAgents,
	nodejs: translation.Environment.CategoryNode,
	python: translation.Environment.CategoryPython,
	dotnet: translation.Environment.CategoryDotnet,
	system: translation.Environment.CategorySystem,
};

interface CategoryToolProps {
	tool: DetectedTool;
	check: CategorySectionProps["checks"][string];
	onNvmAction: () => void;
	onInstall: (tool: DetectedTool) => void;
	onUpdate: (tool: DetectedTool) => void;
	onUninstall: (tool: DetectedTool) => void;
}

/** One card, and which of install / check / versions it offers. */
function CategoryTool({ tool, check, onNvmAction, onInstall, onUpdate, onUninstall }: Readonly<CategoryToolProps>) {
	const { i18n } = useTranslation();
	const isNodeEntry = tool.name === "node";
	const canInstall = !tool.available && !!tool.installCommand;
	const canUpdate = tool.available && !!tool.updateCommand && !isNodeEntry;
	const canUninstall = tool.available && !!tool.uninstallCommand;

	const action = () => {
		if (isNodeEntry) return onNvmAction;
		if (canUpdate) return () => onUpdate(tool);
		if (canInstall) return () => onInstall(tool);

		return undefined;
	};

	const updateLabel = environmentLabels(i18n.language).update;
	const actionLabel = () => {
		if (isNodeEntry) return translation.GlobalTerm.Versions;
		if (canUpdate) return updateLabel;
		if (canInstall) return translation.GlobalTerm.Install;

		return undefined;
	};

	return (
		<ToolCard
			tool={tool}
			loading={check === "loading"}
			error={check !== "loading" ? check?.error : undefined}
			onUninstall={canUninstall ? () => onUninstall(tool) : undefined}
			onAction={action()}
			actionLabel={actionLabel()}
		/>
	);
}

export function CategorySection({
	category,
	tools,
	checks,
	onNvmAction,
	onInstall,
	onUpdate,
	onUninstall,
}: Readonly<CategorySectionProps>) {
	const { t, i18n } = useTranslation();
	const installedFirst = [...tools].sort((a, b) => Number(b.available) - Number(a.available));
	const availableCount = tools.filter((tool) => tool.available).length;

	const title = t(categoryLabels[category]);

	return (
		<section className="flex min-w-0 flex-col gap-3">
			<header className="flex items-baseline gap-3">
				<BodyText as="h3" className="min-w-0 truncate font-semibold" title={title}>
					{title}
				</BodyText>
				<SmallText className="shrink-0 tabular-nums">
					{environmentLabels(i18n.language)
						.installed.replace("{count}", String(availableCount))
						.replace("{total}", String(tools.length))}
				</SmallText>
			</header>
			<div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,250px),1fr))] gap-3">
				{installedFirst.map((tool) => (
					<CategoryTool
						key={tool.name}
						tool={tool}
						check={checks[tool.name]}
						onNvmAction={onNvmAction}
						onInstall={onInstall}
						onUpdate={onUpdate}
						onUninstall={onUninstall}
					/>
				))}
			</div>
		</section>
	);
}
