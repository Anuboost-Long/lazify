import { normalizeLanguage } from "@/i18n/i18n";

const labels = {
	en: {
		emptyHint: "Create a project or sync an existing folder to see its path and tools here.",
		remote: "Remote URL",
		idle: "Run a script above to see its output here.",
		starting: "Starting script…",
		waiting: "Waiting for you",
		started: "Started",
		installed: "Installed",
		tasksFailed: "Couldn't create the tasks",
		noTasks: "Scan the project again, then try again.",
	},
	cn: {
		emptyHint: "新建项目或同步已有文件夹，即可在这里查看路径和工具。",
		remote: "远程地址",
		idle: "运行上方的脚本，即可在这里查看输出。",
		starting: "正在启动脚本…",
		waiting: "正在等你回复",
		started: "启动时间",
		installed: "已安装",
		tasksFailed: "无法创建任务",
		noTasks: "请重新扫描项目，然后重试。",
	},
	kh: {
		emptyHint: "បង្កើតគម្រោង ឬធ្វើសមកាលកម្មថតដែលមានស្រាប់ ដើម្បីមើលផ្លូវ និងឧបករណ៍នៅទីនេះ។",
		remote: "អាសយដ្ឋានពីចម្ងាយ",
		idle: "ដំណើរការស្គ្រីបខាងលើ ដើម្បីមើលលទ្ធផលនៅទីនេះ។",
		starting: "កំពុងចាប់ផ្ដើមស្គ្រីប…",
		waiting: "កំពុងរង់ចាំអ្នក",
		started: "ចាប់ផ្ដើម",
		installed: "បានដំឡើង",
		tasksFailed: "មិនអាចបង្កើតកិច្ចការបានទេ",
		noTasks: "ស្កេនគម្រោងម្ដងទៀត រួចព្យាយាមម្ដងទៀត។",
	},
};

export function workspaceLabels(language: string) {
	return labels[normalizeLanguage(language)];
}
