import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import type { UiIconName } from "@/shared/ui/icons/UiIcon";
import { SegmentedTabs, type SegmentedTab } from "@/shared/ui/SegmentedTabs";

import type { LensAvailability, LensGap, LensId } from "../../lib/lens-model";

const T = translation.CodeAtlas;

const LENS_LABELS: Record<LensId, string> = {
	screens: T.LensScreens,
	apis: T.LensApis,
	journeys: T.LensJourneys,
	files: T.LensFiles,
};

const LENS_ICONS: Record<LensId, UiIconName> = {
	screens: "multi-window",
	apis: "globe",
	journeys: "activity",
	files: "folder",
};

const GAP_LABELS: Record<LensGap, string> = {
	noRecords: T.LensGapNoRecords,
	noScreens: T.LensGapNoScreens,
	noApis: T.LensGapNoApis,
	noJourneys: T.LensGapNoJourneys,
};

interface LensSwitchProps {
	lenses: LensAvailability[];
	active: LensId;
	onSelect: (id: LensId) => void;
}

/** The ways to read a project. One with nothing to show stays, greyed, and says why on hover. */
export function LensSwitch({ lenses, active, onSelect }: Readonly<LensSwitchProps>) {
	const { t } = useTranslation();
	const tabs = lenses.map((lens): SegmentedTab<LensId> => ({
		id: lens.id,
		label: LENS_LABELS[lens.id],
		icon: LENS_ICONS[lens.id],
		badge: lens.count || undefined,
		disabled: Boolean(lens.gap),
		hint: lens.gap ? t(GAP_LABELS[lens.gap]) : undefined,
	}));
	return (
		<fieldset className="m-0 min-w-0 border-0 p-0">
			<legend className="sr-only">{t(T.LensLabel)}</legend>
			<SegmentedTabs size="compact" active={active} onSelect={onSelect} tabs={tabs} />
		</fieldset>
	);
}
