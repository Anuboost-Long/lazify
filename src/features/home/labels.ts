import type { SupportedLanguage } from "@/i18n/i18n";

const labels = {
	en: {
		send: "Send prompt",
		active: "Active",
		unavailable: "Git status unavailable",
		loading: "Checking Git…",
		taskNotSaved: "Task not saved",
		taskNotSavedDesc: "The change couldn't be saved. Your tasks are as they were. Try again.",
	},
	cn: {
		send: "发送提示词",
		active: "当前项目",
		unavailable: "无法获取 Git 状态",
		loading: "正在检查 Git…",
		taskNotSaved: "任务未保存",
		taskNotSavedDesc: "无法保存更改，任务保持原样。请重试。",
	},
	kh: {
		send: "ផ្ញើប្រូមផ្ត",
		active: "កំពុងប្រើ",
		unavailable: "មិនអាចទាញយកស្ថានភាព Git បានទេ",
		loading: "កំពុងពិនិត្យ Git…",
		taskNotSaved: "មិនបានរក្សាទុកកិច្ចការ",
		taskNotSavedDesc: "មិនអាចរក្សាទុកការផ្លាស់ប្តូរបានទេ។ កិច្ចការរបស់អ្នកនៅដដែល។ សូមព្យាយាមម្តងទៀត។",
	},
} satisfies Record<SupportedLanguage, Record<string, string>>;

export function homeLabels(language?: string) {
	return labels[language === "cn" || language === "kh" ? language : "en"];
}
