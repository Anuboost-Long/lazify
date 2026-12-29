import { CaptionText, SmallText } from "@/shared/typography";
import type { UiIconName } from "@/shared/ui/icons/UiIcon";
import UiIcon from "@/shared/ui/icons/UiIcon";

interface ScanNoticeProps {
	icon: UiIconName;
	title: string;
	hint?: string;
}

/** Everything the panel says when there is no list to show. */
export function ScanNotice({ icon, title, hint }: Readonly<ScanNoticeProps>) {
	return (
		<div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-2 gap-y-1 p-3 wrap-anywhere">
			<span className="row-span-2 mt-0.5 text-muted">
				<UiIcon name={icon} className="h-4 w-4" />
			</span>
			<SmallText as="span" className="font-medium text-text!">
				{title}
			</SmallText>
			{hint ? (
				<CaptionText tone="muted" className="leading-khmer">
					{hint}
				</CaptionText>
			) : null}
		</div>
	);
}
