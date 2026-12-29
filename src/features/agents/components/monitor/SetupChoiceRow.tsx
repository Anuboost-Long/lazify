import clsx from "clsx";

import { BodyText, CaptionText, MonoText } from "@/shared/typography";
import UiIcon, { type UiIconName } from "@/shared/ui/icons/UiIcon";

interface SetupChoiceRowProps {
	icon?: UiIconName;
	initial?: string;
	title: string;
	subtitle: string;
	mono?: boolean;
	emphasis?: boolean;
	onClick: () => void;
}

export function SetupChoiceRow({
	icon,
	initial,
	title,
	subtitle,
	mono = false,
	emphasis = false,
	onClick,
}: Readonly<SetupChoiceRowProps>) {
	const glyph = () => {
		if (initial) {
			return (
				<BodyText as="span" className="text-inherit! text-sm font-semibold">
					{initial}
				</BodyText>
			);
		}

		if (icon) return <UiIcon name={icon} className="h-[18px] w-[18px]" />;

		return null;
	};

	return (
		<button
			type="button"
			onClick={onClick}
			title={`${title} — ${subtitle}`}
			className={clsx(
				"group flex w-full items-center gap-3 px-2 py-3 text-left",
				"transition-colors focus-visible:outline-2 focus-visible:outline-accent",
				"hover:bg-text/5",
			)}
		>
			<div
				className={clsx(
					"flex h-6 w-6 shrink-0 items-center justify-center",
					"transition-colors duration-150",
					emphasis ? "text-accent" : "text-muted group-hover:text-accent",
				)}
			>
				{glyph()}
			</div>

			<div className="min-w-0 flex-1">
				<BodyText className="truncate">{title}</BodyText>
				{mono ? (
					<MonoText as="span" className="mt-0.5 block truncate text-[11px] text-muted">
						{subtitle}
					</MonoText>
				) : (
					<CaptionText tone="muted" className="mt-0.5 block truncate">
						{subtitle}
					</CaptionText>
				)}
			</div>

			<UiIcon name="arrow-right" className="h-4 w-4 shrink-0 text-muted transition-colors group-hover:text-accent" />
		</button>
	);
}
