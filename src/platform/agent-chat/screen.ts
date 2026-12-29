import { Terminal } from "@xterm/headless";
import type { IBufferCell, IBufferLine } from "@xterm/headless";

import { onPtyData, ptyBacklog } from "@/platform/scripts";

export interface ScreenReading {
	/** The composer holds exactly the text just pasted, so Return submits it. */
	echoed: boolean;
	menu: boolean;
	composer: "empty" | "draft" | "missing";
	signInOrTrust: boolean;
}

// Larger than any panel, so the cursor moves of a bigger terminal aren't clamped.
const COLUMNS = 300;
const ROWS = 100;
const LIVE_ROWS = 12;

const NUMBERED_CHOICE = /^[\s│┃|]*[>❯›▶→»▸]\s*\d+[.)]\s/;
const MENU_HINT =
	/enter to (?:select|confirm|submit|choose|continue)|esc to (?:cancel|exit|reject)|press enter|\(y\/n\)/i;
const SIGN_IN_OR_TRUST =
	/do you trust|trust (?:this|the) (?:folder|files|directory)|sign in|log in|paste (?:the |your )?(?:code|key)|api key/i;
const COMPOSER = /^[\s│┃|]*[›❯>](?=\s|$)/;
const COMPOSER_END = /^\s*$|^\s*[╰└─━═]/;
const FRAME = /[\s│┃|╮╯┐┘]/;
const PLACEHOLDER = 'Try "';
const BRIGHT_BLACK = 8;
const DARKEST_HINT = 0x40;
const LIGHTEST_HINT = 0xc0;
const NUMBERED_ROW = /^[\s│┃|]*\d+[.)]\s/;
const RULE = /^\s*[╰└─━═]/;
const PASTE_MARKER = "[Pastedtext";

const isHint = (cell: IBufferCell) => {
	if (cell.isDim() || cell.isInverse()) return true;
	if (cell.isFgPalette()) return cell.getFgColor() === BRIGHT_BLACK;
	if (!cell.isFgRGB()) return false;

	const color = cell.getFgColor();
	const level = color & 0xff;
	return color === level * 0x010101 && level >= DARKEST_HINT && level <= LIGHTEST_HINT;
};

function typedText(line: IBufferLine, from: number) {
	let text = "";
	for (let column = from; column < line.length; column++) {
		const cell = line.getCell(column);
		const chars = cell?.getChars();
		if (cell && chars && !FRAME.test(chars) && !isHint(cell)) text += chars;
	}
	return text;
}

const markerEnd = (row: string) => COMPOSER.exec(row)?.[0].length ?? 0;

const squeeze = (text: string) => text.replace(/[\s│┃|]+/g, "");
const isMenuRow = (row: string) => NUMBERED_CHOICE.test(row) || MENU_HINT.test(row);

const shownAt = (rows: string[], index: number, start: number) =>
	squeeze(index === start ? rows[index].slice(markerEnd(rows[index])) : rows[index]);

/** The last row of the composer at `start` that holds all of `pasted`, or -1. */
function echoEnd(rows: string[], start: number, bottomMarker: number, pasted: string) {
	const reaches = (index: number) => (index >= bottomMarker ? index : -1);
	let left = squeeze(pasted);

	for (let index = start; index < rows.length && !(index > start && RULE.test(rows[index])); index++) {
		const shown = shownAt(rows, index, start);
		if (shown.startsWith(PASTE_MARKER)) return reaches(index);
		if (!left.startsWith(shown)) return -1;
		left = left.slice(shown.length);
		if (!left) return reaches(index);
	}
	return -1;
}

function menuAfterEcho(rows: string[], end: number) {
	const after = rows.slice(end + 1);
	const rule = after.findIndex((row) => RULE.test(row));
	const attached = after.slice(0, rule < 0 ? after.length : rule);

	return after.some(isMenuRow) || attached.some((row) => NUMBERED_ROW.test(row));
}

function draftAt(lines: (IBufferLine | undefined)[], rows: string[], marked: number) {
	let typed = "";
	for (let index = marked; index < rows.length; index++) {
		const line = lines[index];
		if (!line || (index > marked && COMPOSER_END.test(rows[index]))) break;
		typed += typedText(line, index === marked ? markerEnd(rows[index]) : 0);
	}
	return typed !== "" && !rows[marked].replace(COMPOSER, "").trim().startsWith(PLACEHOLDER);
}

function read(terminal: Terminal, pasted?: string): ScreenReading {
	const buffer = terminal.buffer.active;
	const lines = Array.from({ length: terminal.rows }, (_, row) => buffer.getLine(buffer.baseY + row));
	const rows = lines.map((line) => line?.translateToString(true) ?? "");
	const filled = rows.flatMap((row, index) => (row.trim() ? [index] : []));
	const live = filled.slice(-LIVE_ROWS);
	const signInOrTrust = SIGN_IN_OR_TRUST.test(rows.join("\n"));
	const markers = live.filter((index) => COMPOSER.test(rows[index]));
	const marked = markers.at(-1);
	if (marked === undefined)
		return { echoed: false, menu: live.some((index) => isMenuRow(rows[index])), signInOrTrust, composer: "missing" };

	if (pasted) {
		const end = markers.reduce((last, start) => {
			const found = echoEnd(rows, start, marked, pasted);
			return found >= 0 ? found : last;
		}, -1);
		if (end >= 0) return { echoed: true, menu: menuAfterEcho(rows, end), signInOrTrust, composer: "draft" };
	}

	// A menu above an open composer is text left from earlier.
	const composer = markers.reduce((last, index) => (NUMBERED_CHOICE.test(rows[index]) ? last : index), -1);
	const menu = live.some((index) => index > composer && isMenuRow(rows[index]));
	return { echoed: false, menu, signInOrTrust, composer: draftAt(lines, rows, marked) ? "draft" : "empty" };
}

/** Follows what one terminal shows until disposed, so it can be read without waiting. */
export async function openScreen(runId: string) {
	const terminal = new Terminal({ cols: COLUMNS, rows: ROWS, allowProposedApi: true });
	// The asynchronous write would answer after the caller has already read.
	const core = (terminal as unknown as { _core: { writeSync(data: string): void } })._core;
	const early: { data: string; seq?: number }[] = [];
	let restored = false;

	const stop = onPtyData((event) => {
		if (event.runId !== runId) return;
		if (restored) core.writeSync(event.data);
		else early.push(event);
	});
	const backlog = await ptyBacklog(runId).catch(() => ({ data: "", seq: 0 }));
	core.writeSync(backlog.data);
	for (const chunk of early) if (chunk.seq === undefined || chunk.seq > backlog.seq) core.writeSync(chunk.data);
	restored = true;

	return {
		read: (pasted?: string) => read(terminal, pasted),
		dispose: () => {
			stop();
			terminal.dispose();
		},
	};
}

export async function readScreen(runId: string): Promise<ScreenReading> {
	const screen = await openScreen(runId);
	const reading = screen.read();
	screen.dispose();
	return reading;
}
