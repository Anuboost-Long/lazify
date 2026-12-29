import { useTranslation } from "react-i18next";

import { environmentLabels } from "@/features/environment/labels";
import { BodyText, MonoText, SmallText } from "@/shared/typography";
import { CodeField } from "@/shared/ui/code/CodeField";
import UiIcon from "@/shared/ui/icons/UiIcon";

export function CommandPreview({ command }: Readonly<{ command?: string | null }>) {
	return (
		<MonoText
			as="code"
			className="block select-text whitespace-pre-wrap rounded-md bg-bg px-3 py-2.5 leading-5 text-text!"
		>
			{command}
		</MonoText>
	);
}

interface ActionStatusProps {
	title: string;
	description?: string;
	success?: boolean;
	output?: string;
}

export function ActionStatus({ title, description, success, output }: Readonly<ActionStatusProps>) {
	const { i18n } = useTranslation();
	const hint = success === false && !output ? environmentLabels(i18n.language).retry : description;
	return (
		<div className="space-y-3">
			<div role={success === false ? "alert" : "status"} className="flex items-start gap-2.5">
				{success === undefined ? (
					<UiIcon name="refresh-circle" className="mt-0.5 size-4 shrink-0 text-muted motion-safe:animate-spin" />
				) : (
					<UiIcon
						name={success ? "check-circle" : "warning-triangle"}
						className={success ? "mt-0.5 size-4 shrink-0 text-success" : "mt-0.5 size-4 shrink-0 text-error"}
					/>
				)}
				<div className="min-w-0">
					<BodyText className="font-medium">{title}</BodyText>
					{hint && <SmallText className="mt-1">{hint}</SmallText>}
				</div>
			</div>
			{output && (
				<CodeField className="max-h-40 overflow-y-auto rounded-md bg-bg px-3 py-2.5 font-mono text-xs leading-5 whitespace-pre-wrap text-text">
					{output}
				</CodeField>
			)}
		</div>
	);
}
