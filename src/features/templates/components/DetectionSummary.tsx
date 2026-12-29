import { useTranslation } from "react-i18next";

import { useTemplateLabels } from "@/features/templates/labels";
import { translation } from "@/i18n/translation";
import { formatStackLabel } from "@/shared/lib/stack-label";
import type { StackDetectionResult } from "@/shared/types/lazify";
import { BodyText, SmallText } from "@/shared/typography";

interface DetectionSummaryProps {
	stackDetection: StackDetectionResult;
}

function formatConfidence(confidence: number) {
	return `${Math.round(confidence * 100)}%`;
}

export function DetectionSummary({ stackDetection }: Readonly<DetectionSummaryProps>) {
	const { t } = useTranslation();

	const labels = useTemplateLabels();

	return (
		<section className="p-4">
			<dl className="grid grid-cols-2 gap-3 @2xl:grid-cols-4">
				<div>
					<SmallText as="dt">{t(translation.ImportProject.DetectedStack)}</SmallText>
					<BodyText as="dd" className="mt-1 font-semibold">
						{formatStackLabel(stackDetection.stack)}
						<SmallText as="span" className="block font-normal tabular-nums">
							{t(translation.ImportProject.Confidence, {
								value: formatConfidence(stackDetection.confidence),
							})}
						</SmallText>
					</BodyText>
				</div>
				{[
					[translation.ImportProject.Framework, stackDetection.framework],
					[translation.ImportProject.MetaFramework, stackDetection.metaFramework],
					[translation.ImportProject.PackageManager, stackDetection.packageManager],
				].map(([label, value]) => (
					<div key={label}>
						<SmallText as="dt">{t(label)}</SmallText>
						<BodyText as="dd" tone={value === "unknown" ? "muted" : "text"} className="mt-1">
							{formatStackLabel(value)}
						</BodyText>
					</div>
				))}
			</dl>

			{stackDetection.reasons.length > 0 ? (
				<SmallText className="mt-3">{stackDetection.reasons.join(". ")}.</SmallText>
			) : null}
			{stackDetection.warnings.length > 0 ? (
				<div className="mt-3 border-l-2 border-warning pl-3">
					<BodyText className="font-medium">{labels.warning}</BodyText>
					<SmallText>{stackDetection.warnings.join(" ")}</SmallText>
				</div>
			) : null}
		</section>
	);
}
