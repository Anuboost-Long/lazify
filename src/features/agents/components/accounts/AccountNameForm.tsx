import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { TextInput } from "@/shared/ui/form/FormInput";
import { LabelButton } from "@/shared/ui/LabelButton";

export function AccountNameForm({
	initial,
	submitLabel,
	otherLabels,
	onSubmit,
	onCancel,
}: Readonly<{
	initial: string;
	/** Translation key of the verb on the submit button. */
	submitLabel: string;
	otherLabels: readonly string[];
	onSubmit: (name: string) => Promise<void> | void;
	onCancel: () => void;
}>) {
	const { t } = useTranslation();
	const [draft, setDraft] = useState(initial);
	const input = useRef<HTMLInputElement>(null);
	const name = draft.trim();
	const taken = otherLabels.some((label) => label.toLowerCase() === name.toLowerCase());
	const submit = () => {
		if (name && !taken) void onSubmit(name);
	};

	useEffect(() => {
		input.current?.focus();
		input.current?.select();
	}, []);

	return (
		<form
			className="flex flex-col gap-1"
			onSubmit={(event) => {
				event.preventDefault();
				submit();
			}}
		>
			<div className="flex items-center gap-2">
				<TextInput
					ref={input}
					size="sm"
					value={draft}
					onChange={(event) => setDraft(event.target.value)}
					onKeyDown={(event) => {
						if (event.key !== "Escape") return;
						event.stopPropagation();
						onCancel();
					}}
					placeholder={t(translation.Agents.AccountName)}
					aria-label={t(translation.Agents.AccountName)}
					aria-invalid={taken}
					wrapperClassName="min-w-0 flex-1"
				/>
				<LabelButton label={submitLabel} variant="accent" disabled={!name || taken} onClick={submit} />
				<LabelButton label={translation.GlobalTerm.Cancel} onClick={onCancel} />
			</div>
			{taken ? (
				<p role="alert" className="text-xs text-error">
					{t(translation.Agents.AccountNameTaken)}
				</p>
			) : null}
		</form>
	);
}
