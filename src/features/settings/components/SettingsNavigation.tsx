import clsx from "clsx";
import { useTranslation } from "react-i18next";

import { BodyText, CaptionText } from "@/shared/typography";
import UiIcon from "@/shared/ui/icons/UiIcon";

import { settingsNavItems, type SettingsSection } from "./settings-config";

interface SettingsNavigationProps {
	activeSection: SettingsSection;
	onSectionChange: (section: SettingsSection) => void;
}

export function SettingsNavigation({ activeSection, onSectionChange }: Readonly<SettingsNavigationProps>) {
	const { t } = useTranslation();

	return (
		<nav className="flex w-max shrink-0 @2xl:w-52 @2xl:flex-col gap-1">
			{settingsNavItems.map((item) => (
				<button
					key={item.id}
					aria-current={activeSection === item.id ? "page" : undefined}
					type="button"
					onClick={() => onSectionChange(item.id)}
					className={clsx(
						"flex items-center gap-3 rounded-lg px-3 py-2.5 text-left pointer-coarse:min-h-11 motion-safe:transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent duration-150",
						activeSection === item.id ? "bg-accentSoft text-accent" : "text-muted hover:bg-soft hover:text-text",
					)}
				>
					<UiIcon
						name={item.icon}
						className={clsx("h-5 w-5 shrink-0", activeSection === item.id ? "text-accent" : "text-muted")}
					/>
					<div className="min-w-0">
						<BodyText className="font-semibold leading-tight" tone="inherit">
							{t(item.label)}
						</BodyText>
						<CaptionText className="sr-only @2xl:not-sr-only @2xl:mt-1 leading-snug" tone="inherit">
							{t(item.description)}
						</CaptionText>
					</div>
				</button>
			))}
		</nav>
	);
}
