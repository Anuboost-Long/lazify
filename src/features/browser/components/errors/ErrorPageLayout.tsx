import type { ReactNode } from "react";

import { translation } from "@/i18n/translation";
import { BodyText, SectionTitle, SmallText } from "@/shared/typography";
import UiIcon, { type UiIconName } from "@/shared/ui/icons/UiIcon";
import { LabelButton } from "@/shared/ui/LabelButton";

type ErrorTone = "error" | "muted" | "accent";

interface ErrorPageLayoutProps {
	icon: UiIconName;
	tone?: ErrorTone;
	/** Already translated: each page owns its own wording. */
	title: string;
	message: string;
	advice?: string;
	failedUrl: string;
	/** Chromium's own words, e.g. `ERR_CONNECTION_REFUSED (-102)`. */
	errorCode?: string;
	/** Buttons this page adds beside the two every page has. */
	extraActions?: ReactNode;
	onRetry: () => void;
	onOpenInSystemBrowser: () => void;
}

const toneClasses: Record<ErrorTone, string> = {
	error: "text-error",
	muted: "text-muted",
	accent: "text-muted",
};

export function ErrorPageLayout({
	icon,
	tone = "error",
	title,
	message,
	advice,
	failedUrl,
	errorCode,
	extraActions,
	onRetry,
	onOpenInSystemBrowser,
}: Readonly<ErrorPageLayoutProps>) {
	return (
		<div className="h-full overflow-auto p-4">
			<div className="mx-auto max-w-xl rounded-xl border border-border bg-soft/50 [overflow-wrap:anywhere]">
				<div className="space-y-2 p-5">
					<div className="flex items-center gap-2">
						<UiIcon name={icon} className={`h-5 w-5 shrink-0 ${toneClasses[tone]}`} />
						<SectionTitle>{title}</SectionTitle>
					</div>
					<BodyText>{message}</BodyText>
					{advice ? <SmallText className="leading-relaxed">{advice}</SmallText> : null}
					{failedUrl ? (
						<SmallText title={failedUrl} className="truncate font-mono">
							{failedUrl}
						</SmallText>
					) : null}
					{errorCode ? <SmallText className="font-mono">{errorCode}</SmallText> : null}
				</div>
				<div className="flex flex-wrap items-center gap-2 border-t border-border px-5 py-3">
					<LabelButton
						label={translation.Browser.ErrorRetry}
						variant="accent"
						onClick={onRetry}
						className="h-8! pointer-coarse:h-11!"
					/>
					{extraActions}
					<LabelButton
						label={translation.Browser.ErrorOpenExternal}
						onClick={onOpenInSystemBrowser}
						className="h-8! pointer-coarse:h-11!"
					/>
				</div>
			</div>
		</div>
	);
}

export function formatErrorCode(description: string, code: number): string | undefined {
	if (!code) return description || undefined;
	return description ? `${description} (${code})` : `${code}`;
}
