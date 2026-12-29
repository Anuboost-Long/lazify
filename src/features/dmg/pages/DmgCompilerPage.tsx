import clsx from "clsx";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { PageCrumb } from "@/app/components/PageChrome";
import { dmgCompilerTool } from "@/features/tools/catalog";
import { ToolCrumb } from "@/features/tools/components/ToolCrumb";
import { ToolPageBody } from "@/features/tools/components/ToolPageBody";
import { translation } from "@/i18n/translation";
import { MonoText } from "@/shared/typography";
import UiIcon from "@/shared/ui/icons/UiIcon";
import { LabelButton } from "@/shared/ui/LabelButton";

import { AppHeader } from "../components/AppHeader";
import { AppPickerDropzone } from "../components/AppPickerDropzone";
import { AppStatusTiles } from "../components/AppStatusTiles";
import { BuildForm } from "../components/BuildForm";
import { BuildOutcome } from "../components/BuildOutcome";
import { MacOnlyNotice } from "../components/MacOnlyNotice";
import { WarningNotice } from "../components/WarningNotice";
import { useDmgCompiler } from "../hooks/use-dmg-compiler";
import { dmgLabels } from "../labels";

/**
 * DMG compiler: a built `.app` in, a disk image anyone can install from out.
 *
 * Dressed like the rest of the tools — one bordered panel on `bg-soft`, the
 * tool's own colour on its icon, and the same radii the other pages use. This
 * file is the shell only: the drop target, the panel, and which of its two
 * states is showing. Everything with markup of its own lives in `../components`.
 */
export function DmgCompilerPage() {
	const { i18n } = useTranslation();
	const [dragging, setDragging] = useState(false);
	const compiler = useDmgCompiler();
	const { app, progress, result, error, building, chooseApp, reset } = compiler;

	if (globalThis.lazify.platform !== "darwin") return <MacOnlyNotice />;

	return (
		// A tool fills the window and scrolls its own content, the way the rest of
		// the tool pages do.
		<div className="flex h-full min-h-0 flex-col">
			<ToolCrumb tool={dmgCompilerTool} />

			{/* The shell already names the page, so the breadcrumb tail carries what
          is being worked on instead of repeating the title. */}
			{app ? (
				<PageCrumb>
					<UiIcon name="arrow-right" className="h-3 w-3 shrink-0 text-muted" />
					<MonoText as="span" title={app.suggestedFileName} className="truncate text-[11px] text-muted">
						{app.suggestedFileName}
					</MonoText>
				</PageCrumb>
			) : null}

			<ToolPageBody>
				{/* ── The framed surface ───────────────────────────────────────────── */}
				<section
					onDragOver={(event) => {
						event.preventDefault();
						if (!building) setDragging(true);
					}}
					onDragLeave={() => setDragging(false)}
					onDrop={(event) => {
						event.preventDefault();
						setDragging(false);
					}}
					className={clsx(
						"@container relative rounded-xl bg-soft/50 [&_button]:focus-visible:outline-2 [&_button]:focus-visible:outline-offset-2 [&_button]:focus-visible:outline-accent [&_button]:pointer-coarse:min-h-11",
						app && "border p-4",
						"transition-colors duration-200",
						dragging ? "border-accent bg-accent/4" : "border-border",
					)}
				>
					{/* The breadcrumb already names the tool, so the header waits until it
            has something of its own to say: which app was picked, its version
            and its icon. Empty, the panel is only the target. */}
					{app ? (
						<>
							<div className="flex flex-wrap items-center gap-2">
								<AppHeader app={app} building={building} onChangeApp={() => void chooseApp()} />
								{!building && !result && !error ? (
									<LabelButton label={translation.DmgCompiler.StartOver} onClick={reset} />
								) : null}
							</div>
							<AppStatusTiles sizeBytes={app.sizeBytes} />

							<div className="mt-4 border-t border-border pt-4">
								<BuildForm {...compiler} app={app} step={progress?.step ?? ""} />
							</div>
						</>
					) : (
						<AppPickerDropzone dragging={dragging} onChoose={() => void chooseApp()} />
					)}
				</section>

				{/* Something picked that could not be used. Build failures live on `result`. */}
				{error ? <WarningNotice title={app ? undefined : dmgLabels(i18n.language).pick} message={error} /> : null}

				{result ? <BuildOutcome result={result} /> : null}
			</ToolPageBody>
		</div>
	);
}
