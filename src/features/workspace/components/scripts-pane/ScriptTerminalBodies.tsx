import { useTranslation } from "react-i18next";

import { workspaceLabels } from "@/features/workspace/components/labels";
import { XTermPanel } from "@/features/workspace/components/XTermPanel";
import type { ScriptTab as Tab } from "@/features/workspace/hooks/use-project-scripts";
import { translation } from "@/i18n/translation";
import { BodyText } from "@/shared/typography";
import UiIcon from "@/shared/ui/icons/UiIcon";

interface ScriptTerminalBodiesProps {
	tabs: Tab[];
	activeTabId: string;
	height: number;
}

/**
 * One body per tab, all mounted at once with the inactive ones hidden — a
 * terminal that was unmounted on every tab switch would lose its scrollback,
 * and the PTY behind it has no way to send that output twice.
 */
export function ScriptTerminalBodies({ tabs, activeTabId, height }: Readonly<ScriptTerminalBodiesProps>) {
	const { t, i18n } = useTranslation();
	const labels = workspaceLabels(i18n.language);

	return (
		<div data-pty-container className="bg-soft" style={{ height }}>
			{tabs.map((tab) => {
				const isVisible = tab.tabId === activeTabId;
				return (
					<div key={tab.tabId} className="h-full w-full" style={{ display: isVisible ? "block" : "none" }}>
						{/* Idle placeholder */}
						{tab.status === "idle" && (
							<div className="h-full overflow-auto p-3">
								<BodyText as="p" className="text-xs text-muted">
									{labels.idle}
								</BodyText>
							</div>
						)}

						{/* Pending — PTY is starting */}
						{tab.status === "pending" && (
							<div className="flex h-full items-start gap-2 p-3">
								<UiIcon name="refresh-circle" className="mt-0.5 size-4 shrink-0 motion-safe:animate-spin text-accent" />
								<BodyText as="span" className="text-xs text-muted">
									{labels.starting}
								</BodyText>
							</div>
						)}

						{/* Never reached a PTY — the launch itself failed. */}
						{!tab.runId && tab.status === "error" && (
							<div className="flex h-full items-start gap-2 overflow-auto p-3 wrap-anywhere">
								<UiIcon name="warning-triangle" className="mt-0.5 size-4 shrink-0 text-error" />
								<BodyText as="p" className="text-xs text-error">
									{tab.errorMessage ?? t(translation.ScriptsPane.LaunchFailed)}
								</BodyText>
							</div>
						)}

						{/* Finished, and its transcript went with the session — the run
                ended while the pane was away from the screen. */}
						{!tab.runId && tab.status === "done" && (
							<div className="h-full overflow-auto p-3">
								<BodyText as="p" className="text-xs text-muted">
									{t(translation.ScriptsPane.SessionEnded)}
								</BodyText>
							</div>
						)}

						{/* Live terminal — kept mounted while runId is present */}
						{tab.runId && tab.status !== "pending" && (
							<div className="h-full w-full bg-terminal p-1">
								<XTermPanel key={tab.runId} runId={tab.runId} isActive={isVisible} />
							</div>
						)}
					</div>
				);
			})}
		</div>
	);
}
