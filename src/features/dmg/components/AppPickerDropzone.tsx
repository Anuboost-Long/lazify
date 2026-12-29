import clsx from "clsx";
import { useTranslation } from "react-i18next";

import { dmgCompilerTool } from "@/features/tools/catalog";
import { toolColorVars } from "@/features/tools/lib/tool-colors";
import { translation } from "@/i18n/translation";
import { CaptionText, CardTitle } from "@/shared/typography";
import UiIcon from "@/shared/ui/icons/UiIcon";

import { FlowHint } from "./FlowHint";

interface AppPickerDropzoneProps {
	dragging: boolean;
	onChoose: () => void;
}

/**
 * Nothing picked yet.
 *
 * A bounded, dashed target rather than text floating in an open panel: the one
 * thing this state has to say is "the app goes here", and a drop target that
 * does not look like one says it badly.
 */
export function AppPickerDropzone({ dragging, onChoose }: Readonly<AppPickerDropzoneProps>) {
	const { t } = useTranslation();

	return (
		<button
			type="button"
			onClick={onChoose}
			style={toolColorVars(dmgCompilerTool)}
			className={clsx(
				"grid w-full grid-cols-[auto_1fr] items-center gap-x-3 gap-y-4",
				"rounded-xl border border-dashed px-5 py-6 text-left",
				"outline-hidden transition-colors duration-200",
				"focus-visible:ring-2 focus-visible:ring-accent/60",
				dragging
					? "border-(--tool) bg-(--tool-tile)"
					: "border-border hover:border-(--tool-border) hover:bg-(--tool-tile)",
			)}
		>
			<span className="text-(--tool)">
				<UiIcon name={dragging ? "package" : "hard-drive"} filled={dragging} className="h-5 w-5" />
			</span>

			<div className="flex flex-col gap-1">
				<CardTitle className="text-text!">
					{t(dragging ? translation.DmgCompiler.DropNow : translation.DmgCompiler.ChooseApp)}
				</CardTitle>

				<CaptionText tone="muted" className="leading-relaxed">
					{t(translation.DmgCompiler.ChooseAppHint)}
				</CaptionText>
			</div>

			<FlowHint />
		</button>
	);
}
