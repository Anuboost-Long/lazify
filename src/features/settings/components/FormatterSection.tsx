import clsx from "clsx";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { errorMessage } from "@/platform/error-message";
import { useFormatterSettings } from "@/shared/hooks/use-formatter";
import type { FormatterDefaults } from "@/shared/lib/formatting";
import { MonoText, SmallText } from "@/shared/typography";
import { useHighlightedLines } from "@/shared/ui/code/CodeText";

import { settingsLabels } from "./labels";
import { SectionLabel } from "./SectionLabel";
import { SelectChip } from "./SelectChip";
import { SettingRow } from "./SettingRow";
import { SETTINGS_PANEL } from "./settings-layout";
import { ToggleSwitch } from "./ToggleSwitch";

/** A width or an indent, stepped rather than typed — both have a sane range. */
function StepNumber({
	label,
	value,
	min,
	max,
	step,
	onChange,
}: Readonly<{
	label: string;
	value: number;
	min: number;
	max: number;
	step: number;
	onChange: (next: number) => void;
}>) {
	const { t } = useTranslation();
	const set = (next: number) => onChange(Math.min(max, Math.max(min, next)));

	return (
		<div className={clsx("flex items-center gap-1 rounded-lg border border-border bg-bg", "min-h-9 px-1")}>
			<button
				type="button"
				aria-label={`${t(translation.GlobalTerm.Decrease)} ${label}`}
				onClick={() => set(value - step)}
				disabled={value <= min}
				className={clsx(
					"flex h-7 w-7 items-center justify-center rounded-md",
					"text-muted transition-colors",
					"hover:bg-text/10 hover:text-text disabled:opacity-40 disabled:hover:bg-transparent",
				)}
			>
				<span aria-hidden>−</span>
			</button>
			<MonoText as="span" className="text-text! w-8 text-center text-[13px]">
				{value}
			</MonoText>
			<button
				type="button"
				aria-label={`${t(translation.GlobalTerm.Increase)} ${label}`}
				onClick={() => set(value + step)}
				disabled={value >= max}
				className={clsx(
					"flex h-7 w-7 items-center justify-center rounded-md",
					"text-muted transition-colors",
					"hover:bg-text/10 hover:text-text disabled:opacity-40 disabled:hover:bg-transparent",
				)}
			>
				<span aria-hidden>+</span>
			</button>
		</div>
	);
}

/** The fallback rules, applied to a snippet, so a change is visible not described. */
function SamplePreview({ defaults }: Readonly<{ defaults: FormatterDefaults }>) {
	const { t, i18n } = useTranslation();
	const [code, setCode] = useState("");
	const [problem, setProblem] = useState<string | null>(null);

	useEffect(() => {
		let cancelled = false;

		void globalThis.lazify
			.formatSample(defaults)
			.then((next) => {
				if (cancelled) return;
				setCode(next);
				setProblem(null);
			})
			.catch((error: unknown) => {
				if (!cancelled) setProblem(errorMessage(error));
			});

		return () => {
			cancelled = true;
		};
	}, [defaults]);

	const lines = useHighlightedLines(code.replace(/\n$/, ""), "typescript");
	/** A line of a sample is identified by where it sits, so number them once. */
	const numbered = lines.map((line, index) => ({ number: index + 1, line }));
	const indent = defaults.useTabs ? "tab" : `${defaults.tabWidth}sp`;

	return (
		<div className="overflow-hidden rounded-xl border border-border bg-terminal">
			<div className="flex items-center justify-between border-b border-border px-4 py-2">
				<SmallText as="span" className="text-muted!">
					{t(translation.Settings.FormatPreview)}
				</SmallText>
				<MonoText as="span" className="text-muted! text-[11px]">
					{`${defaults.printWidth}c · ${indent}`}
				</MonoText>
			</div>

			{problem ? (
				<SmallText role="alert" tone="error" className="px-4 py-3">
					{settingsLabels(i18n.language).previewFailed} — {problem}
				</SmallText>
			) : (
				<pre className="overflow-x-auto px-4 py-3">
					<code className="block font-mono text-[12.5px] leading-[1.6]">
						{numbered.map(({ number, line }) => (
							<span key={number} className="block whitespace-pre">
								{line}
							</span>
						))}
					</code>
				</pre>
			)}
		</div>
	);
}

