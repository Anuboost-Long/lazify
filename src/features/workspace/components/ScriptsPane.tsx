import clsx from "clsx";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { errorMessage } from "@/platform/error-message";
import { groupScriptsByApp, splitScriptKey } from "@/shared/lib/environment/sub-projects";
import { BodyText, SmallText } from "@/shared/typography";
import { LabelButton } from "@/shared/ui/LabelButton";
import { ScriptAppTabs } from "@/shared/ui/ScriptAppTabs";

import { PaneHeader } from "./PaneHeader";
import { ScriptRow } from "./scripts-pane/ScriptRow";
import { ScriptTerminalBodies } from "./scripts-pane/ScriptTerminalBodies";
import { ScriptTerminalTabs } from "./scripts-pane/ScriptTerminalTabs";
import { useScriptRuns } from "./scripts-pane/use-script-runs";
import { useTerminalHeight } from "./scripts-pane/use-terminal-height";

interface ScriptsPaneProps {
	projectPath: string;
}

/** How far one arrow-key press moves the terminal's top edge. */
const RESIZE_STEP = 24;

export function ScriptsPane({ projectPath }: Readonly<ScriptsPaneProps>) {
	const { t } = useTranslation();

	const [scripts, setScripts] = useState<Record<string, string>>({});
	const [loading, setLoading] = useState(false);
	const [loadError, setLoadError] = useState<string | null>(null);
	const [selectedFolder, setSelectedFolder] = useState("");

	// Tab layout lives outside the component (keyed by project) so leaving this
	// page and returning does not forget scripts that are still running.
	const {
		tabs,
		activeTabId,
		stopError,
		setActiveTabId,
		handleAddTab,
		handleRun,
		handleRestart,
		handleStop,
		handleCloseTab,
	} = useScriptRuns(projectPath);

	const terminal = useTerminalHeight();

	const loadScripts = async () => {
		setLoading(true);
		setLoadError(null);
		try {
			const result = await globalThis.lazify.listScripts(projectPath);
			setScripts(result);
		} catch (err) {
			setLoadError(errorMessage(err, t(translation.ScriptsPane.LoadError)));
		} finally {
			setLoading(false);
		}
	};

	useEffect(() => {
		void loadScripts();
	}, [projectPath]);

	// ── Derived state ────────────────────────────────────────────────────────────

	const scriptEntries = Object.entries(scripts);
	const scriptGroups = groupScriptsByApp(scriptEntries);
	const selectedGroup = scriptGroups.find((group) => group.folder === selectedFolder) ?? scriptGroups[0];
	const runningFolders = new Set(
		tabs
			.filter((tab) => (tab.status === "running" || tab.status === "pending") && tab.scriptName)
			.map((tab) => splitScriptKey(tab.scriptName ?? "").folder),
	);
	const activeTab = tabs.find((t) => t.tabId === activeTabId);
	const isActiveTabBusy = activeTab?.status === "running" || activeTab?.status === "pending";
	const runningCount = tabs.filter((t) => t.status === "running").length;

	return (
		<div className="space-y-3 p-2">
			<section className="overflow-hidden rounded-xl border border-border bg-soft/50">
				{/* ── Header ── */}
				<PaneHeader
					summary={
						!loading &&
						scriptEntries.length > 0 && (
							<SmallText as="span" className="tabular-nums text-xs text-muted">
								{scriptGroups.length > 1 && `${selectedGroup.entries.length} / `}
								{t(translation.ScriptsPane.ScriptsCount, {
									count: scriptEntries.length,
								})}
							</SmallText>
						)
					}
				>
					{runningCount > 0 && (
						<SmallText as="span" className="inline-flex items-center gap-1.5 tabular-nums text-xs text-accent">
							{t(translation.ScriptsPane.RunningCount, { count: runningCount })}
						</SmallText>
					)}
					<LabelButton
						label={loading ? translation.GlobalTerm.Scanning : translation.GlobalTerm.Refresh}
						loading={loading}
						disabled={loading}
						onClick={() => void loadScripts()}
					/>
				</PaneHeader>

				{/* ── Loading ── */}
				{loading && <div className="px-3 py-3 text-sm text-muted">{t(translation.ScriptsPane.Loading)}</div>}

				{/* ── Load error ── */}
				{!loading && loadError && <div className="wrap-anywhere px-3 py-3 text-sm text-error">{loadError}</div>}

				{/* ── Empty ── */}
				{!loading && !loadError && scriptEntries.length === 0 && (
					<div className="px-3 py-3">
						<BodyText as="p" className="text-sm text-muted">
							{t(translation.ScriptsPane.Empty)}
						</BodyText>
					</div>
				)}

				{/* ── Stop error ── */}
				{stopError && <div className="wrap-anywhere px-3 py-3 text-sm text-error">{stopError}</div>}

				{/* ── Script list ── */}
				{!loading && !loadError && scriptEntries.length > 0 && (
					<div className="overflow-hidden">
						{scriptGroups.length > 1 && (
							<ScriptAppTabs
								apps={scriptGroups.map(({ folder, label }) => ({
									folder,
									label,
									isRunning: runningFolders.has(folder),
								}))}
								selectedFolder={selectedGroup.folder}
								onSelect={setSelectedFolder}
							/>
						)}
						<div className="@container grid grid-cols-1">
							{selectedGroup.entries.map(([key, command]) => (
								<ScriptRow
									key={key}
									name={splitScriptKey(key).name}
									command={command}
									isRunningHere={isActiveTabBusy && activeTab?.scriptName === key}
									isStarting={activeTab?.status === "pending"}
									isDisabled={isActiveTabBusy && activeTab?.scriptName !== key}
									onRun={() => void handleRun(key)}
									onStop={() => void handleStop()}
									onRestart={() => void handleRestart(key)}
								/>
							))}
						</div>
					</div>
				)}
			</section>

			{/* ── Terminal panel — always visible, tabs separate from script runs ── */}
			<div className="overflow-hidden border-y border-border">
				<ScriptTerminalTabs
					tabs={tabs}
					activeTabId={activeTabId}
					onSelect={setActiveTabId}
					onClose={handleCloseTab}
					onAdd={handleAddTab}
				/>

				<ScriptTerminalBodies tabs={tabs} activeTabId={activeTabId} height={terminal.height} />

				{/* ── Drag handle ── */}
				{/* A separator rather than a bare div: the drag is a mouse gesture,
					    and the arrow keys are how it is done without one. */}
				<div
					role="separator"
					aria-orientation="horizontal"
					aria-label={t(translation.ScriptsPane.ResizeTerminal)}
					tabIndex={0}
					onMouseDown={terminal.onDragStart}
					onKeyDown={(event) => {
						if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;

						event.preventDefault();
						terminal.resizeBy(event.key === "ArrowUp" ? -RESIZE_STEP : RESIZE_STEP);
					}}
					className={clsx(
						"flex h-2.75 cursor-ns-resize select-none items-center justify-center",
						"border-t border-border bg-soft focus-visible:outline-hidden focus-visible:bg-accent/20",
						terminal.isDragging ? "bg-accent/20" : "hover:bg-text/4",
						"transition-colors duration-100",
					)}
				>
					<div className="h-px w-8 rounded-full bg-text/25" />
				</div>
			</div>
		</div>
	);
}
