/** `/ \ : * ? " < > |` and control characters: not usable in a folder name everywhere, or a path of their own. */
const UNSAFE_CHARACTER = /[/\\:*?"<>|\p{Cc}]/u;

/** Whether the name is one plain folder: a leading dot climbs or hides, a leading dash reads as a CLI flag. */
export function isProjectName(value: string) {
	const name = value.trim();

	return name !== "" && !/^[.-]/.test(name) && !UNSAFE_CHARACTER.test(name);
}
