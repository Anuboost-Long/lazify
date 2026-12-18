import type { SupportedLanguage } from "@/i18n/i18n";

const labels = {
	en: {
		tasks: "Tasks",
		task: "Task",
		allAgents: "All agents",
		newTask: "New task",
		taskName: "Task name",
		createTask: "Create task",
		working: "Working",
		standby: "Standing by",
		waiting: "Waiting",
		stopped: "Stopped",
		solo: "Solo",
		swarm: "Swarm",
		all: "All activity",
		start: "Start swarm",
		remove: "Remove workspace",
	},
	cn: {
		tasks: "任务",
		task: "任务",
		allAgents: "所有智能体",
		newTask: "新建任务",
		taskName: "任务名称",
		createTask: "创建任务",
		working: "工作中",
		standby: "待命",
		waiting: "等待中",
		stopped: "已停止",
		solo: "独立",
		swarm: "协作组",
		all: "全部活动",
		start: "启动协作组",
		remove: "移除工作区",
	},
	kh: {
		tasks: "កិច្ចការ",
		task: "កិច្ចការ",
		allAgents: "ភ្នាក់ងារទាំងអស់",
		newTask: "កិច្ចការថ្មី",
		taskName: "ឈ្មោះកិច្ចការ",
		createTask: "បង្កើតកិច្ចការ",
		working: "កំពុងធ្វើការ",
		standby: "រង់ចាំ",
		waiting: "កំពុងរង់ចាំ",
		stopped: "បានបញ្ឈប់",
		solo: "ឯករាជ្យ",
		swarm: "ក្រុម",
		all: "សកម្មភាពទាំងអស់",
		start: "ចាប់ផ្តើមក្រុម",
		remove: "លុបកន្លែងធ្វើការ",
	},
} satisfies Record<SupportedLanguage, Record<string, string>>;

export function monitorLabels(language?: string) {
	return labels[language === "cn" || language === "kh" ? language : "en"];
}
