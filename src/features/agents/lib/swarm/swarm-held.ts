import type { PtyBacklog, PtyDataEvent } from "@/platform/terminal";

import { SwarmScreen } from "./swarm-screen";

// Larger than any panel, so the cursor moves of a bigger terminal aren't clamped.
const COLUMNS = 300;
const ROWS = 100;

const TITLE = "thisconversationisopeninanotherapp";
const FRAME_AND_SPACE = /[\s│┃|]+/g;
const PROMPT_MARKER = /^[\s│┃|]*[›❯]/;
const CHOICE_KEY = /^\S{1,3}\s+/;
// The dialog can mark its own choices the way a composer marks its line.
const DIALOG_CHOICES = new Set([
	"retry",
	"fork",
	"continue in new chat",
	"start fresh",
	"unarchive",
	"command center",
	"other chats",
	"exit",
	"transcript",
]);

const squeeze = (text: string) => text.replace(FRAME_AND_SPACE, "").toLowerCase();

function isComposer(row: string) {
	const marker = PROMPT_MARKER.exec(row)?.[0];
	if (marker === undefined) return false;
	const [first] = row
		.slice(marker.length)
		.replace("🔒", "")
		.trim()
		.toLowerCase()
		.split(/\s{2,}/);
	return !DIALOG_CHOICES.has(first) && !DIALOG_CHOICES.has(first.replace(CHOICE_KEY, ""));
}

/**
 * Codex's "open in another app" screen, where an `f` in typed text forks the
 * conversation. A message that only quotes it has a composer underneath, and
 * text just pasted into a composer can quote it too.
 */
function showsHeldDialog(rows: string[], pasted: string) {
	const compact = rows.map(squeeze);
	let screen = compact.join("");
	const echo = squeeze(pasted);
	// Masked at the same length, so positions still line up with the rows.
	if (echo.includes(TITLE)) screen = screen.replaceAll(echo, " ".repeat(echo.length));
	const title = screen.lastIndexOf(TITLE);
	if (title < 0) return false;
	const after = screen.slice(title + TITLE.length);
	const offered = after.includes("pressrtocontinuehere") || (after.includes("rretry") && after.includes("ffork"));
	if (!offered) return false;
	let end = 0;
	const titleRow = compact.findIndex((row) => {
		end += row.length;
		return end >= title + TITLE.length;
	});
	return !rows.slice(titleRow + 1).some(isComposer);
}

const MARKER = /^[\s│┃|]*[›❯>](?=\s|$)/;
const NUMBERED = /^[\s│┃|]*\d+[.)]\s/;
const EXIT_CHOICE = /^(?:\d+[.)])?no,(?:exit|quit)/;
const ANSWER = /^(?:yes|no),/;
const MENU_ROWS = 12;

/**
 * A question whose highlighted answer Return would pick: a numbered menu, or the
 * trust question, with no composer underneath. Rows that only echo `pasted` don't count.
 */
function showsQuestion(rows: string[], pasted: string) {
	const echo = squeeze(pasted);
	const lines = rows.map((row) => {
		const marked = MARKER.test(row);
		const content = row.replace(MARKER, "");
		const squeezed = squeeze(content);
		const echoed = squeezed !== "" && echo.includes(squeezed);
		const numbered = !echoed && NUMBERED.test(content);
		return { squeezed, echoed, numbered, choice: marked && numbered, marked };
	});
	const lastRow = (matches: (line: (typeof lines)[number], index: number) => boolean) =>
		lines.reduce((last, line, index) => (matches(line, index) ? index : last), -1);
	const menu = lastRow(
		({ choice }, index) =>
			choice && lines.some((line, other) => other !== index && line.numbered && Math.abs(other - index) <= MENU_ROWS),
	);
	const exit = lastRow(({ squeezed, echoed }) => !echoed && EXIT_CHOICE.test(squeezed));
	const trust = lines.slice(0, Math.max(exit, 0)).some(({ squeezed, echoed }) => !echoed && squeezed.includes("trust"));
	const question = Math.max(menu, trust ? exit : -1);
	if (question < 0) return false;
	return !lines
		.slice(question + 1)
		.some(({ marked, numbered, echoed, squeezed }) => marked && (echoed || (!numbered && !ANSWER.test(squeezed))));
}

/** Follows one session's output to say whether it is safe to type into it. */
export function heldSessionWatch() {
	let backlog: PtyBacklog = { data: "", seq: 0 };
	const live: PtyDataEvent[] = [];
	const visibleRows = () => {
		const screen = new SwarmScreen(COLUMNS, ROWS);
		screen.write(backlog.data);
		for (const chunk of live) if (chunk.seq === undefined || chunk.seq > backlog.seq) screen.write(chunk.data);
		const rows = screen.visible();
		screen.dispose();
		return rows;
	};
	return {
		output(event: PtyDataEvent) {
			live.push(event);
		},
		backlog(next: PtyBacklog) {
			backlog = next;
		},
		/** `pasted` is text already typed into the session, whose echo doesn't count. */
		blocker(pasted = ""): "dialog" | "question" | null {
			const rows = visibleRows();
			if (showsHeldDialog(rows, pasted)) return "dialog";
			return showsQuestion(rows, pasted) ? "question" : null;
		},
	};
}