export function FormatterSection() {
	const { t, i18n } = useTranslation();
	const copy = settingsLabels(i18n.language);
	const { mode, organizeImports, defaults, setMode, setOrganizeImports, setDefaults } = useFormatterSettings();

	if (!defaults) return null;

	const automatic = mode === "auto";

	return (
		<div className="flex flex-col gap-6">
			<div>
				<SectionLabel>{t(translation.Settings.FormatWhen)}</SectionLabel>
				<div className={SETTINGS_PANEL}>
					<div>
						<SettingRow
							label={t(translation.Settings.FormatAuto)}
							description={t(automatic ? translation.Settings.FormatAutoDesc : translation.Settings.FormatManualDesc)}
						>
							<ToggleSwitch enabled={automatic} onChange={(next) => setMode(next ? "auto" : "manual")} />
						</SettingRow>
					</div>

					<div>
						<SettingRow
							label={t(translation.Settings.FormatOrganizeImports)}
							description={t(translation.Settings.FormatOrganizeImportsDesc)}
						>
							<ToggleSwitch enabled={organizeImports} onChange={setOrganizeImports} />
						</SettingRow>
					</div>
				</div>
			</div>

			<div>
				<SectionLabel description={t(translation.Settings.FormatDefaultsDesc)}>
					{t(translation.Settings.FormatDefaults)}
				</SectionLabel>

				<div className={SETTINGS_PANEL}>
					<div>
						<SettingRow label={t(translation.Settings.FormatPrintWidth)} description={copy.printWidth}>
							<StepNumber
								label={t(translation.Settings.FormatPrintWidth)}
								value={defaults.printWidth}
								min={40}
								max={200}
								step={10}
								onChange={(printWidth) => setDefaults({ printWidth })}
							/>
						</SettingRow>
					</div>

					<div>
						<SettingRow label={t(translation.Settings.FormatTabWidth)} description={copy.tabWidth}>
							<StepNumber
								label={t(translation.Settings.FormatTabWidth)}
								value={defaults.tabWidth}
								min={1}
								max={8}
								step={1}
								onChange={(tabWidth) => setDefaults({ tabWidth })}
							/>
						</SettingRow>
					</div>

					<div>
						<SettingRow label={t(translation.Settings.FormatUseTabs)}>
							<ToggleSwitch enabled={defaults.useTabs} onChange={(useTabs) => setDefaults({ useTabs })} />
						</SettingRow>
					</div>

					<div>
						<SettingRow label={t(translation.Settings.FormatSemi)}>
							<ToggleSwitch enabled={defaults.semi} onChange={(semi) => setDefaults({ semi })} />
						</SettingRow>
					</div>

					<div>
						<SettingRow label={t(translation.Settings.FormatSingleQuote)}>
							<ToggleSwitch enabled={defaults.singleQuote} onChange={(singleQuote) => setDefaults({ singleQuote })} />
						</SettingRow>
					</div>

					<div>
						<SettingRow label={t(translation.Settings.FormatBracketSpacing)}>
							<ToggleSwitch
								enabled={defaults.bracketSpacing}
								onChange={(bracketSpacing) => setDefaults({ bracketSpacing })}
							/>
						</SettingRow>
					</div>

					<div>
						<SettingRow label={t(translation.Settings.FormatTrailingComma)} description={copy.trailingComma}>
							<SelectChip
								value={defaults.trailingComma}
								onChange={(id) => setDefaults({ trailingComma: id as FormatterDefaults["trailingComma"] })}
								options={[
									{ id: "none", label: t(translation.Settings.FormatTrailingNone) },
									{ id: "es5", label: t(translation.Settings.FormatTrailingEs5) },
									{ id: "all", label: t(translation.Settings.FormatTrailingAll) },
								]}
							/>
						</SettingRow>
					</div>
				</div>
			</div>

			<SamplePreview defaults={defaults} />
		</div>
	);
}
