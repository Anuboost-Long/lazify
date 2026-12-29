import { useState } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { SmallText } from "@/shared/typography";
import { TextInput } from "@/shared/ui/form/FormInput";
import { IconButton } from "@/shared/ui/IconButton";

interface RequirementsFieldProps {
	requirements: string[];
	onChange: (requirements: string[]) => void;
}

/**
 * The structured half of a task.
 *
 * Requirements are typed as separate lines rather than left inside the prose,
 * because a list is the one thing the builder can turn into instructions
 * without guessing at what the sentence meant.
 */
export function RequirementsField({ requirements, onChange }: Readonly<RequirementsFieldProps>) {
	const { t } = useTranslation();
	const [draft, setDraft] = useState("");

	const add = () => {
		const value = draft.trim();
		if (!value) return;

		onChange([...requirements, value]);
		setDraft("");
	};

	return (
		<div className="flex flex-col gap-1.5">
			{requirements.map((requirement, index) => (
				<div key={`${requirement}-${index}`} className="flex items-center gap-2 border-b border-border py-1">
					<SmallText className="min-w-0 flex-1 text-text! wrap-anywhere">{requirement}</SmallText>
					<IconButton
						icon="xmark"
						onClick={() => onChange(requirements.filter((_item, at) => at !== index))}
						aria-label={t(translation.GlobalTerm.Remove)}
						className="size-8 shrink-0 pointer-coarse:size-11"
					/>
				</div>
			))}

			<div className="flex items-center gap-1.5">
				<TextInput
					size="sm"
					value={draft}
					onChange={(event) => setDraft(event.target.value)}
					onKeyDown={(event) => {
						if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
						event.preventDefault();
						add();
					}}
					placeholder={t(translation.PromptBuilder.RequirementPlaceholder)}
					className="min-w-0 flex-1 pointer-coarse:min-h-11"
				/>
				<IconButton
					icon="plus"
					onClick={add}
					disabled={!draft.trim()}
					aria-label={t(translation.GlobalTerm.Add)}
					className="size-8.5 shrink-0 border border-border pointer-coarse:size-11"
				/>
			</div>
		</div>
	);
}
