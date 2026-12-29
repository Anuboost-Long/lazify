import { Terminal } from "@xterm/headless";

const MARKER = "LAZIFY-SWARM";
const COLUMNS = 120;
const ROWS = 30;
const SCROLLBACK = 10_000;
const WRITE_CHUNK = 32_768;
const RECENT_ROWS = 64;
const MIN_DEDUPED_LENGTH = 12;
const FRAME_BORDER = /[╭╮╰╯│┃┌┐└┘├┤─━═]/g;
const STATUS_ROW = new RegExp(
	[
		"^[\\u2800-\\u28ff◐◑◒◓◴◵◶◷✻✶✳✢✽·*]\\s",
		"\\b(?:thinking|working|waddling|esc to interrupt)\\b.*(?:…|\\.\\.\\.|\\(\\d)",
		"\\(\\d+m?\\s?\\d*s?\\s*[·•].*\\)\\s*$",
		"auto mode|shift\\+tab|\\? for shortcuts|context left|bypass permissions|accept edits|for agents|advisor tool",
	].join("|"),
	"i",
);

/**
 * What a worker's terminal shows, as plain text. Agents repaint single cells
 * and jump the cursor, so the byte stream is not a transcript; a terminal
 * emulator turns it into the rows a person would see.
 *
 * Rows that scrolled off are final and kept as text. Only the visible rows are
 * read again after each write.
 */
export class SwarmScreen {
	private readonly terminal: Terminal;
	private settled = "";
	private settledRows = 0;
	private lastWasBlank = true;
	private readonly recent: string[] = [];

	constructor(cols = COLUMNS, rows = ROWS) {
		this.terminal = new Terminal({ cols, rows, scrollback: SCROLLBACK, allowProposedApi: true });
	}

	write(data: string) {
		// The synchronous path keeps the transcript in step with the event that carried
		// the bytes; the async one would answer after the caller has already read.
		const core = (this.terminal as unknown as { _core: { writeSync(data: string): void } })._core;
		for (let offset = 0; offset < data.length; offset += WRITE_CHUNK)
			core.writeSync(data.slice(offset, offset + WRITE_CHUNK));
	}

	text() {
		const buffer = this.terminal.buffer.active;
		this.settleRowsAbove(buffer.baseY);
		const visible = this.rows(buffer.baseY, buffer.length, this.lastWasBlank, false);
		const text = this.settled + visible.text;
		// A row the cursor is still on has no end yet, so it cannot hold a finished line.
		return visible.open ? text.trimEnd() : text.replace(/\n(?:[ \t]*\n)+$/, "\n");
	}

	/** The rows on screen now, unfiltered and without scrollback. */
	visible() {
		const buffer = this.terminal.buffer.active;
		return Array.from(
			{ length: this.terminal.rows },
			(_, row) => buffer.getLine(buffer.baseY + row)?.translateToString(true) ?? "",
		);
	}

	private settleRowsAbove(end: number) {
		if (end <= this.settledRows) return;
		const settled = this.rows(this.settledRows, end, this.lastWasBlank, true);
		this.settled += settled.text;
		this.lastWasBlank = settled.endsBlank;
		this.settledRows = end;
	}

	private rows(from: number, to: number, startsBlank: boolean, remember: boolean) {
		const buffer = this.terminal.buffer.active;
		let text = "";
		let blank = startsBlank;
		let joined = "";
		let rowStart = from;
		let lastContent = { start: -1, end: -1 };
		const flush = (end: number) => {
			const row = joined.trimEnd();
			joined = "";
			if (!this.admits(row, remember)) return;
			const empty = !row.trim();
			if (empty && blank) return;
			text += row + "\n";
			blank = empty;
			if (!empty) lastContent = { start: rowStart, end };
		};
		for (let index = from; index < to; index++) {
			const line = buffer.getLine(index);
			if (!line) continue;
			if (!line.isWrapped && index > from) {
				flush(index - 1);
				rowStart = index;
			}
			const continues = index + 1 < to && buffer.getLine(index + 1)?.isWrapped === true;
			joined += line.translateToString(!continues);
		}
		flush(to - 1);
		const cursor = buffer.baseY + buffer.cursorY;
		const open = !remember && cursor >= lastContent.start && cursor <= lastContent.end;
		return { text, endsBlank: blank, open };
	}

	private admits(row: string, remember: boolean) {
		const trimmed = row.trim();
		if (!trimmed) return true;
		if (trimmed.includes(MARKER)) return true;
		const inner = trimmed.replace(FRAME_BORDER, "").trim();
		const frame = inner !== trimmed && (!inner || /^[>›❯]/.test(inner));
		return !frame && !STATUS_ROW.test(trimmed) && !this.repeats(trimmed, remember);
	}

	private repeats(row: string, remember: boolean) {
		const key = row.replace(/\s+/g, "");
		if (key.length < MIN_DEDUPED_LENGTH) return false;
		if (this.recent.some((seen) => seen.includes(key))) return true;
		if (remember) {
			this.recent.push(key);
			if (this.recent.length > RECENT_ROWS) this.recent.shift();
		}
		return false;
	}

	dispose() {
		this.terminal.dispose();
	}
}
