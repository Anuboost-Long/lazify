import { useTranslation } from "react-i18next";

import { normalizeLanguage } from "@/i18n/i18n";

const labels = {
	en: {
		scan: "Choose a folder to scan. You can review the files before saving a template.",
		review: "Choose the files to include and confirm the stack before saving the template.",
		edit: "Saving updates the template’s name and files. The original project stays unchanged.",
		loading: "Loading the template and its files…",
		retry: "Go back to saved templates and open the template again.",
		warning: "Scan warning",
		renameFailed: "Name not changed",
		renameTaken: (name: string) => `“${name}” already exists in this folder. Choose another name.`,
		renameInvalid: (name: string) => `“${name}” can’t be used as a name. Leave out slashes, and don’t use “.” or “..”.`,
	},
	cn: {
		scan: "选择要扫描的文件夹。保存模板前可以先检查文件。",
		review: "选择要包含的文件并确认技术栈，然后保存模板。",
		edit: "保存会更新模板名称和文件，原项目保持不变。",
		loading: "正在加载模板及其文件…",
		retry: "请返回已保存的模板列表，重新打开此模板。",
		warning: "扫描警告",
		renameFailed: "名称未更改",
		renameTaken: (name: string) => `此文件夹中已有“${name}”。请换一个名称。`,
		renameInvalid: (name: string) => `“${name}”不能用作名称。请去掉斜杠，也不要使用“.”或“..”。`,
	},
	kh: {
		scan: "ជ្រើសរើសថតដើម្បីស្កេន។ អ្នកអាចពិនិត្យឯកសារមុនពេលរក្សាទុកគំរូ។",
		review: "ជ្រើសរើសឯកសារដែលត្រូវបញ្ចូល ហើយបញ្ជាក់បច្ចេកវិទ្យាមុនពេលរក្សាទុកគំរូ។",
		edit: "ការរក្សាទុកនឹងកែប្រែឈ្មោះ និងឯកសាររបស់គំរូ។ គម្រោងដើមនៅដដែល។",
		loading: "កំពុងផ្ទុកគំរូ និងឯកសារ…",
		retry: "ត្រឡប់ទៅបញ្ជីគំរូដែលបានរក្សាទុក ហើយបើកគំរូនេះម្ដងទៀត។",
		warning: "ការព្រមានពីការស្កេន",
		renameFailed: "ឈ្មោះមិនបានប្ដូរទេ",
		renameTaken: (name: string) => `“${name}” មានរួចហើយនៅក្នុងថតនេះ។ សូមជ្រើសរើសឈ្មោះផ្សេង។`,
		renameInvalid: (name: string) => `មិនអាចប្រើ “${name}” ជាឈ្មោះបានទេ។ កុំប្រើសញ្ញា / ឬ \\ ហើយកុំប្រើ “.” ឬ “..”។`,
	},
};

export function useTemplateLabels() {
	const { i18n } = useTranslation();
	return labels[normalizeLanguage(i18n.resolvedLanguage ?? i18n.language)];
}
