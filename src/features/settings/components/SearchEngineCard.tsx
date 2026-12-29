import clsx from "clsx";
import { useTranslation } from "react-i18next";

import type { SearchEngine } from "@/shared/lib/search-engines";
import { BodyText, SmallText } from "@/shared/typography";
import UiIcon from "@/shared/ui/icons/UiIcon";

import { SETTINGS_CHOICE } from "./settings-layout";

interface SearchEngineCardProps {
	engine: SearchEngine;
	selected: boolean;
	onSelect: () => void;
}

export function SearchEngineCard({ engine, selected, onSelect }: Readonly<SearchEngineCardProps>) {
	const { t } = useTranslation();

	return (
		<button type="button" onClick={onSelect} aria-pressed={selected} className={SETTINGS_CHOICE}>
			<span
				className={clsx(
					"flex size-7 shrink-0 items-center justify-center rounded-lg",
					"text-xl font-semibold",
					engine.markClassName,
				)}
			>
				{engine.iconSrc ? <img src={engine.iconSrc} alt="" className="size-7 object-contain" /> : engine.mark}
			</span>

			<div className="min-w-0">
				<BodyText className="font-semibold">{engine.name}</BodyText>
				<SmallText className="mt-0.5 block leading-5">{t(engine.descriptionKey)}</SmallText>
			</div>
			{selected && <UiIcon name="check-circle" className="ml-auto size-4 shrink-0 text-accent" />}
		</button>
	);
}
