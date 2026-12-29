import type { SupportedLanguage } from "@/i18n/i18n";

const labels = {
	en: {
		empty: "No stacks available. Choose an imported template instead.",
		name: "Enter a project name.",
		badName: 'Change the project name: it can’t start with . or - or contain / \\ : * ? " < > |',
		taken: "A folder with this name is already in the workspace directory.",
		rename: "Choose a different project name.",
		folder: "Choose a workspace directory.",
		busy: "Wait for the current task to finish.",
		idle: "No creation in progress. Check project setup before starting.",
		retry: "Check the command output, fix the reported issue and try again from project setup.",
		done: "Look for the project in Workspace. If it’s missing, use Sync project.",
		search: "Check the package name or continue without it.",
		preview: "Check the template manifest before adding packages.",
		npm: "Search npm, e.g. zustand",
		pypi: "Exact PyPI name, e.g. requests",
		nuget: "Search NuGet, e.g. Serilog",
	},
	cn: {
		empty: "暂无可用技术栈。请选择已导入的模板。",
		name: "请输入项目名称。",
		badName: '请修改项目名称：不能以 . 或 - 开头，也不能包含 / \\ : * ? " < > |',
		taken: "工作区目录中已有同名文件夹。",
		rename: "请换一个项目名称。",
		folder: "请选择工作区目录。",
		busy: "请等待当前任务完成。",
		idle: "当前没有创建任务。请先检查项目设置。",
		retry: "查看命令输出，解决问题后从项目设置重试。",
		done: "在工作区中查找项目。如果找不到，请使用“同步项目”。",
		search: "请检查包名，或跳过此包继续。",
		preview: "添加包之前，请检查模板的依赖清单。",
		npm: "搜索 npm，例如 zustand",
		pypi: "输入完整的 PyPI 包名，例如 requests",
		nuget: "搜索 NuGet，例如 Serilog",
	},
	kh: {
		empty: "គ្មាន stack ទេ។ សូមជ្រើសរើសគំរូដែលបាននាំចូល។",
		name: "សូមបញ្ចូលឈ្មោះគម្រោង។",
		badName: 'សូមប្ដូរឈ្មោះគម្រោង៖ មិនអាចចាប់ផ្ដើមដោយ . ឬ - ឬមាន / \\ : * ? " < > |',
		taken: "មានថតឈ្មោះនេះរួចហើយក្នុងថតកន្លែងធ្វើការ។",
		rename: "សូមជ្រើសរើសឈ្មោះគម្រោងផ្សេង។",
		folder: "សូមជ្រើសរើសថតកន្លែងធ្វើការ។",
		busy: "សូមរង់ចាំឱ្យកិច្ចការបច្ចុប្បន្នបញ្ចប់។",
		idle: "គ្មានការបង្កើតគម្រោងកំពុងដំណើរការទេ។ សូមពិនិត្យការកំណត់គម្រោងជាមុន។",
		retry: "ពិនិត្យលទ្ធផលពាក្យបញ្ជា ដោះស្រាយបញ្ហា រួចព្យាយាមម្ដងទៀតពីការកំណត់គម្រោង។",
		done: "រកគម្រោងក្នុងកន្លែងធ្វើការ។ បើរកមិនឃើញ សូមប្រើមុខងារធ្វើសមកាលកម្មគម្រោង។",
		search: "ពិនិត្យឈ្មោះកញ្ចប់ ឬបន្តដោយមិនបន្ថែមវា។",
		preview: "ពិនិត្យបញ្ជីកញ្ចប់របស់គំរូ មុននឹងបន្ថែមកញ្ចប់។",
		npm: "ស្វែងរកក្នុង npm ដូចជា zustand",
		pypi: "ឈ្មោះ PyPI ពេញ ដូចជា requests",
		nuget: "ស្វែងរកក្នុង NuGet ដូចជា Serilog",
	},
} satisfies Record<SupportedLanguage, Record<string, string>>;

export function initLabels(language?: string) {
	return labels[language === "cn" || language === "kh" ? language : "en"];
}
