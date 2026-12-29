import { useContext, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { errorMessage } from "@/platform/error-message";
import { SmallText } from "@/shared/typography";
import { CodeSurface } from "@/shared/ui/code/CodeSurface";
import { getAssetDirectory, reloadHighlighter } from "@/shared/ui/code/highlighter/registry";
import type { ThemeOption } from "@/shared/ui/code/highlighter/types";
import { useCodeTheme } from "@/shared/ui/code/highlighter/use-highlighter";
import { SelectInput } from "@/shared/ui/form/SelectInput";
import { LabelButton } from "@/shared/ui/LabelButton";

import { settingsLabels } from "./labels";
import { SectionLabel } from "./SectionLabel";
import { SettingLabelId, SettingRow } from "./SettingRow";
import { SETTINGS_ACTION, SETTINGS_PANEL } from "./settings-layout";

/** Short enough to fit the preview box, wide enough to exercise a theme. */
const PREVIEW = `import { readFile } from "node:fs/promises";

/** Loads a manifest and falls back to an empty one. */
export async function loadManifest(path: string): Promise<Manifest> {
  try {
    const raw = await readFile(path, "utf8");
    return { ...EMPTY, ...JSON.parse(raw) } as Manifest;
  } catch (error) {
    console.warn(\`skipping \${path}\`, error);
    return EMPTY;
  }
}`;

function ThemeSelect({
	value,
	options,
	onChange,
}: Readonly<{ value: string; options: ThemeOption[]; onChange: (id: string) => void }>) {
	const labelId = useContext(SettingLabelId);
	// Grouped so a user's own drop-ins are never buried under 60 bundled themes.
	const choices = useMemo(() => {
		const inGroup = (group: string, themes: ThemeOption[]) =>
			themes.map(({ id, label }) => ({ value: id, label, group }));
		const bundled = options.filter((option) => option.source === "bundled");

		return [
			...(options.some((option) => option.id === value) ? [] : [{ value, label: value }]),
			...inGroup(
				"Yours",
				options.filter((option) => option.source === "user"),
			),
			...inGroup(
				"Dark",
				bundled.filter((option) => option.type === "dark"),
			),
			...inGroup(
				"Light",
				bundled.filter((option) => option.type === "light"),
			),
		];
	}, [options, value]);

	return (
		<SelectInput
			aria-labelledby={labelId}
			size="sm"
			className="w-56! max-w-full"
			value={value}
			options={choices}
			onChange={onChange}
		/>
	);
}

/**
 * Picks the TextMate theme used by every code pane, one per app appearance,
 * and points at the folder where extra themes and grammars can be dropped.
 */
export function CodeThemeSection() {
	const { t, i18n } = useTranslation();
	const { choice, options, setCodeTheme } = useCodeTheme();
	const [reloading, setReloading] = useState(false);
	const [problem, setProblem] = useState<string | null>(null);

	const directory = getAssetDirectory();
	const userCount = options.filter((option) => option.source === "user").length;

	function openFolder() {
		setProblem(null);
		void globalThis.lazify.openHighlightingFolder().catch((error: unknown) => setProblem(errorMessage(error)));
	}

	async function handleReload() {
		setReloading(true);
		try {
			await reloadHighlighter();
		} finally {
			setReloading(false);
		}
	}

	return (
		<div>
			<SectionLabel description={t(translation.Settings.CodeThemeDesc)}>
				{t(translation.Settings.CodeTheme)}
			</SectionLabel>

			<div className={SETTINGS_PANEL}>
				<SettingRow label={t(translation.Settings.CodeThemeDark)}>
					<ThemeSelect value={choice.dark} options={options} onChange={(id) => setCodeTheme("dark", id)} />
				</SettingRow>

				<SettingRow label={t(translation.Settings.CodeThemeLight)}>
					<ThemeSelect value={choice.light} options={options} onChange={(id) => setCodeTheme("light", id)} />
				</SettingRow>

				<SettingRow
					label={t(translation.Settings.CodeThemeFolder)}
					description={t(translation.Settings.CodeThemeFolderDesc)}
				>
					<div className="flex flex-wrap items-center gap-2">
						<LabelButton
							className={SETTINGS_ACTION}
							onClick={openFolder}
							label={translation.GlobalTerm.Open}
							icon="folder"
						/>
						<LabelButton
							className={SETTINGS_ACTION}
							onClick={() => void handleReload()}
							label={translation.GlobalTerm.Refresh}
							disabled={reloading}
							icon="refresh-circle"
						/>
					</div>
				</SettingRow>
				{problem ? (
					<SmallText role="alert" tone="error" className="py-3">
						{settingsLabels(i18n.language).openFailed} — {problem}
					</SmallText>
				) : null}
			</div>

			<div className="pt-3">
				{directory && (
					<SmallText className="mb-2 block truncate" title={directory}>
						{directory}
						{userCount > 0 ? ` — ${userCount}` : ""}
					</SmallText>
				)}

				<div className="h-56 overflow-hidden rounded-xl border border-border">
					<CodeSurface variant="flush" content={PREVIEW} fileName="preview.ts" />
				</div>
			</div>
		</div>
	);
}
