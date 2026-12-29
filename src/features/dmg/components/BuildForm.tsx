import clsx from "clsx";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { cutText } from "@/shared/lib/cut-text";
import { CaptionText, MonoText, PillText } from "@/shared/typography";
import { TextInput, fieldChromeClassName } from "@/shared/ui/form/FormInput";
import UiIcon from "@/shared/ui/icons/UiIcon";
import { LabelButton } from "@/shared/ui/LabelButton";
import { Tooltip } from "@/shared/ui/Tooltip";

import type { AppBundleInfo, useDmgCompiler } from "../hooks/use-dmg-compiler";
import { dmgLabels } from "../labels";
import { BuildProgress } from "./BuildProgress";
import { Field } from "./Field";
import { WindowDesignSection } from "./WindowDesignSection";

/** Everything the page needs from the hook, minus what the shell handles. */
type Compiler = ReturnType<typeof useDmgCompiler>;

interface BuildFormProps extends Pick<
	Compiler,
	| "progress"
	| "volumeName"
	| "setVolumeName"
	| "outputPath"
	| "newName"
	| "setNewName"
	| "badName"
	| "nameTaken"
	| "background"
	| "volumeIcon"
	| "building"
	| "result"
	| "error"
	| "chooseDestination"
	| "chooseImage"
	| "clearImage"
	| "build"
	| "reset"
> {
	app: AppBundleInfo;
	/** Which build step is running, for the track. */
	step: string;
}

/** The build cuts a longer volume name to this, as its hint says. */
const MAX_VOLUME_NAME = 27;

/** Naming, destination, appearance and the button, once an app is picked. */
export function BuildForm({
	app,
	step,
	progress,
	volumeName,
	setVolumeName,
	outputPath,
	newName,
	setNewName,
	badName,
	nameTaken,
	background,
	volumeIcon,
	building,
	result,
	error,
	chooseDestination,
	chooseImage,
	clearImage,
	build,
	reset,
}: Readonly<BuildFormProps>) {
	const { t, i18n } = useTranslation();
	const copy = dmgLabels(i18n.language);
	const badNameProblem = newName?.trim() ? copy.badName : copy.noName;
	const nameProblem = nameTaken ? copy.taken : badName ? badNameProblem : null;

	return (
		<div className="flex flex-col gap-4">
			<div className="grid gap-4 @min-[420px]:grid-cols-2">
				<Field icon="settings" label={translation.DmgCompiler.VolumeName} hint={translation.DmgCompiler.VolumeNameHint}>
					<TextInput
						size="sm"
						value={volumeName}
						disabled={building}
						onChange={(event) => setVolumeName(event.target.value)}
						placeholder={app.name}
						aria-label={t(translation.DmgCompiler.VolumeName)}
					/>
				</Field>

				<Field icon="folder" label={translation.DmgCompiler.Destination} hint={translation.DmgCompiler.DestinationHint}>
					{/* The whole row opens the save dialog: the path is the control, so
              making it the target beats parking a button beside something that
              looks clickable already. */}
					<Tooltip content={outputPath} side="top">
						<button
							type="button"
							onClick={() => void chooseDestination()}
							disabled={building}
							className={clsx(
								"flex w-full items-center gap-2",
								// Borrowed from the input chrome rather than restated, so this
								// row and the volume-name field beside it cannot drift apart.
								fieldChromeClassName("default", "sm"),
								// Only the fade eases. The hover tint is deliberately instant:
								// this row is a control, and a colour crawling in behind the
								// pointer reads as lag rather than as polish.
								"text-left transition-opacity duration-200",
								building ? "cursor-not-allowed opacity-60" : "hover:border-accent/40 hover:bg-accent/4",
							)}
						>
							<MonoText as="span" title={outputPath} className="min-w-0 flex-1 truncate text-[11px] text-text">
								{outputPath || t(translation.DmgCompiler.ChooseDestination)}
							</MonoText>
							<UiIcon name="folder-plus" className="h-3.5 w-3.5 shrink-0 text-muted" />
						</button>
					</Tooltip>
				</Field>

				{newName !== null ? (
					<div className="flex min-w-0 flex-col gap-1.5 @min-[420px]:col-start-2">
						<label htmlFor="dmg-file-name" className="flex items-center gap-1.5">
							<UiIcon name="edit" className="h-3 w-3 shrink-0 text-muted" />
							<PillText as="span" className="text-text!">
								{copy.fileName}
							</PillText>
						</label>
						<TextInput
							id="dmg-file-name"
							size="sm"
							value={newName}
							disabled={building}
							onChange={(event) => setNewName(event.target.value)}
							autoComplete="off"
							spellCheck={false}
							aria-invalid={nameProblem !== null || undefined}
							aria-describedby={nameProblem ? "dmg-file-name-problem" : undefined}
							wrapperClassName={nameProblem ? "border-error" : undefined}
						/>
						<p id="dmg-file-name-problem" aria-live="polite" className="text-xs text-error empty:hidden">
							{nameProblem}
						</p>
					</div>
				) : null}
			</div>

			<WindowDesignSection
				volumeName={cutText(volumeName.trim() || app.name, MAX_VOLUME_NAME)}
				appName={app.name}
				appIconUrl={app.iconDataUrl}
				background={background}
				volumeIcon={volumeIcon}
				disabled={building}
				onChoose={(kind) => void chooseImage(kind)}
				onClear={clearImage}
			/>

			<div className="flex flex-wrap items-center gap-2 border-t border-border/70 pt-4">
				<LabelButton
					label={translation.DmgCompiler.Build}
					icon="hard-drive"
					variant={result?.success ? "default" : "accent"}
					loading={building}
					disabled={building || !outputPath || nameProblem !== null}
					onClick={() => void build()}
				/>

				{!building && (result || error) ? (
					<LabelButton label={translation.DmgCompiler.StartOver} onClick={reset} />
				) : null}

				{!building && !result && outputPath ? (
					<CaptionText tone="muted" className="ml-auto">
						{t(translation.DmgCompiler.DropHintShort)}
					</CaptionText>
				) : null}
			</div>

			{building ? <BuildProgress step={step} detail={progress?.detail} /> : null}
		</div>
	);
}
