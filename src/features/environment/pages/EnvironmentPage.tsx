import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { PageActions } from "@/app/components/PageChrome";
import { actionStyle } from "@/features/environment/components/action-style";
import { environmentLabels } from "@/features/environment/labels";
import { environmentTool } from "@/features/tools/catalog";
import { ToolCrumb } from "@/features/tools/components/ToolCrumb";
import { ToolPageBody } from "@/features/tools/components/ToolPageBody";
import { translation } from "@/i18n/translation";
import { errorMessage } from "@/platform/error-message";
import { useLazifyStore } from "@/shared/hooks/use-lazify-store";
import type { ToolCategory, ToolScanReport } from "@/shared/types/lazify";
import { BodyText, CardTitle, SmallText } from "@/shared/typography";
import UiIcon from "@/shared/ui/icons/UiIcon";
import { LabelButton } from "@/shared/ui/LabelButton";

import { CategorySection } from "../components/CategorySection";
import { InstallToolModal } from "../components/InstallToolModal";
import { NodeVersionModal } from "../components/NodeVersionModal";
import { PortReaperSection } from "../components/PortReaperSection";
import { UninstallToolModal } from "../components/UninstallToolModal";
import { UpdateToolModal } from "../components/UpdateToolModal";

interface EnvironmentPageProps {
	report: ToolScanReport | null;
	loading: boolean;
	onRefresh: () => void;
}

// Agents lead: they are what the app is for, and the only group whose members
// are meant to be added and dropped rather than simply present.
const categoryOrder: ToolCategory[] = ["agents", "nodejs", "python", "dotnet", "system"];

