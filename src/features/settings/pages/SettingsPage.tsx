import type { SettingsSection } from "../components/settings-config";
import { SettingsNavigation } from "../components/SettingsNavigation";
import { SettingsSectionContent } from "../components/SettingsSectionContent";

interface SettingsPageProps {
	activeSection: SettingsSection;
	onSectionChange: (section: SettingsSection) => void;
}

export function SettingsPage({ activeSection, onSectionChange }: Readonly<SettingsPageProps>) {
	return (
		<div className="@container mx-auto h-full min-h-0 w-full max-w-[1560px] lg:px-4">
			<div className="flex h-full flex-col gap-4 @2xl:flex-row @2xl:gap-6">
				<div className="shrink-0 overflow-auto">
					<SettingsNavigation activeSection={activeSection} onSectionChange={onSectionChange} />
				</div>
				<div className="min-h-0 min-w-0 flex-1 overflow-y-auto pr-2">
					<SettingsSectionContent activeSection={activeSection} />
				</div>
			</div>
		</div>
	);
}
