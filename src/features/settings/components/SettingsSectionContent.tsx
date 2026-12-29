import { AboutSection } from "./AboutSection";
import { AgentAccountsSection } from "./AgentAccountsSection";
import { AppearanceSection } from "./AppearanceSection";
import { AssistantSection } from "./AssistantSection";
import { BehaviorSection } from "./BehaviorSection";
import { BrowserSection } from "./BrowserSection";
import { ExtensionsSection } from "./ExtensionsSection";
import { FormatterSection } from "./FormatterSection";
import { KeyboardSection } from "./KeyboardSection";
import { LanguageSection } from "./LanguageSection";
import type { SettingsSection } from "./settings-config";

interface SettingsSectionContentProps {
	activeSection: SettingsSection;
}

export function SettingsSectionContent({ activeSection }: Readonly<SettingsSectionContentProps>) {
	return (
		<div className="@container min-w-0 flex-1 pb-6 wrap-anywhere pointer-coarse:[&_button]:min-h-11 pointer-coarse:[&_button]:min-w-11 pointer-coarse:[&_select]:min-h-11 pointer-coarse:[&_summary]:min-h-11 [&_button:focus-visible]:outline-2 [&_button:focus-visible]:outline-accent [&_button]:motion-reduce:transition-none motion-reduce:[&_svg]:animate-none">
			{activeSection === "appearance" && <AppearanceSection />}
			{activeSection === "behavior" && <BehaviorSection />}
			{activeSection === "accounts" && <AgentAccountsSection />}
			{activeSection === "assistant" && <AssistantSection />}
			{activeSection === "keyboard" && <KeyboardSection />}
			{activeSection === "formatting" && <FormatterSection />}
			{activeSection === "extensions" && <ExtensionsSection />}
			{activeSection === "language" && <LanguageSection />}
			{activeSection === "browser" && <BrowserSection />}
			{activeSection === "about" && <AboutSection />}
		</div>
	);
}
