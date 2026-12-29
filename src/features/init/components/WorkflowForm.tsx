import clsx from "clsx";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { initLabels } from "@/features/init/labels";
import { isProjectName } from "@/features/init/lib/project-name";
import { translation } from "@/i18n/translation";
import type { TemplateOption } from "@/shared/types/lazify";
import { SectionTitle, SmallText } from "@/shared/typography";
import { BackButton } from "@/shared/ui/BackButton";
import { fieldChromeClassName, TextInput } from "@/shared/ui/form/FormInput";
import DevIcon from "@/shared/ui/icons/DevIcon";
import UiIcon from "@/shared/ui/icons/UiIcon";
import { LabelButton } from "@/shared/ui/LabelButton";

import { PackageSearchPicker } from "./PackageSearchPicker";
import { REGISTRIES, registryOf } from "./PackageSearchPicker/registries";
import { TemplateOptionsPanel } from "./TemplateOptionsPanel";

interface WorkflowFormProps {
	sourceMode: "stack" | "imported";
	sourceLabel: string;
	sourceIcon: string;
	projectName: string;
	nameTaken: boolean;
	projectDirectory: string;
	packageName: string;
	selectedTemplateId: string;
	templateOptions: TemplateOption[];
	busy: boolean;
	onProjectNameChange: (value: string) => void;
	onPackageNameChange: (value: string) => void;
	onBrowseDirectory: () => void;
	onContinue: () => void;
	createOptionValues: Record<string, boolean>;
	createRoute: "starter" | "cli";
	onCreateRouteChange: (route: "starter" | "cli") => void;
	onCreateOptionChange: (key: string, value: boolean) => void;
	onBack: () => void;
	backLabel: string;
}

function FormSection({
	title,
	description,
	children,
}: Readonly<{ title: string; description?: string; children: ReactNode }>) {
	return (
		<section className="flex flex-col gap-3 px-4 py-4 @lg:px-5">
			<div>
				<h2 className="text-sm font-semibold text-text">{title}</h2>
				{description ? <SmallText className="mt-0.5">{description}</SmallText> : null}
			</div>
			{children}
		</section>
	);
}

