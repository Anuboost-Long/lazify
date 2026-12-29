/** The first `length` characters, one fewer when that would split an emoji: half of one can't be saved. */
export function cutText(text: string, length: number): string {
	const cut = text.slice(0, length);

	return /[\uD800-\uDBFF]$/.test(cut) ? cut.slice(0, -1) : cut;
}