export function EnvironmentPage({ report, loading, onRefresh }: Readonly<EnvironmentPageProps>) {
	const { t, i18n } = useTranslation();
	const { refreshSingleTool } = useLazifyStore();
	const labels = environmentLabels(i18n.language);
	const [nodeModalOpen, setNodeModalOpen] = useState(false);
	const [installTarget, setInstallTarget] = useState<ToolScanReport["tools"][number] | null>(null);
	const [installOpen, setInstallOpen] = useState(false);

	const openInstall = (tool: ToolScanReport["tools"][number]) => {
		latestCheck.current++;
		setInstallTarget(tool);
		setInstallOpen(true);
	};

	const closeInstall = () => {
		setInstallOpen(false);
	};

	const [updateTarget, setUpdateTarget] = useState<ToolScanReport["tools"][number] | null>(null);
	const [updateInfo, setUpdateInfo] = useState<import("@/shared/types/lazify").ToolUpdateInfo | null>(null);
	const [updateOpen, setUpdateOpen] = useState(false);
	const latestCheck = useRef(0);
	const latestReport = useRef(report);
	useEffect(() => {
		latestReport.current = report;
	}, [report]);
	const [checks, setChecks] = useState<Record<string, "loading" | { error: string } | undefined>>({});

	const openUpdate = async (tool: ToolScanReport["tools"][number]) => {
		const request = ++latestCheck.current;
		const { name } = tool;
		setChecks((previous) => ({ ...previous, [name]: "loading" }));
		let failure: string | undefined;
		try {
			const info = await globalThis.lazify.checkToolUpdate(name, tool.version ?? "");
			const current = latestReport.current?.tools.find((entry) => entry.name === name);
			if (!current?.available) return;
			if ((!info.canCheck && !info.hasUpdate) || current.version !== tool.version) {
				failure = environmentLabels(i18n.language).check;
			} else if (request === latestCheck.current) {
				setUpdateTarget(tool);
				setUpdateInfo(info);
				setUpdateOpen(true);
			}
		} catch (error) {
			failure = [environmentLabels(i18n.language).check, errorMessage(error)].join(" ");
		} finally {
			const result = failure ? { error: failure } : undefined;
			setChecks((previous) => ({ ...previous, [name]: result }));
		}
	};

	const rereadTool = async (name: string) => {
		let failure: string | undefined;
		try {
			await refreshSingleTool(name);
		} catch (error) {
			failure = [environmentLabels(i18n.language).reread, errorMessage(error)].join(" ");
		}
		const result = failure ? { error: failure } : undefined;
		setChecks((previous) => (previous[name] === "loading" ? previous : { ...previous, [name]: result }));
	};

	const closeUpdate = () => {
		setUpdateOpen(false);
	};

	const [uninstallTarget, setUninstallTarget] = useState<ToolScanReport["tools"][number] | null>(null);
	const [uninstallOpen, setUninstallOpen] = useState(false);

	const openUninstall = (tool: ToolScanReport["tools"][number]) => {
		latestCheck.current++;
		setUninstallTarget(tool);
		setUninstallOpen(true);
	};

	const closeUninstall = () => {
		setUninstallOpen(false);
	};

	const groupedTools = categoryOrder.reduce<Record<ToolCategory, ToolScanReport["tools"]>>(
		(acc, category) => {
			acc[category] = report?.tools.filter((t) => t.category === category) ?? [];
			return acc;
		},
		{ agents: [], nodejs: [], python: [], dotnet: [], system: [] },
	);

	return (
		<div className="flex h-full min-h-0 flex-col">
			<ToolCrumb tool={environmentTool} />

			{/* The page's name and icon are already in the shell's top bar, so the
          only thing worth putting up there is the action. */}
			<PageActions>
				<LabelButton
					label={loading ? labels.scanning : labels.rescan}
					icon="refresh-circle"
					loading={loading}
					onClick={onRefresh}
					className={actionStyle}
				/>
			</PageActions>

			<ToolPageBody width="wide">
				<div className="flex flex-col gap-10 pt-1">
					<section className="flex flex-col gap-6">
						<div>
							<CardTitle as="h2">{labels.tools}</CardTitle>
							<SmallText className="mt-1 max-w-[80ch] leading-5">{labels.toolsAbout}</SmallText>
						</div>

						{loading && !report && (
							<div className="flex items-center gap-3 text-sm text-muted">
								<UiIcon name="refresh-circle" className="h-4 w-4 motion-safe:animate-spin" />
								<BodyText as="span" className="text-muted">
									{t(translation.Environment.ScanningMachine)}
								</BodyText>
							</div>
						)}

						{!loading && !report && <BodyText className="text-muted">{t(translation.Environment.NoResults)}</BodyText>}

						{report &&
							categoryOrder.map((category) =>
								groupedTools[category].length > 0 ? (
									<CategorySection
										key={category}
										category={category}
										tools={groupedTools[category]}
										checks={checks}
										onNvmAction={() => {
											latestCheck.current++;
											setNodeModalOpen(true);
										}}
										onInstall={openInstall}
										onUpdate={openUpdate}
										onUninstall={openUninstall}
									/>
								) : null,
							)}
					</section>

					<PortReaperSection
						onAskToStop={() => {
							latestCheck.current++;
						}}
					/>
				</div>

				<NodeVersionModal
					open={nodeModalOpen}
					onClose={() => setNodeModalOpen(false)}
					onSelect={() => {
						void rereadTool("node");
						void rereadTool("npm");
					}}
				/>

				<InstallToolModal
					tool={installTarget}
					open={installOpen}
					onClose={closeInstall}
					onInstalled={(toolName) => {
						void rereadTool(toolName);
					}}
				/>

				<UninstallToolModal
					tool={uninstallTarget}
					open={uninstallOpen}
					onClose={closeUninstall}
					onUninstalled={(toolName) => {
						void rereadTool(toolName);
					}}
				/>

				<UpdateToolModal
					tool={updateTarget}
					updateInfo={updateInfo}
					open={updateOpen}
					onClose={closeUpdate}
					onUpdated={(toolName) => void rereadTool(toolName)}
				/>
			</ToolPageBody>
		</div>
	);
}
