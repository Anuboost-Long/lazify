import type { SupportedLanguage } from "@/i18n/i18n";

const labels = {
	en: {
		docUnavailable: "Documentation is unavailable. Check the project and reopen the builder.",
		retry: "Check the selected project, then scan again.",
		search: "Try a shorter search or clear it to see all routes.",
		emptyHeaders: "The server returned no headers.",
	},
	cn: {
		docUnavailable: "文档暂时不可用。请检查项目并重新打开文档编辑器。",
		retry: "请检查所选项目，然后重新扫描。",
		search: "请缩短搜索词，或清空搜索框以查看所有路由。",
		emptyHeaders: "服务器未返回响应头。",
	},
	kh: {
		docUnavailable: "មិនអាចបង្ហាញឯកសារបានទេ។ សូមពិនិត្យគម្រោង ហើយបើកកម្មវិធីកែឯកសារឡើងវិញ។",
		retry: "ពិនិត្យគម្រោងដែលបានជ្រើសរើស រួចស្កេនម្ដងទៀត។",
		search: "សាកល្បងពាក្យស្វែងរកខ្លីជាងនេះ ឬលុបពាក្យស្វែងរកដើម្បីមើលផ្លូវទាំងអស់។",
		emptyHeaders: "ម៉ាស៊ីនមេមិនបានផ្ញើក្បាលឆ្លើយតបទេ។",
	},
} satisfies Record<SupportedLanguage, Record<string, string>>;

export function studioLabels(language?: string) {
	return labels[language === "cn" || language === "kh" ? language : "en"];
}
