import type { SupportedLanguage } from "@/i18n/i18n";

const labels = {
	en: {
		mac: "Open Lazify on a Mac and choose your project’s built .app.",
		pick: "Check that the .app is readable or choose another build.",
		retry: "Check that the app is readable and the destination is writable, then build again.",
		wait: "Waiting for the build result…",
		options: "Optional images",
		fileName: "File name",
		taken: "A file with this name is already in the destination folder. Type a different name.",
		badName: "Type a shorter name that doesn’t start with a dot or contain / or :",
		noName: "Type a file name.",
	},
	cn: {
		mac: "在 Mac 上打开 Lazify，选择项目构建生成的 .app。",
		pick: "检查 .app 是否可读，或选择其他构建版本。",
		retry: "确认应用可读且目标文件夹可写，然后重新构建。",
		wait: "正在等待构建结果…",
		options: "可选图片",
		fileName: "文件名",
		taken: "目标文件夹中已有同名文件。请输入其他名称。",
		badName: "请输入较短的名称，不能以点开头，也不能包含 / 或 :",
		noName: "请输入文件名。",
	},
	kh: {
		mac: "បើក Lazify នៅលើ Mac ហើយជ្រើសឯកសារ .app ដែលបានបង្កើតពីគម្រោងរបស់អ្នក។",
		pick: "ពិនិត្យថាអាចអានឯកសារ .app បាន ឬជ្រើសកំណែផ្សេង។",
		retry: "ពិនិត្យថាអាចអានកម្មវិធី និងសរសេរក្នុងថតគោលដៅបាន រួចបង្កើតម្ដងទៀត។",
		wait: "កំពុងរង់ចាំលទ្ធផលនៃការបង្កើត…",
		options: "រូបភាពស្រេចចិត្ត",
		fileName: "ឈ្មោះឯកសារ",
		taken: "មានឯកសារឈ្មោះនេះរួចហើយក្នុងថតគោលដៅ។ សូមវាយឈ្មោះផ្សេង។",
		badName: "សូមវាយឈ្មោះខ្លីជាងនេះ ដែលមិនចាប់ផ្ដើមដោយសញ្ញាចុច ហើយមិនមាន / ឬ :",
		noName: "សូមវាយឈ្មោះឯកសារ។",
	},
} satisfies Record<SupportedLanguage, Record<string, string>>;

export function dmgLabels(language?: string) {
	return labels[language === "cn" || language === "kh" ? language : "en"];
}
