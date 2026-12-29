import { useState } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { CaptionText } from "@/shared/typography";
import { TextInput } from "@/shared/ui/form/FormInput";
import { IconButton } from "@/shared/ui/IconButton";

import { VALID_KEY } from "../lib/env-key";
import { fieldKeys } from "../lib/field-keys";
import { EnvValueEditor } from "./EnvValueEditor";

interface EnvAddFormProps {
	/** Keys of the uncommented variables, so a second active copy is flagged before it is written. */
	activeKeys: string[];
	busy: boolean;
	onAdd: (key: string, value: string) => Promise<boolean>;
	onCancel: () => void;
}

export function EnvAddForm({ activeKeys, busy, onAdd, onCancel }: Readonly<EnvAddFormProps>) {
	const { t } = useTranslation();

	const [key, setKey] = useState("");
	const [value, setValue] = useState("");

	const trimmed = key.trim();
	const duplicate = activeKeys.includes(trimmed);
	const malformed = trimmed !== "" && !VALID_KEY.test(trimmed);
	const problem = malformed ? t(translation.EnvPane.InvalidName) : null;

	const submit = async () => {
		if (trimmed === "" || problem) return;
		const added = await onAdd(trimmed, value);
		if (added) {
			setKey("");
			setValue("");
			onCancel();
		}
	};

	return (
		<div className="border-b border-border bg-bg/60 p-3">
			<TextInput
				size="sm"
				value={key}
				autoFocus
				spellCheck={false}
				aria-label={t(translation.EnvPane.Name)}
				placeholder={t(translation.EnvPane.NamePlaceholder)}
				inputClassName="font-mono text-xs"
				onChange={(event) => setKey(event.target.value.toUpperCase())}
				onKeyDown={fieldKeys(() => void submit(), onCancel)}
			/>
			<div className="mt-2">
				<EnvValueEditor value={value} onChange={setValue} onCommit={() => void submit()} onCancel={onCancel} />
			</div>

			{problem ? (
				<CaptionText tone="error" className="mt-2 block leading-relaxed">
					{problem}
				</CaptionText>
			) : null}
			{!problem && duplicate ? (
				<CaptionText tone="warning" className="mt-2 block leading-relaxed [overflow-wrap:anywhere]">
					{t(translation.EnvPane.DuplicateName, { name: trimmed })}
				</CaptionText>
			) : null}

			<div className="mt-2 flex items-center justify-end gap-1">
				<IconButton
					icon="xmark"
					title={t(translation.GlobalTerm.Cancel)}
					aria-label={t(translation.GlobalTerm.Cancel)}
					onClick={onCancel}
				/>
				<IconButton
					icon="check-circle"
					title={t(translation.GlobalTerm.Add)}
					aria-label={t(translation.GlobalTerm.Add)}
					disabled={trimmed === "" || problem !== null || busy}
					onClick={() => void submit()}
					className="bg-accent/10 text-accent!"
				/>
			</div>
		</div>
	);
}
