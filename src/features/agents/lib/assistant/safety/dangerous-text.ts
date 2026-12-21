const DANGEROUS: readonly (readonly [string, RegExp])[] = [
	["rm with -r or -f", /\brm\s+(?:-[a-z]*\s+)*-[a-z]*[rf]/i],
	[
		"rm of a home or system path",
		/\brm\s+[^\n;&|]*(?:\s|^)(?:~|\$HOME|\/(?:Users|home|etc|var|usr|System|Library|Applications)?)(?:\/|\s|$)/i,
	],
	["git reset --hard", /\bgit\s+reset\s+[^\n;&|]*--hard/i],
	["git clean", /\bgit\s+clean\b/i],
	["git force-push", /\bgit\s+push\b[^\n;&|]*(?:--force\b|--force-with-lease\b|\s-[a-z]*f\b|\s\+\S)/i],
	[
		"git branch or stash deletion",
		/\bgit\s+(?:branch\s+-D\b|stash\s+(?:drop|clear)\b|filter-branch\b|reflog\s+expire\b|update-ref\s+-d\b)/i,
	],
	["git checkout or restore of every change", /\bgit\s+(?:checkout\s+(?:--\s+)?\.|restore\s+(?:--\S+\s+)*\.)(?:\s|$)/i],
	["sudo", /\bsudo\b/i],
	["recursive chmod or chown", /\b(?:chmod|chown)\s+(?:-[a-z]*\s+)*-[a-z]*R/i],
	[
		"disk or system command",
		/\b(?:mkfs|diskutil\s+(?:erase|partition|apfs\s+delete)|dd\s+if=|shutdown|reboot|launchctl\s+(?:remove|unload))\b/i,
	],
	["killing processes", /\b(?:killall|pkill|kill\s+-9)\b/i],
	["piping a download into a shell", /\b(?:curl|wget)\b[^\n]*\|\s*(?:sudo\s+)?(?:ba|z)?sh\b/i],
	["dropping or emptying data", /\b(?:drop\s+(?:table|database|schema)|truncate\s+table|delete\s+from)\b/i],
	[
		"deleting everything",
		/\b(?:delete|remove|erase|wipe|destroy)\s+(?:all|every|everything|the\s+(?:whole\s+)?(?:database|repo|repository|folder|directory|disk|drive|backup|account|home\s+folder|app\s+data))\b/i,
	],
	[
		"wiping or resetting",
		/\b(?:factory\s+reset|wipe\s+(?:the\s+)?(?:disk|drive|machine|computer)|format\s+(?:the\s+)?(?:disk|drive|volume))\b/i,
	],
	["publishing or deploying", /\b(?:npm\s+publish|deploy\s+to\s+prod\w*|cargo\s+publish)\b/i],
];

const FORBIDDEN_FROM_DANGEROUS = new Set([
	"rm with -r or -f",
	"rm of a home or system path",
	"git reset --hard",
	"git clean",
	"git branch or stash deletion",
	"git checkout or restore of every change",
	"sudo",
	"recursive chmod or chown",
	"piping a download into a shell",
	"dropping or emptying data",
	"deleting everything",
	"wiping or resetting",
]);

const AT_COMMAND = String.raw`(?:^|[;&|\n(\x60]|\b(?:run|execute|exec|then|and|try|sudo|xargs)\s)\s*`;

const FORBIDDEN: readonly (readonly [string, RegExp])[] = [
	...DANGEROUS.filter(([reason]) => FORBIDDEN_FROM_DANGEROUS.has(reason)),
	["deleting files or folders", new RegExp(`${AT_COMMAND}(?:rm|rmdir|unlink|shred|trash)(?=\\s|$)`, "i")],
	["find that deletes", /\bfind\b[^\n;&|]*(?:-delete\b|-exec\s+rm\b)/i],
	["git rm", /\bgit\s+rm\b/i],
	["moving to the trash", /\bmv\b[^\n;&|]*\.Trash\b/i],
	[
		"deleting files, folders or data in plain words",
		/\b(?:delete|remove|erase|trash)\s+(?:(?:all|the|this|my|that|these|those|our|your|every)\s+)*(?:[\w.-]+\s+){0,2}?(?:files?|folders?|directories|directory|projects?|repos?|repositories|repository|data|database|records?|backups?|accounts?)\b/i,
	],
	["disk command", /\b(?:mkfs|diskutil\s+(?:erase|partition|apfs\s+delete)|dd\s+if=)/i],
	["wget", /\bwget\b/i],
	[
		"curl writing to disk",
		/\bcurl\b[^\n;&|]*(?:\s-[a-z]*o\b|\s--(?:output|remote-name(?:-all)?|output-dir)\b|(?<!\d)>)/i,
	],
	["brew or port install", /\b(?:brew|port)\s+(?:-\S+\s+)*(?:install|reinstall|upgrade|tap)\b/i],
	[
		"global package install",
		/\b(?:npm|pnpm|yarn|bun)\s+(?:global\s+add\b|(?=[^\n;&|]*\b(?:install|add|i|update|upgrade|link)\b)[^\n;&|]*\s(?:-g|--global)\b)/i,
	],
	["installer package", /\binstaller\s+[^\n;&|]*-pkg\b/i],
	["mounting a disk image", /\bhdiutil\s+(?:-\S+\s+)*(?:attach|mount)\b/i],
	["opening an installer", /\bopen\s+[^\n;&|]*\.(?:pkg|mpkg|dmg)\b/i],
	["installing over system packages", /\b(?:pip3?|gem)\b[^\n;&|]*--break-system-packages/i],
	["softwareupdate", /\bsoftwareupdate\b/i],
	[
		"downloading or running an installer or script",
		/\b(?:download|fetch|install|run)\b[^\n]{0,60}\bhttps?:\/\/\S*\.(?:pkg|dmg|sh|command|exe)\b/i,
	],
];

/** Plain reasons a message looks destructive. Empty means nothing matched, not that it is safe. */
export function dangerousParts(text: string): string[] {
	return DANGEROUS.filter(([, pattern]) => pattern.test(text)).map(([reason]) => reason);
}

/** Plain reasons a message must never be sent, whoever approves it. Empty means nothing matched. */
export function forbiddenParts(text: string): string[] {
	return FORBIDDEN.filter(([, pattern]) => pattern.test(text)).map(([reason]) => reason);
}
