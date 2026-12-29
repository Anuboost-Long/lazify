import clsx from "clsx";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { errorMessage } from "@/platform/error-message";
import { BodyText, SmallText, MonoText, PillText } from "@/shared/typography";
import { CodeField } from "@/shared/ui/code/CodeField";
import UiIcon from "@/shared/ui/icons/UiIcon";
import { LabelButton } from "@/shared/ui/LabelButton";

import type { DmgResult } from "../hooks/use-dmg-compiler";
import { dmgLabels } from "../labels";
import { formatSize } from "../utils/format-size";

interface BuildOutcomeProps {
	result: DmgResult;
}

/** What the build produced: the image and where it went, or why there is none. */
export function BuildOutcome({ result }: Readonly<BuildOutcomeProps>) {
	const { t, i18n } = useTranslation();
	const [revealError, setRevealError] = useState<string | null>(null);

	async function reveal() {
		setRevealError(null);

		try {
			await globalThis.lazify.revealInFileManager(result.outputPath);
		} catch (cause) {
			setRevealError(errorMessage(cause));
		}
	}

	if (!result.success) {
		return (
			<section className="flex flex-wrap gap-3 rounded-xl border border-border bg-soft/50 p-4 items-start" role="alert">
				<span className="text-error">
					<UiIcon name="warning-triangle" className="h-5 w-5" />
				</span>

				<div className="min-w-0 flex-[1_1_12rem]">
					<BodyText className="font-semibold text-text!">{t(translation.DmgCompiler.FailedTitle)}</BodyText>
					<SmallText tone="muted">{dmgLabels(i18n.language).retry}</SmallText>

					{/* The tool's own words: `hdiutil` failures are specific, and
              paraphrasing them would only hide which one happened. */}
					<CodeField
						className={clsx(
							"mt-2 max-h-40 overflow-auto font-mono",
							"select-text border-t border-border pt-2 [overflow-wrap:anywhere]",
							"text-[11px] leading-relaxed text-muted whitespace-pre-wrap",
						)}
					>
						{result.message}
					</CodeField>
				</div>
			</section>
		);
	}

	return (
		<section className="flex flex-wrap gap-3 rounded-xl border border-border bg-soft/50 p-4 items-center" role="status">
			<span className={result.warning ? "text-warning" : "text-success"}>
				<UiIcon name={result.warning ? "warning-triangle" : "check-circle"} className="h-5 w-5" />
			</span>

			<div className="min-w-0 flex-[1_1_12rem]">
				<div className="flex flex-wrap items-center gap-2">
					<BodyText className="font-semibold text-text!">
						{t(result.warning ? translation.DmgCompiler.WarningTitle : translation.DmgCompiler.BuiltTitle)}
					</BodyText>
					<PillText as="span" className="text-muted!">
						{formatSize(result.sizeBytes)}
					</PillText>
				</div>

				<MonoText as="span" title={result.outputPath} className="mt-0.5 block truncate text-[11px] text-muted">
					{result.outputPath}
				</MonoText>
				{result.warning ? <SmallText className="mt-1 [overflow-wrap:anywhere]">{result.warning}</SmallText> : null}
				{revealError ? (
					<SmallText tone="error" className="mt-1 [overflow-wrap:anywhere]">
						{revealError}
					</SmallText>
				) : null}
			</div>

			<LabelButton
				label={translation.DmgCompiler.RevealDmg}
				icon="folder"
				variant="accent"
				className="pointer-coarse:min-h-11 focus-visible:outline-2 focus-visible:outline-accent"
				onClick={() => void reveal()}
			/>
		</section>
	);
}
