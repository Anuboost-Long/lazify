import type { SupportedLanguage } from "@/i18n/i18n";
import { translation } from "@/i18n/translation";
import type { UiIconName } from "@/shared/ui/icons/UiIcon";

export type SettingsSection =
	| "appearance"
	| "behavior"
	| "accounts"
	| "assistant"
	| "keyboard"
	| "formatting"
	| "extensions"
	| "language"
	| "browser"
	| "about";

export const settingsNavItems: {
	id: SettingsSection;
	label: string;
	icon: UiIconName;
	description: string;
}[] = [
	{
		id: "appearance",
		label: translation.Settings.Appearance,
		icon: "sun",
		description: translation.Settings.AppearanceDesc,
	},
	{
		id: "behavior",
		label: translation.Settings.Behavior,
		icon: "settings",
		description: translation.Settings.BehaviorDesc,
	},
	{
		id: "accounts",
		label: translation.Settings.Accounts,
		icon: "key",
		description: translation.Settings.AccountsDesc,
	},
	{
		id: "assistant",
		label: translation.Settings.Assistant,
		icon: "microphone",
		description: translation.Settings.AssistantDesc,
	},
	{
		id: "keyboard",
		label: translation.Settings.Keyboard,
		icon: "keyboard",
		description: translation.Settings.KeyboardDesc,
	},
	{
		id: "formatting",
		label: translation.Settings.Formatting,
		icon: "code",
		description: translation.Settings.FormattingDesc,
	},
	{
		id: "extensions",
		label: translation.Extensions.Title,
		icon: "package",
		description: translation.Extensions.NavDescription,
	},
	{
		id: "language",
		label: translation.Settings.Language,
		icon: "journal-page",
		description: translation.Settings.LanguageDesc,
	},
	{
		id: "browser",
		label: translation.Settings.Browser,
		icon: "globe",
		description: translation.Settings.BrowserDesc,
	},
	{
		id: "about",
		label: translation.Settings.About,
		icon: "activity",
		description: translation.Settings.AboutDesc,
	},
];

export function isSettingsSection(value: string): value is SettingsSection {
	return settingsNavItems.some((item) => item.id === value);
}

export const themeOptions: { id: string; label: string; icon: UiIconName }[] = [
	{
		id: "dark",
		label: translation.Settings.Dark,
		icon: "moon",
	},
	{
		id: "light",
		label: translation.Settings.Light,
		icon: "sun",
	},
	{
		id: "system",
		label: translation.Settings.System,
		icon: "settings",
	},
];

export const accentOptions = [
	{ id: "emerald", color: "bg-emerald-500", label: translation.Settings.Emerald },
	{ id: "sky", color: "bg-sky-500", label: translation.Settings.Sky },
	{ id: "violet", color: "bg-violet-500", label: translation.Settings.Violet },
	{ id: "rose", color: "bg-rose-500", label: translation.Settings.Rose },
	{ id: "amber", color: "bg-amber-500", label: translation.Settings.Amber },
	{ id: "cyan", color: "bg-cyan-500", label: translation.Settings.Cyan },
	{ id: "pink", color: "bg-pink-500", label: translation.Settings.Pink },
	{ id: "indigo", color: "bg-indigo-500", label: translation.Settings.Indigo },
];

export const languages: {
	code: SupportedLanguage;
	label: string;
	native: string;
	region: string;
}[] = [
	{
		code: "en",
		label: translation.Settings.English,
		native: "English",
		region: translation.Settings.UnitedStates,
	},
	{
		code: "kh",
		label: translation.Settings.Khmer,
		native: "ភាសាខ្មែរ",
		region: translation.Settings.Cambodia,
	},
	{
		code: "cn",
		label: translation.Settings.Chinese,
		native: "中文",
		region: translation.Settings.China,
	},
];

/**
 * Reported from the running build rather than hardcoded, so a packaged app on
 * any platform says what it actually is. `import.meta.env.PROD` is set by the
 * renderer build that both `package:mac` and `package:win` run through.
 */
function currentPlatform(): string {
	const agent = globalThis.navigator?.userAgent ?? "";

	if (/Windows/i.test(agent)) return "Windows";
	if (/Mac OS X|Macintosh/i.test(agent)) return "macOS";
	if (/Linux/i.test(agent)) return "Linux";

	return "Unknown";
}

export const applicationInfoItems = [
	{ label: translation.Settings.Version, value: __APP_VERSION__ },
	{ label: translation.Settings.Build, value: import.meta.env.PROD ? "production" : "development" },
	{ label: translation.Settings.Platform, value: currentPlatform() },
];

export const legalItems: { slug: string; label: string }[] = [
	{ slug: "privacy-policy", label: translation.Settings.PrivacyPolicy },
	{ slug: "terms-of-service", label: translation.Settings.TermsOfService },
	{ slug: "open-source-licenses", label: translation.Settings.OpenSourceLicenses },
];

export const DATE_FORMAT_OPTIONS = [
	{ id: "MM/DD/YYYY", label: "MM / DD / YYYY" },
	{ id: "DD/MM/YYYY", label: "DD / MM / YYYY" },
	{ id: "YYYY-MM-DD", label: "YYYY-MM-DD" },
] as const;

export const TIME_FORMAT_OPTIONS = [
	{ id: "12h", label: "12-hour" },
	{ id: "24h", label: "24-hour" },
] as const;

export const CLOCK_STYLE_OPTIONS = [
	{ id: "digital", label: "Digital" },
	{ id: "analog", label: "Analog" },
	{ id: "both", label: "Both" },
] as const;

export type DateFormatId = (typeof DATE_FORMAT_OPTIONS)[number]["id"];
export type TimeFormatId = (typeof TIME_FORMAT_OPTIONS)[number]["id"];
export type ClockStyleId = (typeof CLOCK_STYLE_OPTIONS)[number]["id"];
