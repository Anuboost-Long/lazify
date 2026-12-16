// Codex draws by cursor position. Keep enough state to emit plain rows across
// PTY chunks without treating every same-row style or cursor change as a line.
const CONTROL = /\x1b(?:\][^\x07\x1b]*(?:\x07|\x1b\\)|\[[0-?]*[ -/]*[@-~]|[@-Z\\-_])|\r\n?|\n/g;
const MARKER = "LAZIFY-SWARM";
const HOLD_CHARACTERS = 200;
const RECENT_ROWS = 64;
const MIN_DEDUPED_LENGTH = 12;
const STATUS_ROW = new RegExp(
	[
		"^[\\u2800-\\u28ff◐◑◒◓◴◵◶◷✻✶✳✢✽·*›]\\s",
		"\\b(?:thinking|working|esc to interrupt)\\b.*(?:…|\\.\\.\\.|\\(\\d)",
		"\\(\\d+m?\\s?\\d*s?\\s*[·•].*\\)\\s*$",
		"auto mode|shift\\+tab|\\? for shortcuts|context left|bypass permissions|accept edits",
	].join("|"),
	"i",
);
const FRAME_BORDER = /[╭╮╰╯│┃┌┐└┘├┤─━═]/g;
const UNFINISHED = /(?:\x1b(?:\][^\x07\x1b]*\x1b?|\[[0-?]*[ -/]*)?|\r)$/;

export class SwarmTerminalText {
	private carry = "";
	private row: number | null = null;
	private column = 1;
	private pending = "";
	private passing: boolean | null = null;
	private recent: string[] = [];
	private lastWasBlank = true;

	push(chunk: string) {
		const raw = this.carry + chunk;
		const cut = UNFINISHED.exec(raw)?.index ?? raw.length;
		this.carry = raw.slice(cut);
		const text = raw.slice(0, cut);
		let result = "";
		let offset = 0;
		for (const match of text.matchAll(CONTROL)) {
			const visible = text.slice(offset, match.index);
			this.column += visible.length;
			result += visible + this.move(match[0]);
			offset = match.index + match[0].length;
		}
		this.column += text.length - offset;
		return this.transcript(result + text.slice(offset));
	}

	private transcript(text: string) {
		let kept = "";
		let rest = text;
		for (let end = rest.indexOf("\n"); end >= 0; end = rest.indexOf("\n")) {
			const row = rest.slice(0, end);
			kept += this.passing === null ? this.keep(this.pending + row) : this.passing ? row + "\n" : "";
			this.pending = "";
			this.passing = null;
			rest = rest.slice(end + 1);
		}
		if (this.passing !== null) return this.passing ? kept + rest : kept;
		this.pending += rest;
		if (this.pending.length > HOLD_CHARACTERS) {
			this.passing = this.admits(this.pending.trim());
			if (this.passing) {
				kept += this.pending;
				this.lastWasBlank = false;
			}
			this.pending = "";
		}
		return kept;
	}

	private keep(row: string) {
		const trimmed = row.trim();
		const kept = trimmed ? this.admits(trimmed) : !this.lastWasBlank;
		if (kept) this.lastWasBlank = !trimmed;
		return kept ? row + "\n" : "";
	}

	private admits(trimmed: string) {
		if (trimmed.includes(MARKER)) return true;
		const inner = trimmed.replace(FRAME_BORDER, "").trim();
		const frame = inner !== trimmed && (!inner || /^[>›]/.test(inner));
		return !frame && !STATUS_ROW.test(trimmed) && !this.repeats(trimmed);
	}

	private repeats(row: string) {
		const key = row.replace(/\s+/g, "");
		if (key.length < MIN_DEDUPED_LENGTH) return false;
		if (this.recent.some((seen) => seen.includes(key))) return true;
		this.recent.push(key);
		if (this.recent.length > RECENT_ROWS) this.recent.shift();
		return false;
	}

	private move(control: string) {
		if (control[0] !== "\x1b" || ["\x1bD", "\x1bE", "\x1bM"].includes(control)) {
			this.column = 1;
			if (this.row !== null && control !== "\r") this.row += control === "\x1bM" ? -1 : 1;
			return "\n";
		}

		const cursor = /^\x1b\[(\d*)(?:;(\d*))?([HfG`aABCDEFde])$/.exec(control);
		if (!cursor) return "";
		const amount = Number(cursor[1]) || 1;
		const command = cursor[3];
		if ("Hfd".includes(command)) {
			const next = command === "d" ? this.column : Number(cursor[2]) || 1;
			const changed = this.row !== null && this.row !== amount;
			this.row = amount;
			const gap = this.horizontal(next);
			return changed ? "\n" : gap;
		}
		if ("ABEFe".includes(command)) {
			if (this.row !== null) this.row += "AF".includes(command) ? -amount : amount;
			if ("EF".includes(command)) this.column = 1;
			return "\n";
		}
		if (command === "D") return this.horizontal(Math.max(1, this.column - amount));
		return this.horizontal("Ca".includes(command) ? this.column + amount : amount);
	}

	private horizontal(next: number) {
		// Collapse padding to a single gap. Never discard an existing quote,
		// prompt glyph or sentence prefix on a same-row reposition.
		const gap = next !== this.column;
		this.column = next;
		return gap ? " " : "";
	}
}
