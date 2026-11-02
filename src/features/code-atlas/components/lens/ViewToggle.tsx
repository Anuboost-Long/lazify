import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { SegmentedTabs } from "@/shared/ui/SegmentedTabs";

const T = translation.CodeAtlas;

export type LensView = "scene" | "list";

const TABS = [
	{ id: "scene", label: T.ViewScene, icon: "network" },
	{ id: "list", label: T.ViewList, icon: "menu" },
] as const;

/** 3D board or plain lists: the same screens either way. */
export function ViewToggle({ view, onSelect }: Readonly<{ view: LensView; onSelect: (view: LensView) => void }>) {
	const { t } = useTranslation();
	return (
		<fieldset className="m-0 min-w-0 border-0 p-0">
			<legend className="sr-only">{t(T.ViewLabel)}</legend>
			<SegmentedTabs size="compact" active={view} onSelect={onSelect} tabs={[...TABS]} />
		</fieldset>
	);
}
