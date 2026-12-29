import type { SupportedLanguage } from "@/i18n/i18n";

const labels = {
	en: {
		on: "On",
		extensionsEmpty: "No extensions to show. Check for updates to try again.",
		off: "Off",
		installed: "Installed",
		original: "Default",
		sidebar: "Available when Compact sidebar is off.",
		files: "Searches files in the current project’s workbench.",
		printWidth: "Target line length in characters.",
		tabWidth: "Spaces per indentation level.",
		trailingComma: "Choose where to add a final comma in multiline code.",
		saveFailed: "Couldn’t save the change",
		openFailed: "Couldn’t open it",
		scanFailed: "The scan didn’t finish",
		readFailed: "Couldn’t read this",
		previewFailed: "Couldn’t show the preview",
	},
	cn: {
		on: "开",
		extensionsEmpty: "暂无可显示的扩展。请检查更新以重试。",
		off: "关",
		installed: "已安装",
		original: "默认",
		sidebar: "关闭紧凑侧边栏后可用。",
		files: "在当前项目的工作台中搜索文件。",
		printWidth: "每行的目标字符数。",
		tabWidth: "每级缩进的空格数。",
		trailingComma: "选择在多行代码的哪些位置添加尾随逗号。",
		saveFailed: "无法保存更改",
		openFailed: "无法打开",
		scanFailed: "扫描未完成",
		readFailed: "无法读取",
		previewFailed: "无法显示预览",
	},
	kh: {
		on: "បើក",
		extensionsEmpty: "គ្មានផ្នែកបន្ថែមសម្រាប់បង្ហាញទេ។ ពិនិត្យរកបច្ចុប្បន្នភាព ដើម្បីសាកល្បងម្ដងទៀត។",
		off: "បិទ",
		installed: "បានដំឡើង",
		original: "លំនាំដើម",
		sidebar: "ប្រើបានពេលបិទរបារចំហៀងបង្រួម។",
		files: "ស្វែងរកឯកសារក្នុងផ្ទាំងការងារនៃគម្រោងបច្ចុប្បន្ន។",
		printWidth: "ចំនួនតួអក្សរដែលចង់បានក្នុងមួយបន្ទាត់។",
		tabWidth: "ចំនួនដកឃ្លាសម្រាប់ការចូលបន្ទាត់មួយកម្រិត។",
		trailingComma: "ជ្រើសកន្លែងបន្ថែមសញ្ញាក្បៀសចុងក្រោយក្នុងកូដច្រើនបន្ទាត់។",
		saveFailed: "មិនអាចរក្សាទុកការផ្លាស់ប្តូរបានទេ",
		openFailed: "មិនអាចបើកបានទេ",
		scanFailed: "ការស្កេនមិនបានបញ្ចប់ទេ",
		readFailed: "មិនអាចអានបានទេ",
		previewFailed: "មិនអាចបង្ហាញការមើលជាមុនបានទេ",
	},
} satisfies Record<SupportedLanguage, Record<string, string>>;

export function settingsLabels(language?: string) {
	return labels[language === "cn" || language === "kh" ? language : "en"];
}
