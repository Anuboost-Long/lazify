import clsx from "clsx";
import { useTranslation } from "react-i18next";

import { SmallText } from "@/shared/typography";
import UiIcon from "@/shared/ui/icons/UiIcon";

import { dmgLabels } from "../labels";
import { BUILD_STEPS, buildStepIndex } from "../utils/build-steps";

interface BuildProgressProps {
	step: string;
	detail?: string;
}

/**
 * Three real steps, each named while it runs, with the set drawn as a track.
 *
 * No percentage: `hdiutil` reports none, and one that jumps from 40% to done is
 * worse than not claiming to know.
 */
export function BuildProgress({ step, detail }: Readonly<BuildProgressProps>) {
	const { t, i18n } = useTranslation();
	const stepIndex = buildStepIndex(step);
	const active = BUILD_STEPS[stepIndex].step === step;

	return (
		<div className="flex flex-col gap-2" role="status">
			<div className="flex items-center gap-2">
				<UiIcon name="refresh-circle" className="h-3.5 w-3.5 motion-safe:animate-spin text-accent" />
				<SmallText className="text-text!">
					{active ? t(BUILD_STEPS[stepIndex].label) : dmgLabels(i18n.language).wait}
				</SmallText>
				{detail ? (
					<SmallText title={detail} tone="muted" className="min-w-0 truncate">
						{detail}
					</SmallText>
				) : null}
			</div>

			<div className="flex gap-1.5" aria-hidden>
				{BUILD_STEPS.map((segment, index) => (
					<span
						key={segment.step}
						className={clsx(
							"h-1 flex-1 rounded-sm",
							index < stepIndex && "bg-muted",
							active && index === stepIndex && "bg-accent",
							(index > stepIndex || (!active && index === stepIndex)) && "bg-border",
						)}
					/>
				))}
			</div>
		</div>
	);
}
