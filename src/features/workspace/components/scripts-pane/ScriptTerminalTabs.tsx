import clsx from "clsx";
import { useTranslation } from "react-i18next";

import type { ScriptTab as Tab } from "@/features/workspace/hooks/use-project-scripts";
import { translation } from "@/i18n/translation";
import { MonoText } from "@/shared/typography";
import { IconButton } from "@/shared/ui/IconButton";
import UiIcon from "@/shared/ui/icons/UiIcon";
import { Tooltip } from "@/shared/ui/Tooltip";

interface ScriptTerminalTabsProps {
	tabs: Tab[];
	activeTabId: string;
	onSelect: (tabId: string) => void;
	onClose: (tabId: string) => void;
	onAdd: () => void;
}

/** The tab strip above the terminal bodies: one per terminal, plus "New". */
export function ScriptTerminalTabs({ tabs, activeTabId, onSelect, onClose, onAdd }: Readonly<ScriptTerminalTabsProps>) {
	const { t } = useTranslation();

	return (
		<div className="flex items-center border-b border-border bg-soft">
			<div className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto px-1 py-1 scrollbar-none">
				{tabs.map((tab) => {
					const isActive = tab.tabId === activeTabId;
					const label = tab.scriptName ?? `Terminal ${tab.index}`;
					return (
						<div
							key={tab.tabId}
							className={clsx(
								"flex shrink-0 items-center border-b-2 text-text transition-colors",
								isActive ? "border-accent bg-text/4" : "border-transparent hover:bg-text/4",
							)}
						>
							{/* Tab label — click to select */}
							<button
								type="button"
								title={label}
								onClick={() => onSelect(tab.tabId)}
								className="flex items-center gap-1.5 py-1.5 pl-2 pr-1"
							>
								{tab.status === "idle" && <UiIcon name="terminal" className="h-2.5 w-2.5" />}
								{tab.status === "pending" && (
									<UiIcon name="refresh-circle" className="h-2.5 w-2.5 motion-safe:animate-spin" />
								)}
								{tab.status === "running" && (
									<span className="h-1.5 w-1.5 shrink-0 motion-safe:animate-pulse rounded-full bg-accent" />
								)}
								{tab.status === "done" && <UiIcon name="check-circle" className="h-2.5 w-2.5 text-success" />}
								{tab.status === "error" && <UiIcon name="warning-triangle" className="h-2.5 w-2.5 text-error" />}
								<MonoText as="span" className="max-w-56 truncate text-[11px] font-medium text-text!">
									{label}
								</MonoText>
							</button>

							{/* Close / kill button */}
							<IconButton
								icon={tab.status === "running" ? "stop-circle" : "xmark"}
								onClick={() => onClose(tab.tabId)}
								title={tab.status === "running" ? t(translation.ScriptsPane.Stop) : t(translation.GlobalTerm.Close)}
								className={clsx(
									"mr-1 hover:bg-text/15",
									tab.status === "running" ? "text-error hover:text-error" : "text-text hover:text-text",
								)}
								iconClassName="h-2.5 w-2.5"
							/>
						</div>
					);
				})}
			</div>

			{/* New tab button */}
			<Tooltip content="New terminal tab" side="top">
				<button
					type="button"
					onClick={onAdd}
					className={clsx(
						"mx-2 shrink-0 flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold transition-colors",
						"text-muted hover:bg-accent/10 hover:text-accent",
					)}
				>
					<UiIcon name="plus" className="h-3 w-3" />
					<span>New</span>
				</button>
			</Tooltip>
		</div>
	);
}
