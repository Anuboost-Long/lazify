import clsx from "clsx";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import type { PreferredPackageManager } from "@/shared/hooks/use-preferred-package-manager";
import type { DetectedTool } from "@/shared/types/lazify";
import { BodyText, SmallText, SectionTitle } from "@/shared/typography";
import UiIcon from "@/shared/ui/icons/UiIcon";
import { LabelButton } from "@/shared/ui/LabelButton";
import { BaseModal } from "@/shared/ui/modal/BaseModal";

import { SETTINGS_ACTION } from "./settings-layout";

interface PackageManagerModalProps {
	open: boolean;
	tools: DetectedTool[];
	current: PreferredPackageManager;
	onSelect: (pm: PreferredPackageManager) => void;
	onClose: () => void;
}

const PM_NAMES: PreferredPackageManager[] = ["npm", "yarn", "pnpm", "bun"];

export function PackageManagerModal({ open, tools, current, onSelect, onClose }: Readonly<PackageManagerModalProps>) {
	const { t } = useTranslation();
	const [selected, setSelected] = useState<PreferredPackageManager>(current);

	useEffect(() => {
		if (open) setSelected(current);
	}, [open, current]);

	function getToolByName(name: string) {
		return tools.find((t) => t.name === name);
	}

	function handleConfirm() {
		onSelect(selected);
		onClose();
	}

	return (
		<BaseModal open={open} onClose={onClose}>
			<div className="w-[480px] max-w-[calc(100vw-2rem)] max-h-[90vh] overflow-auto rounded-xl border border-border bg-soft shadow-panel">
				{/* Header */}
				<div className="relative overflow-hidden border-b border-border px-6 py-5">
					<div className="flex items-center justify-between gap-4">
						<div>
							<SmallText className="text-muted">{t(translation.Settings.JsTools)}</SmallText>
							<SectionTitle className="mt-1 text-2xl">{t(translation.Settings.PackageManagerModalTitle)}</SectionTitle>
						</div>
						<button
							type="button"
							onClick={onClose}
							className="rounded-lg border border-border bg-bg p-2 text-muted transition-colors duration-150 hover:border-accent/30 hover:text-text"
						>
							<UiIcon name="xmark" className="h-4 w-4" />
						</button>
					</div>
					<BodyText className="mt-2 text-xs text-muted">{t(translation.Settings.PackageManagerModalDesc)}</BodyText>
				</div>

				{/* Body */}
				<div className="p-6">
					<div className="grid divide-y divide-border">
						{PM_NAMES.map((pmName) => {
							const tool = getToolByName(pmName);
							const isAvailable = tool?.available ?? false;
							const isSelected = selected === pmName;
							const isSelectable = isAvailable;

							return (
								<button
									key={pmName}
									type="button"
									aria-pressed={isSelected}
									disabled={!isSelectable}
									onClick={() => isSelectable && setSelected(pmName)}
									className={clsx(
										"relative flex items-center gap-3 py-3 pr-10 text-left",
										isSelectable ? "cursor-pointer" : "cursor-not-allowed opacity-45",
										"text-text enabled:hover:bg-bg",
									)}
								>
									{/* Selected checkmark */}
									{isSelected && isSelectable && (
										<div className="absolute right-3 top-1/2 -translate-y-1/2">
											<UiIcon name="check-circle" className="size-4 text-accent" />
										</div>
									)}

									<span className="w-16 shrink-0 font-mono text-sm font-semibold">{pmName}</span>

									{/* Version / status */}
									<div>
										{isAvailable && tool ? (
											<>
												<SmallText as="p" className="block truncate font-mono text-xs text-text">
													{tool.version ?? "—"}
												</SmallText>
												<SmallText as="p" className="mt-0.5 text-xs text-muted">
													Installed
												</SmallText>
											</>
										) : (
											<SmallText as="p" className="text-xs text-muted">
												Not found
											</SmallText>
										)}
									</div>
								</button>
							);
						})}
					</div>

					{tools.length === 0 && (
						<div className="flex items-center gap-2 border-t border-border py-3">
							<UiIcon name="warning-triangle" className="h-4 w-4 shrink-0 text-warning" />
							<BodyText className="text-xs text-muted">
								No scan data available. Run a scan from the Environment page first.
							</BodyText>
						</div>
					)}
				</div>

				{/* Footer */}
				<div className="flex flex-wrap items-center justify-end gap-2 border-t border-border px-6 py-4">
					<LabelButton className={SETTINGS_ACTION} onClick={onClose} label={translation.GlobalTerm.Cancel} />
					<LabelButton
						className={SETTINGS_ACTION}
						onClick={handleConfirm}
						label={translation.Settings.SelectPackageManager}
						variant="accent"
					/>
				</div>
			</div>
		</BaseModal>
	);
}
