const PASTE = /^\x1b\[200~([\s\S]*?)(?:\x1b\[201~)?$/;
const DELETE_WORD = new Set(["\x17", "\x1b\x7f", "\x1b\b"]);
const DISCARD_LINE = new Set(["\x03", "\x15"]);
// Return on an open @file suggestion inserts the path instead of submitting.
const OPEN_MENTION = /(?:^|\s)@\S+$/;
// A single key or a few digits can answer menus without Return, so alone they stop counting as a draft.
const MENU_ANSWER = /^(?:[\s\S]|0+)$/;
const MENU_ANSWER_MS = 3_000;

/** Typed but not submitted, per run. Letters and digits are masked: only the shape is needed. */
const drafts = new Map<string, string>();
const menuTimers = new Map<string, ReturnType<typeof setTimeout>>();
const listeners = new Set<() => void>();

const characters = new Intl.Segmenter(undefined, { granularity: "grapheme" });

// The next letter becomes part of the character before these.
const JOINER = /[\u17d2\u200d]$/;
const JOINED = "+";

function maskCharacter(character: string) {
	if (/^[\p{M}\u200d]+$/u.test(character)) return JOINER.test(character) ? JOINED : "";
	if (JOINER.test(character)) return `x${JOINED}`;
	if (/^\d$/.test(character)) return "0";
	return /^[\s\\@]+$/.test(character) ? character : "x";
}

/** One letter for each character the user sees, because that is what Backspace deletes. */
const mask = (text: string) => Array.from(characters.segment(text), ({ segment }) => maskCharacter(segment)).join("");

function afterReturn(draft: string) {
	if (draft.endsWith("\\")) return `${draft.slice(0, -1)}\n`;
	return OPEN_MENTION.test(draft) ? `${draft} ` : "";
}

function afterInput(draft: string, data: string) {
	const pasted = PASTE.exec(data)?.[1];
	if (pasted !== undefined) return draft + mask(pasted);
	if (DISCARD_LINE.has(data)) return "";
	if (DELETE_WORD.has(data)) return draft.replace(/\S*\s*$/, "");
	// Terminals also answer the program's queries and report focus through this path.
	if (data.startsWith("\x1b")) return draft;

	let next = draft;
	for (const key of data.match(/[\x00-\x1f\x7f]|[^\x00-\x1f\x7f]+/g) ?? []) {
		if (key === "\x7f" || key === "\b") next = next.replace(/[\s\S]\+?$/, "");
		else if (key === "\r") next = afterReturn(next);
		else if (key === "\n" || key >= " ") next = (next + mask(key)).replace(/\+[x0]/g, "");
	}
	return next;
}

function setDraft(runId: string, draft: string) {
	clearTimeout(menuTimers.get(runId));
	menuTimers.delete(runId);
	if (MENU_ANSWER.test(draft))
		menuTimers.set(
			runId,
			setTimeout(() => setDraft(runId, ""), MENU_ANSWER_MS),
		);

	if (draft) drafts.set(runId, draft);
	else if (drafts.delete(runId)) for (const listener of [...listeners]) listener();
}

export function trackUnsentText(runId: string, data: string) {
	const draft = drafts.get(runId) ?? "";
	const next = afterInput(draft, data);
	if (next !== draft) setDraft(runId, next);
}

export const hasUnsentText = (runId: string) => drafts.has(runId);

/** Called whenever a session's draft is submitted or cleared. */
export function onUnsentTextCleared(listener: () => void) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}
