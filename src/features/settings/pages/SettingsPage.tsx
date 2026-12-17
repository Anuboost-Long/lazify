import type { SettingsSection } from "../components/settings-config";
import { SettingsNavigation } from "../components/SettingsNavigation";
import { SettingsSectionContent } from "../components/SettingsSectionContent";

interface SettingsPageProps {
	activeSection: SettingsSection;
	onSectionChange: (section: SettingsSection) => void;
}

export function SettingsPage({ activeSection, onSectionChange }: Readonly<SettingsPageProps>) {
	return (
		<div className="mx-auto flex h-full min-h-0 w-full max-w-[1560px] gap-6 lg:px-4">
			<div className="shrink-0 overflow-y-auto">
				<SettingsNavigation activeSection={activeSection} onSectionChange={onSectionChange} />
			</div>
			<div className="min-h-0 min-w-0 flex-1 overflow-y-auto pr-2">
				<SettingsSectionContent activeSection={activeSection} />
			</div>
		</div>
	);
}
