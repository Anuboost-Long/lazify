import clsx from "clsx";
import { useRef } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import UiIcon from "@/shared/ui/icons/UiIcon";

import type { FormEntry } from "../types";

interface FormBodyRowsProps {
	entries: FormEntry[];
	readOnly?: boolean;
	onChange: (entries: FormEntry[]) => void;
}

const INPUT_CLASS = clsx(
	"h-8 pointer-coarse:min-h-11 min-w-0 rounded-lg border border-border bg-bg/45 px-2.5 font-mono text-xs text-text",
	"outline-hidden placeholder:text-muted/70 focus:border-accent",
);

const fileName = (value: string) => value.split(/[\\/]/).pop() ?? value;

export function FormBodyRows({ entries, readOnly = false, onChange }: Readonly<FormBodyRowsProps>) {
	const { t } = useTranslation();

	const replace = (index: number, entry: Partial<FormEntry>) =>
		onChange(entries.map((current, at) => (at === index ? { ...current, ...entry } : current)));

	const latest = useRef({ entries, onChange });
	latest.current = { entries, onChange };

	/** The rows may have changed, or belong to another request, by the time a file is chosen. */
	const chooseFile = (index: number) => {
		const asked = entries[index];

		void globalThis.lazify
			.chooseUploadFile()
			.then((filePath) => {
				if (!filePath || !latest.current.entries.includes(asked)) return;

				latest.current.onChange(
					latest.current.entries.map((entry) =>
						entry === asked ? { ...entry, value: filePath, kind: "file" } : entry,
					),
				);
			})
			.catch(() => undefined);
	};

	return (
		<div className="flex flex-col gap-2">
			{entries.map((entry, index) => (
				// NOSONAR: a form entry is a position in the request contract and carries no id of its own
				<div key={index} className="flex items-center gap-2">
					<input
						value={entry.name}
						readOnly={readOnly}
						spellCheck={false}
						autoComplete="off"
						aria-label={t(translation.ApiStudio.FieldName)}
						placeholder={t(translation.ApiStudio.FieldName)}
						onChange={(event) => replace(index, { name: event.target.value })}
						className={clsx(INPUT_CLASS, "w-2/5")}
					/>

					{entry.kind === "file" ? (
						<button
							type="button"
							disabled={readOnly}
							onClick={() => chooseFile(index)}
							title={entry.value}
							aria-label={t(translation.ApiStudio.FieldValue)}
							className={clsx(
								INPUT_CLASS,
								"flex flex-1 items-center gap-1.5 text-left text-accent hover:border-accent/50",
							)}
						>
							<UiIcon name="page" className="h-3.5 w-3.5 shrink-0" />
							<span title={entry.value ? fileName(entry.value) : undefined} className="truncate">
								{entry.value ? fileName(entry.value) : t(translation.ApiStudio.ChooseFile)}
							</span>
						</button>
					) : (
						<input
							value={entry.value}
							readOnly={readOnly}
							spellCheck={false}
							autoComplete="off"
							aria-label={t(translation.ApiStudio.FieldValue)}
							placeholder={t(translation.ApiStudio.FieldValue)}
							onChange={(event) => replace(index, { value: event.target.value })}
							className={clsx(INPUT_CLASS, "flex-1")}
						/>
					)}

					<button
						type="button"
						hidden={readOnly}
						aria-pressed={entry.kind === "file"}
						title={t(translation.ApiStudio.SendAsFile)}
						aria-label={`${t(translation.ApiStudio.SendAsFile)} ${entry.name || index + 1}`}
						onClick={() => (entry.kind === "file" ? replace(index, { kind: "text", value: "" }) : chooseFile(index))}
						className={clsx(
							"flex size-8 pointer-coarse:size-11 shrink-0 items-center justify-center rounded-lg border transition-colors",
							entry.kind === "file"
								? "border-accent/50 bg-accent/8 text-accent"
								: "border-border text-muted hover:text-text",
						)}
					>
						<UiIcon name="import" className="h-3.5 w-3.5" />
					</button>

					<button
						type="button"
						hidden={readOnly}
						title={t(translation.ApiStudio.RemoveField)}
						aria-label={t(translation.ApiStudio.RemoveField)}
						onClick={() => onChange(entries.filter((_, at) => at !== index))}
						className="flex size-8 pointer-coarse:size-11 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-text/6 hover:text-text"
					>
						<UiIcon name="xmark" className="h-3.5 w-3.5" />
					</button>
				</div>
			))}

			<button
				type="button"
				hidden={readOnly}
				onClick={() => onChange([...entries, { name: "", value: "", kind: "text" }])}
				className={clsx(
					"flex h-8 w-fit items-center gap-1.5 rounded-lg border border-dashed border-border",
					"px-2.5 text-xs font-medium text-muted transition-colors hover:border-accent/50 hover:text-text",
				)}
			>
				<UiIcon name="plus" className="h-3.5 w-3.5" />
				{t(translation.ApiStudio.AddField)}
			</button>
		</div>
	);
}
