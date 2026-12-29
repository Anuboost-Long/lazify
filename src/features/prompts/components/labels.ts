import { useTranslation } from "react-i18next";

import { normalizeLanguage } from "@/i18n/i18n";

const labels = {
	en: {
		entryHint: "Choose a type, then check how the entry will read in the prompt.",
		missing: "Still needed",
		empty: "Add an entry to reuse instructions or project details in prompts.",
		readFailed: "Couldn't load the list",
		changeFailed: "Couldn't save the change",
	},
	cn: {
		entryHint: "选择类型，然后预览这条内容在提示词中的显示方式。",
		missing: "还需填写",
		empty: "添加条目，在提示词中重复使用指令或项目详情。",
		readFailed: "无法加载列表",
		changeFailed: "无法保存更改",
	},
	kh: {
		entryHint: "ជ្រើសរើសប្រភេទ រួចពិនិត្យមើលខ្លឹមសារដែលនឹងបង្ហាញក្នុងប្រូមផ្ត។",
		missing: "ត្រូវបំពេញបន្ថែម",
		empty: "បន្ថែមធាតុ ដើម្បីប្រើការណែនាំ ឬព័ត៌មានលម្អិតអំពីគម្រោងឡើងវិញក្នុងប្រូមផ្ត។",
		readFailed: "មិនអាចផ្ទុកបញ្ជីបានទេ",
		changeFailed: "មិនអាចរក្សាទុកការផ្លាស់ប្ដូរបានទេ",
	},
};

export function usePromptLabels() {
	const { i18n } = useTranslation();
	return labels[normalizeLanguage(i18n.resolvedLanguage ?? i18n.language)];
}
