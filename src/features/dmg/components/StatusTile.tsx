import { useTranslation } from "react-i18next";

import { MonoText, PillText, SmallText } from "@/shared/typography";

interface StatusTileProps {
	label: string;
	value: string;
	title?: string;
	/** Sizes and formats are data; a description of the layout is not. */
	mono?: boolean;
}

/** One compact fact about the picked bundle. */
export function StatusTile({ label, value, title, mono = true }: Readonly<StatusTileProps>) {
	const { t } = useTranslation();

	return (
		<div title={title ?? value} className="min-w-0">
			<PillText as="span" className="block text-muted!">
				{t(label)}
			</PillText>
			{mono ? (
				<MonoText as="span" className="block text-xs text-text">
					{value}
				</MonoText>
			) : (
				<SmallText as="span" className="block text-text!">
					{value}
				</SmallText>
			)}
		</div>
	);
}
