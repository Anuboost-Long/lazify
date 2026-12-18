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

/** Plain reasons a message looks destructive. Empty means nothing matched, not that it is safe. */
export function dangerousParts(text: string): string[] {
	return DANGEROUS.filter(([, pattern]) => pattern.test(text)).map(([reason]) => reason);
}
