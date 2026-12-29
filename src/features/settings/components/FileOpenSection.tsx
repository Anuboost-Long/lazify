import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { useInterfaceSettings, type FileOpensIn } from "@/shared/hooks/use-interface-settings";
import { BodyText, SmallText } from "@/shared/typography";
import UiIcon from "@/shared/ui/icons/UiIcon";
import type { UiIconName } from "@/shared/ui/icons/UiIcon";

import { EditorPicker } from "./EditorPicker";
import { SectionLabel } from "./SectionLabel";
import { SETTINGS_CHOICE, SETTINGS_PANEL } from "./settings-layout";

const TARGETS: Array<{ id: FileOpensIn; icon: UiIconName; label: string; hint: string }> = [
	{
		id: "app",
		icon: "code",
		label: translation.Settings.FileOpensInApp,
		hint: translation.Settings.FileOpensInAppDesc,
	},
	{
		id: "editor",
		icon: "open-new-window",
		label: translation.Settings.FileOpensInEditor,
		hint: translation.Settings.FileOpensInEditorDesc,
	},
];

export function FileOpenSection() {
	const { t } = useTranslation();
	const { fileOpensIn, setFileOpensIn, editorCommand, setEditorCommand } = useInterfaceSettings();

	return (
		<div>
			<SectionLabel>{t(translation.Settings.FileOpens)}</SectionLabel>

			<div className={SETTINGS_PANEL}>
				{TARGETS.map((target) => (
					<button
						key={target.id}
						type="button"
						aria-pressed={fileOpensIn === target.id}
						onClick={() => setFileOpensIn(target.id)}
						className={SETTINGS_CHOICE}
					>
						<UiIcon name={target.icon} className="size-4 shrink-0 text-muted" />
						<span className="min-w-0">
							<BodyText as="span" className="block font-semibold">
								{t(target.label)}
							</BodyText>
							<SmallText as="span" className="mt-0.5 block leading-5">
								{t(target.hint)}
							</SmallText>
						</span>
						{fileOpensIn === target.id && (
							<UiIcon name="check-circle" className="ml-auto size-4 shrink-0 text-accent" />
						)}
					</button>
				))}
			</div>

			{fileOpensIn === "editor" ? <EditorPicker command={editorCommand} onChange={setEditorCommand} /> : null}
		</div>
	);
}
