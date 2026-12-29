import clsx from "clsx";

import { CaptionText } from "@/shared/typography";
import UiIcon, { type UiIconName } from "@/shared/ui/icons/UiIcon";

interface DesktopIconProps {
	label: string;
	icon: UiIconName;
	active: boolean;
	onOpen: () => void;
}

export function DesktopIcon({ label, icon, active, onOpen }: Readonly<DesktopIconProps>) {
	return (
		<button
			type="button"
			onClick={onOpen}
			aria-pressed={active}
			title={label}
			className={clsx(
				"group flex w-24 flex-col items-center gap-2 rounded-xl px-2 py-3",
				"transition-colors hover:bg-text/5",
				"focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-accent",
			)}
		>
			<UiIcon
				name={icon}
				filled={active}
				className={clsx("h-5 w-5 transition-colors", active ? "text-accent" : "text-muted group-hover:text-text")}
			/>
			<CaptionText as="span" tone="muted" className="w-full truncate text-center">
				{label}
			</CaptionText>
		</button>
	);
}
