import { useTranslation } from "react-i18next";

import { normalizeLanguage } from "@/i18n/i18n";

const labels = {
	en: {
		readFailed: "Couldn't load the tasks",
		changeFailed: "Couldn't save the change",
		taskGone: "This task no longer exists. It may have been deleted somewhere else.",
		copyFailed: "Couldn't copy the prompt",
		copyFailedHint: "The clipboard refused it. Try again, or select the text and copy it.",
		historyFailed: "Couldn't load what was sent before.",
		agentsFailed: "Couldn't check which agents are running. Close this and open it again.",
		sendFailed: "The prompt wasn't sent",
		agentEnded: "That agent has ended. Choose another one.",
		promptEmpty: "The prompt is empty. Add a description to the task, then send it again.",
		notKept: "The prompt was sent",
		notKeptHint: "It couldn't be added to the task's history, so there is no need to send it again.",
	},
	cn: {
		readFailed: "无法加载任务",
		changeFailed: "无法保存更改",
		taskGone: "此任务已不存在，可能已在别处删除。",
		copyFailed: "无法复制提示词",
		copyFailedHint: "剪贴板拒绝了复制。请重试，或选中文本后复制。",
		historyFailed: "无法加载之前发送的内容。",
		agentsFailed: "无法检查正在运行的代理。请关闭后重新打开。",
		sendFailed: "提示词未发送",
		agentEnded: "该代理已结束。请选择其他代理。",
		promptEmpty: "提示词为空。请为任务添加描述，然后重新发送。",
		notKept: "提示词已发送",
		notKeptHint: "无法将其添加到任务历史记录，无需再次发送。",
	},
	kh: {
		readFailed: "មិនអាចផ្ទុកកិច្ចការបានទេ",
		changeFailed: "មិនអាចរក្សាទុកការផ្លាស់ប្ដូរបានទេ",
		taskGone: "កិច្ចការនេះលែងមានទៀតហើយ។ វាអាចត្រូវបានលុបនៅកន្លែងផ្សេង។",
		copyFailed: "មិនអាចចម្លងប្រូមផ្តបានទេ",
		copyFailedHint: "ក្ដារតម្បៀតខ្ទាស់បានបដិសេធ។ សូមព្យាយាមម្ដងទៀត ឬជ្រើសអត្ថបទ រួចចម្លង។",
		historyFailed: "មិនអាចផ្ទុកអ្វីដែលបានផ្ញើពីមុនបានទេ។",
		agentsFailed: "មិនអាចពិនិត្យភ្នាក់ងារដែលកំពុងដំណើរការបានទេ។ សូមបិទ រួចបើកម្ដងទៀត។",
		sendFailed: "ប្រូមផ្តមិនត្រូវបានផ្ញើទេ",
		agentEnded: "ភ្នាក់ងារនោះបានបញ្ចប់ហើយ។ សូមជ្រើសភ្នាក់ងារផ្សេង។",
		promptEmpty: "ប្រូមផ្តទទេ។ សូមបន្ថែមការពិពណ៌នាទៅកិច្ចការ រួចផ្ញើម្ដងទៀត។",
		notKept: "ប្រូមផ្តត្រូវបានផ្ញើហើយ",
		notKeptHint: "មិនអាចបន្ថែមវាទៅប្រវត្តិកិច្ចការបានទេ ដូច្នេះមិនចាំបាច់ផ្ញើម្ដងទៀតទេ។",
	},
};

export type TaskLabels = (typeof labels)["en"];

export function useTaskLabels(): TaskLabels {
	const { i18n } = useTranslation();
	return labels[normalizeLanguage(i18n.resolvedLanguage ?? i18n.language)];
}
