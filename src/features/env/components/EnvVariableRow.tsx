import clsx from "clsx";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import type { EnvVariable, EnvVariablePatch } from "@/shared/types/lazify";
import { CaptionText, MonoText } from "@/shared/typography";
import { TextInput } from "@/shared/ui/form/FormInput";
import { IconButton } from "@/shared/ui/IconButton";
import { Switch } from "@/shared/ui/Switch";

import { VALID_KEY } from "../lib/env-key";
import { fieldKeys } from "../lib/field-keys";
import { EnvValueEditor } from "./EnvValueEditor";

interface EnvVariableRowProps {
	variable: EnvVariable;
	/** False masks the value; the name is never masked — it is not the secret. */
	revealed: boolean;
	busy: boolean;
	onToggle: (enabled: boolean) => void;
	onSave: (patch: EnvVariablePatch) => Promise<boolean>;
	onDelete: () => void;
}

/** Long enough to read as redacted, short enough not to reflow a narrow rail. */
const MASK = "••••••••••••";

export function EnvVariableRow({
	variable,
	revealed,
	busy,
	onToggle,
	onSave,
	onDelete,
}: Readonly<EnvVariableRowProps>) {
	const { t } = useTranslation();

	const [editing, setEditing] = useState(false);
	const [key, setKey] = useState(variable.key);
	const [value, setValue] = useState(variable.value);
	const [confirmingDelete, setConfirmingDelete] = useState(false);

	// A refresh — or someone else's edit — replaces the variable underneath an
	// open editor. Reset to what the file now says rather than keep typing over it.
	useEffect(() => {
		setKey(variable.key);
		setValue(variable.value);
		setEditing(false);
		setConfirmingDelete(false);
	}, [variable.key, variable.value]);

	const startEditing = () => {
		setKey(variable.key);
		setValue(variable.value);
		setEditing(true);
	};

	const trimmedKey = key.trim();
	const malformed = trimmedKey !== "" && !VALID_KEY.test(trimmedKey);

	const commit = async () => {
		if (trimmedKey === "" || malformed) return;

		const valueChanged = value !== variable.value;
		if (trimmedKey !== variable.key || valueChanged) {
			// An unchanged value stays out, so a rename can't undo a newer one on disk.
			const saved = await onSave(valueChanged ? { key: trimmedKey, value } : { key: trimmedKey });
			if (!saved) return;
		}
		setEditing(false);
	};

	if (editing) {
		return (
			<div className="bg-bg/60 p-3">
				<CaptionText tone="muted" className="mb-1 block font-medium leading-relaxed">
					{t(translation.EnvPane.Name)}
				</CaptionText>
				<TextInput
					size="sm"
					value={key}
					autoFocus
					spellCheck={false}
					aria-label={t(translation.EnvPane.Name)}
					placeholder={t(translation.EnvPane.NamePlaceholder)}
					inputClassName="font-mono text-xs"
					onChange={(event) => setKey(event.target.value.toUpperCase())}
					onKeyDown={fieldKeys(
						() => void commit(),
						() => setEditing(false),
					)}
				/>

				<CaptionText tone="muted" className="mb-1 mt-2 block font-medium leading-relaxed">
					{t(translation.EnvPane.Value)}
				</CaptionText>
				<EnvValueEditor
					value={value}
					onChange={setValue}
					onCommit={() => void commit()}
					onCancel={() => setEditing(false)}
				/>

				{malformed ? (
					<CaptionText tone="error" className="mt-2 block leading-relaxed">
						{t(translation.EnvPane.InvalidName)}
					</CaptionText>
				) : null}

				<div className="mt-2 flex items-center justify-end gap-1">
					<IconButton
						icon="xmark"
						title={t(translation.GlobalTerm.Cancel)}
						aria-label={t(translation.GlobalTerm.Cancel)}
						onClick={() => setEditing(false)}
					/>
					<IconButton
						icon="check-circle"
						title={t(translation.GlobalTerm.Save)}
						aria-label={t(translation.GlobalTerm.Save)}
						disabled={trimmedKey === "" || malformed || busy}
						onClick={() => void commit()}
						className="bg-accent/10 text-accent!"
					/>
				</div>
			</div>
		);
	}

	return (
		<div
			className={clsx(
				"group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 px-3 py-2 @min-[440px]:grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto]",
				"hover:bg-text/5 focus-within:bg-text/5",
			)}
		>
			<div className="contents">
				<MonoText
					as="span"
					className={clsx(
						"col-start-1 row-start-1 min-w-0 truncate font-semibold leading-relaxed",
						variable.enabled ? "text-text!" : "text-muted! line-through decoration-muted/50",
					)}
					title={variable.key}
				>
					{variable.key}
				</MonoText>

				{/* Every control, including the switch, appears only under the pointer.
            The groups above already say which variables are on, so a switch per
            row was restating that eight times in accent green — state to read,
            not a control to use. Reaching for one reveals it. */}
				<div className="col-start-2 row-start-1 flex items-center gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 pointer-coarse:opacity-100 pointer-coarse:[&>label]:size-11 pointer-coarse:[&>label]:justify-center pointer-coarse:[&>label>span:last-child]:left-2.5 @min-[440px]:col-start-3">
					{confirmingDelete ? (
						<>
							<IconButton
								icon="xmark"
								title={t(translation.GlobalTerm.Cancel)}
								aria-label={t(translation.GlobalTerm.Cancel)}
								onClick={() => setConfirmingDelete(false)}
							/>
							<IconButton
								icon="trash"
								title={t(translation.EnvPane.ConfirmDelete)}
								aria-label={t(translation.EnvPane.ConfirmDelete)}
								disabled={busy}
								onClick={() => {
									setConfirmingDelete(false);
									onDelete();
								}}
								className="text-error!"
							/>
						</>
					) : (
						<>
							<IconButton
								icon="edit"
								title={t(translation.EnvPane.EditVariable)}
								aria-label={`${t(translation.EnvPane.EditVariable)} ${variable.key}`}
								disabled={busy}
								onClick={startEditing}
							/>
							<IconButton
								icon="trash"
								title={t(translation.GlobalTerm.Delete)}
								aria-label={`${t(translation.GlobalTerm.Delete)} ${variable.key}`}
								disabled={busy}
								onClick={() => setConfirmingDelete(true)}
							/>
						</>
					)}

					<Switch
						tone="quiet"
						checked={variable.enabled}
						disabled={busy}
						label={
							variable.enabled
								? `${t(translation.EnvPane.Disable)} ${variable.key}`
								: `${t(translation.EnvPane.Enable)} ${variable.key}`
						}
						onChange={onToggle}
					/>
				</div>
			</div>

			<MonoText
				as="span"
				className="col-span-full truncate leading-relaxed @min-[440px]:col-span-1 @min-[440px]:col-start-2 @min-[440px]:row-start-1"
				title={revealed ? variable.value : undefined}
			>
				{revealed ? variable.value || t(translation.EnvPane.EmptyValue) : MASK}
			</MonoText>

			{variable.comment ? (
				<CaptionText tone="muted" className="col-span-full truncate leading-relaxed @min-[440px]:col-span-2">
					{`# ${variable.comment}`}
				</CaptionText>
			) : null}
		</div>
	);
}
