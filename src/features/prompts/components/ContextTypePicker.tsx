import clsx from "clsx";
import { useTranslation } from "react-i18next";

import { CONTEXT_TYPES, type ContextTypeId } from "@/features/prompts/lib/context-types";
import { CaptionText, SmallText } from "@/shared/typography";

interface ContextTypePickerProps {
	selected: ContextTypeId;
	onSelect: (type: ContextTypeId) => void;
}

/** Which kind of context this is — chosen first, since it decides the fields. */
export function ContextTypePicker({ selected, onSelect }: Readonly<ContextTypePickerProps>) {
	const { t } = useTranslation();

	return (
		<div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
			{CONTEXT_TYPES.map((type) => {
				const active = type.id === selected;

				return (
					<button
						key={type.id}
						type="button"
						onClick={() => onSelect(type.id)}
						aria-pressed={active}
						className={clsx(
							"rounded-lg px-3 py-2 text-left focus-visible:outline-accent",
							active ? "bg-accent/10" : "hover:bg-text/5",
						)}
					>
						<SmallText className="block font-semibold text-text!">
							{active && <span aria-hidden="true">✓ </span>}
							{t(type.label)}
						</SmallText>
						<CaptionText tone="muted" className="mt-0.5 block leading-5">
							{t(type.description)}
						</CaptionText>
					</button>
				);
			})}
		</div>
	);
}
