import { useState } from "react";
import { useTranslation } from "react-i18next";

import { normalizeLanguage } from "@/i18n/i18n";
import { translation } from "@/i18n/translation";
import { errorMessage } from "@/platform/error-message";
import path from "@/shared/lib/path";
import { BodyText, MonoText, SmallText } from "@/shared/typography";
import UiIcon from "@/shared/ui/icons/UiIcon";
import { LabelButton } from "@/shared/ui/LabelButton";

const labels = {
	en: {
		title: (count: number) => (count === 1 ? "A template file is damaged" : `${count} template files are damaged`),
		fix: "Your other templates still work. Replace a damaged file with a good copy, or delete it.",
	},
	cn: {
		title: (count: number) => `有 ${count} 个模板文件已损坏`,
		fix: "其他模板仍可使用。请用完好的副本替换损坏的文件，或将其删除。",
	},
	kh: {
		title: (count: number) => `ឯកសារគំរូ ${count} ខូច`,
		fix: "គំរូផ្សេងទៀតនៅតែប្រើបាន។ សូមជំនួសឯកសារដែលខូចដោយច្បាប់ចម្លងល្អ ឬលុបវាចោល។",
	},
};

export function DamagedTemplatesNotice({ files }: Readonly<{ files: string[] }>) {
	const { i18n } = useTranslation();
	const [revealError, setRevealError] = useState<string | null>(null);
	const copy = labels[normalizeLanguage(i18n.resolvedLanguage ?? i18n.language)];

	if (files.length === 0) return null;

	async function reveal() {
		setRevealError(null);

		try {
			await globalThis.lazify.revealInFileManager(files[0]);
		} catch (cause) {
			setRevealError(errorMessage(cause));
		}
	}

	return (
		<section
			role="status"
			className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-soft/50 px-4 py-3"
		>
			<UiIcon name="warning-triangle" className="size-4 shrink-0 text-warning" />
			<div className="grid min-w-0 flex-[1_1_12rem] gap-0.5 wrap-anywhere">
				<BodyText className="font-semibold">{copy.title(files.length)}</BodyText>
				{files.map((file) => (
					<MonoText key={file} title={file}>
						{path.basename(file)}
					</MonoText>
				))}
				<SmallText>{copy.fix}</SmallText>
				{revealError ? <SmallText tone="error">{revealError}</SmallText> : null}
			</div>
			<LabelButton
				label={translation.DmgCompiler.RevealDmg}
				icon="folder"
				className="pointer-coarse:min-h-11 focus-visible:outline-2 focus-visible:outline-accent"
				onClick={() => void reveal()}
			/>
		</section>
	);
}