export function WorkflowForm({
	sourceMode,
	sourceLabel,
	sourceIcon,
	projectName,
	nameTaken,
	projectDirectory,
	packageName,
	selectedTemplateId,
	templateOptions,
	busy,
	onProjectNameChange,
	onPackageNameChange,
	onBrowseDirectory,
	onContinue,
	createOptionValues,
	createRoute,
	onCreateRouteChange,
	onCreateOptionChange,
	onBack,
	backLabel,
}: Readonly<WorkflowFormProps>) {
	const { t, i18n } = useTranslation();
	const copy = initLabels(i18n.resolvedLanguage);
	const selectedTemplate = templateOptions.find((template) => template.id === selectedTemplateId);
	const hasStarter = Boolean(selectedTemplate?.hasStarter);
	const registry = registryOf(selectedTemplate?.projectType);
	const source = REGISTRIES[registry];
	const usesStarter = hasStarter && createRoute === "starter";
	const createOptions = usesStarter ? [] : (selectedTemplate?.createOptions ?? []);
	const showsTaken = nameTaken && !busy;
	const canContinue = isProjectName(projectName) && Boolean(projectDirectory.trim()) && !busy && !nameTaken;

	return (
		<div className="mx-auto flex w-full max-w-3xl @container flex-col gap-4">
			<header className="flex items-center justify-between gap-3">
				<BackButton
					label={backLabel}
					onClick={onBack}
					className="shrink-0 pointer-coarse:min-h-11 focus-visible:outline-2 focus-visible:outline-accent motion-reduce:[&_svg]:transform-none"
				/>
				<div className="flex min-w-0 items-center gap-2">
					<span className="shrink-0 text-xl text-text">
						<DevIcon name={sourceIcon} />
					</span>
					<SectionTitle title={sourceLabel} className="min-w-0 truncate">
						{sourceLabel}
					</SectionTitle>
				</div>
			</header>

			<div className={clsx("rounded-xl", "bg-soft/50", "border border-border", "divide-y divide-border")}>
				<FormSection title={t(translation.WorkflowForm.ProjectSection)}>
					<div className="grid gap-4 @min-[30rem]:grid-cols-[2fr_3fr]">
						<div className="flex min-w-0 flex-col gap-2">
							<label htmlFor="init-project-name" className="text-sm font-medium text-text">
								{t(translation.WorkflowForm.ProjectName)}
							</label>
							<TextInput
								id="init-project-name"
								size="md"
								value={projectName}
								disabled={busy}
								onChange={(event) => onProjectNameChange(event.target.value)}
								placeholder={t(translation.WorkflowForm.ProjectNamePlaceholder)}
								autoComplete="off"
								spellCheck={false}
								aria-invalid={showsTaken || undefined}
								aria-describedby={showsTaken ? "init-project-taken" : undefined}
								wrapperClassName={showsTaken ? "border-error" : undefined}
							/>
							<p id="init-project-taken" aria-live="polite" className="text-xs text-error empty:hidden">
								{showsTaken ? copy.taken : null}
							</p>
						</div>

						<div className="flex min-w-0 flex-col gap-2">
							<label htmlFor="init-project-folder" className="text-sm font-medium text-text">
								{t(translation.WorkflowForm.WorkspaceDirectory)}
							</label>
							<div className="flex gap-2">
								<output
									id="init-project-folder"
									title={projectDirectory || undefined}
									className={clsx(
										"flex min-w-0 flex-1 items-center",
										fieldChromeClassName("default", "md"),
										projectDirectory ? "text-text" : "text-muted",
									)}
								>
									<span className="truncate">{projectDirectory || t(translation.WorkflowForm.NoFolder)}</span>
								</output>
								<LabelButton
									label={translation.GlobalTerm.Browse}
									disabled={busy}
									onClick={onBrowseDirectory}
									className="min-h-10 pointer-coarse:min-h-11 focus-visible:outline-2 focus-visible:outline-accent"
								/>
							</div>
						</div>
					</div>
				</FormSection>

				{sourceMode === "stack" && hasStarter ? (
					<FormSection title={t(translation.WorkflowForm.Route)} description={t(translation.WorkflowForm.RouteDesc)}>
						<fieldset className="grid gap-x-6 @sm:grid-cols-2">
							<legend className="sr-only">{t(translation.WorkflowForm.Route)}</legend>
							{(["starter", "cli"] as const).map((route) => (
								<label
									key={route}
									className={clsx(
										"flex cursor-pointer items-center gap-2.5",
										"text-sm text-text",
										"py-2 pointer-coarse:min-h-11",
										busy && "cursor-not-allowed opacity-60",
									)}
								>
									<input
										type="radio"
										name="init-project-route"
										checked={createRoute === route}
										disabled={busy}
										onChange={() => onCreateRouteChange(route)}
										className="h-4 w-4 shrink-0 accent-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
									/>
									{route === "starter"
										? t(translation.WorkflowForm.RouteStarter)
										: t(translation.WorkflowForm.RouteCli)}
								</label>
							))}
						</fieldset>
					</FormSection>
				) : null}

				{sourceMode === "stack" && createOptions.length > 0 ? (
					<FormSection title={t(translation.WorkflowForm.ScaffoldOptions)}>
						<TemplateOptionsPanel
							options={createOptions}
							values={createOptionValues}
							busy={busy}
							onChange={onCreateOptionChange}
						/>
					</FormSection>
				) : null}
				{sourceMode === "stack" ? (
					<FormSection title={t(source.title)} description={registry === "pypi" ? t(source.description) : undefined}>
						<PackageSearchPicker
							value={packageName}
							selectedTemplateId={selectedTemplateId}
							registry={registry}
							busy={busy}
							onChange={onPackageNameChange}
						/>
					</FormSection>
				) : null}
			</div>

			<footer className="flex items-center justify-between gap-4">
				{canContinue ? null : (
					<SmallText id="init-project-missing">
						{busy
							? copy.busy
							: !projectName.trim() && !projectDirectory.trim()
								? t(translation.WorkflowForm.EnterBoth)
								: !projectName.trim()
									? copy.name
									: !isProjectName(projectName)
										? copy.badName
										: nameTaken
											? copy.rename
											: copy.folder}
					</SmallText>
				)}
				<button
					type="button"
					disabled={!canContinue}
					onClick={onContinue}
					aria-describedby={canContinue ? undefined : "init-project-missing"}
					className={clsx(
						"ml-auto inline-flex shrink-0 min-h-10 pointer-coarse:min-h-11 items-center gap-2 rounded-lg",
						"bg-accent",
						"text-sm font-semibold text-white",
						"px-4",
						"transition-[background-color,transform] duration-150 hover:bg-accentHover active:scale-98",
						"focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
						"disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-accent disabled:active:scale-100",
						"motion-reduce:transition-none motion-reduce:active:scale-100",
					)}
				>
					{t(translation.WorkflowForm.CreateProject)}
					<UiIcon name="arrow-right" className="h-4 w-4" />
				</button>
			</footer>
		</div>
	);
}
