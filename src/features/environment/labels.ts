import type { SupportedLanguage } from "@/i18n/i18n";

const labels = {
	en: {
		retry: "Close this dialog and try again.",
		check: "Couldn’t check for updates.",
		node: "Couldn’t apply the Node.js version.",
		list: "Couldn’t list listening processes.",
		kill: "Couldn’t end the process.",
		changed:
			"This process changed or ended since the list was read, so nothing was stopped. Check the list and try again.",
		versions: "Couldn’t list the Node.js versions.",
		reread: "Couldn’t read this tool again. Refresh to see its current state.",
		tools: "Tools on this computer",
		toolsAbout: "What Lazify and your projects can use. Update what you have, or install what’s missing.",
		installed: "{count} of {total} installed",
		update: "Check for updates",
		rescan: "Scan tools again",
		scanning: "Scanning tools…",
	},
	cn: {
		retry: "请关闭此对话框后重试。",
		check: "无法检查更新。",
		node: "无法应用 Node.js 版本。",
		list: "无法列出监听端口的进程。",
		kill: "无法结束进程。",
		changed: "读取列表后，此进程已更改或已结束，因此未停止任何进程。请查看列表后重试。",
		versions: "无法列出 Node.js 版本。",
		reread: "无法重新读取此工具。请刷新以查看其当前状态。",
		tools: "此计算机上的工具",
		toolsAbout: "Lazify 和你的项目可以使用的工具。更新已有的，或安装缺少的。",
		installed: "已安装 {count}/{total}",
		update: "检查更新",
		rescan: "重新扫描工具",
		scanning: "正在扫描工具…",
	},
	kh: {
		retry: "បិទប្រអប់នេះ ហើយព្យាយាមម្ដងទៀត។",
		check: "មិនអាចពិនិត្យរកកំណែថ្មីបានទេ។",
		node: "មិនអាចអនុវត្តកំណែ Node.js បានទេ។",
		list: "មិនអាចបង្ហាញបញ្ជីដំណើរការដែលកំពុងស្តាប់ច្រកបានទេ។",
		kill: "មិនអាចបញ្ចប់ដំណើរការបានទេ។",
		changed:
			"ដំណើរការនេះបានផ្លាស់ប្ដូរ ឬបានបញ្ចប់ បន្ទាប់ពីអានបញ្ជី ដូច្នេះគ្មានអ្វីត្រូវបានបញ្ឈប់ទេ។ សូមពិនិត្យបញ្ជី ហើយព្យាយាមម្ដងទៀត។",
		versions: "មិនអាចបង្ហាញបញ្ជីកំណែ Node.js បានទេ។",
		reread: "មិនអាចអានឧបករណ៍នេះម្ដងទៀតបានទេ។ សូមផ្ទុកឡើងវិញ ដើម្បីមើលស្ថានភាពបច្ចុប្បន្ន។",
		tools: "ឧបករណ៍នៅលើកុំព្យូទ័រនេះ",
		toolsAbout: "អ្វីដែល Lazify និងគម្រោងរបស់អ្នកអាចប្រើបាន។ ធ្វើបច្ចុប្បន្នភាពអ្វីដែលមាន ឬដំឡើងអ្វីដែលខ្វះ។",
		installed: "បានដំឡើង {count} ក្នុងចំណោម {total}",
		update: "ពិនិត្យរកកំណែថ្មី",
		rescan: "ស្កែនឧបករណ៍ម្ដងទៀត",
		scanning: "កំពុងស្កែនឧបករណ៍…",
	},
} satisfies Record<SupportedLanguage, Record<string, string>>;

export function environmentLabels(language?: string) {
	return labels[language === "cn" || language === "kh" ? language : "en"];
}
