import { act } from "@testing-library/react";
// @vitest-environment jsdom
import { Terminal, type ILink, type ILinkProvider } from "@xterm/xterm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { stopTerminalPool } from "@/shared/terminal";
import { forgetAllColorSchemes } from "@/shared/terminal/color-scheme-notify";
import { registerFileLinks, type FileLinkHandlers } from "@/shared/terminal/file-link-provider";
import { acquire, attach, detach, disposeRun, setTerminalTheme } from "@/shared/terminal/terminal-pool";

const clipboard = vi.hoisted(() => ({ readClipboardText: vi.fn(), saveClipboardImage: vi.fn() }));
vi.mock("@/platform/system", () => clipboard);

const built: Terminal[] = [];

/** The real parser and buffer; only the drawing, which jsdom can't do, is left out. */
vi.mock("@xterm/xterm", async (original) => {
	const { Terminal: Real } = await original<typeof import("@xterm/xterm")>();
	return {
		Terminal: class extends Real {
			disposed = false;
			constructor(options?: ConstructorParameters<typeof Real>[0]) {
				super({ ...options, allowProposedApi: true });
				built.push(this);
			}
			open() {}
			paste(data: string) {
				this.input(data);
			}
			dispose() {
				this.disposed = true;
				super.dispose();
			}
		},
	};
});
vi.mock("@xterm/addon-fit", () => ({
	FitAddon: class {
		activate() {}
		dispose() {}
		fit() {}
	},
}));

const ptyWrite = vi.fn();
const ptyBacklog = vi.fn();
let killed: (event: { runId: string }) => void = () => undefined;
let printed: (event: { runId: string; data: string; seq: number }) => void = () => undefined;

const settle = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 60))));
const typed = () => ptyWrite.mock.calls.map(([, data]) => data as string);

beforeEach(() => {
	built.length = 0;
	ptyWrite.mockReset();
	ptyBacklog.mockReset().mockResolvedValue({ data: "", seq: 0 });
	forgetAllColorSchemes();
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe() {}
			disconnect() {}
		},
	);
	for (const property of ["offsetWidth", "offsetHeight"]) {
		Object.defineProperty(HTMLElement.prototype, property, { configurable: true, get: () => 400 });
	}
	Object.defineProperty(globalThis, "lazify", {
		configurable: true,
		value: {
			ptyResize: vi.fn(),
			ptyWrite,
			ptyBacklog,
			onPtyData: (listener: typeof printed) => {
				printed = listener;
				return () => undefined;
			},
			onSessionKilled: (listener: typeof killed) => {
				killed = listener;
				return () => undefined;
			},
		},
	});
});
afterEach(() => {
	stopTerminalPool();
	document.body.replaceChildren();
	vi.unstubAllGlobals();
});

function mountPoint() {
	const container = document.createElement("div");
	document.body.append(container);
	return container;
}

describe("file links", () => {
	async function linksIn(line: string, resolve: FileLinkHandlers["resolve"]) {
		const term = new Terminal({ cols: 80 });
		let provider: ILinkProvider | undefined;
		term.registerLinkProvider = (given) => {
			provider = given;
			return { dispose: () => undefined };
		};
		registerFileLinks(term, { resolve, open: vi.fn() });
		await new Promise<void>((done) => term.write(line, done));
		return Promise.race([
			new Promise<ILink[] | undefined>((done) => provider!.provideLinks(1, done)),
			new Promise<"no answer">((done) => setTimeout(() => done("no answer"), 100)),
		]);
	}
	const found = async (path: string) => `/p/${path}`;

	it.each([
		["wide Chinese text", "修改 src/a.ts", 6],
		["Khmer marks sharing a cell", "ខ្មែរ src/a.ts", null],
		["an emoji", "🚀 src/a.ts", null],
		["plain text", "see src/a.ts", 5],
	])("sit on the path after %s", async (_, line, column) => {
		const links = await linksIn(line, found);
		if (links === "no answer" || !links) throw new Error("no links");
		const { start, end } = links[0].range;

		const term = new Terminal({ cols: 80 });
		await new Promise<void>((done) => term.write(line, done));
		const cells = term.buffer.active.getLine(0)!;
		const covered = Array.from({ length: end.x - start.x + 1 }, (_unused, at) =>
			cells.getCell(start.x - 1 + at)!.getChars(),
		).join("");
		expect(covered).toBe("src/a.ts");
		if (column) expect(start.x).toBe(column);
	});

	it("still answers when one path can't be looked up", async () => {
		const links = await linksIn("src/a.ts src/b.ts", async (path) => {
			if (path === "src/a.ts") throw new Error("denied");
			return `/p/${path}`;
		});
		expect(Array.isArray(links) && links.map((link) => link.text)).toEqual(["src/b.ts"]);
	});
});

describe("what the pool types into a session by itself", () => {
	const QUERIES = "\x1b[c\x1b[6n\x1b[?996n";

	it("answers a program's questions once, not again when its terminal is rebuilt", async () => {
		ptyBacklog.mockResolvedValue({ data: QUERIES, seq: 5 });
		attach(acquire("run", false), mountPoint());
		await settle();
		const answers = typed().length;
		expect(answers).toBe(3);

		attach(acquire("run", false), mountPoint());
		await settle();
		expect(built).toHaveLength(2);
		expect(typed()).toHaveLength(answers);

		// What the program asks from here on is new, and what the user types always goes through.
		built[1].input("x");
		act(() => printed({ runId: "run", data: "\x1b[?996n", seq: 6 }));
		await settle();
		expect(typed().slice(answers)).toContain("x");
		expect(
			typed()
				.slice(answers)
				.filter((data) => data.includes("997")),
		).not.toHaveLength(0);
	});

	it("reports the colour scheme when it changes, not each time a terminal is shown", async () => {
		setTerminalTheme("dark");
		attach(acquire("agent"), mountPoint());
		await settle();
		act(() => printed({ runId: "agent", data: "\x1b[?2031h", seq: 1 }));
		await settle();
		ptyWrite.mockClear();

		setTerminalTheme("dark");
		expect(typed()).toEqual([]);
		setTerminalTheme("light");
		expect(typed()).toEqual(["\x1b[?997;2n"]);
		setTerminalTheme("dark");
	});
});

it("does not build a terminal for a run that was already killed", async () => {
	const container = mountPoint();
	const pooled = acquire("run");
	attach(pooled, container);
	await settle();
	act(() => killed({ runId: "run" }));

	attach(pooled, container);
	await settle();
	detach(pooled, container);
	expect(built.filter((term) => !(term as Terminal & { disposed: boolean }).disposed)).toEqual([]);
	expect(ptyBacklog).toHaveBeenCalledTimes(1);
});

describe("pasting", () => {
	const paste = (container: HTMLElement) =>
		container.firstElementChild!.dispatchEvent(
			new KeyboardEvent("keydown", { key: "v", ctrlKey: true, bubbles: true }),
		);

	it("looks for an image when the clipboard's text can't be read", async () => {
		clipboard.readClipboardText.mockRejectedValue({ code: "x", message: "not text" });
		clipboard.saveClipboardImage.mockResolvedValue("/tmp/shot.png");
		const container = mountPoint();
		attach(acquire("run"), container);
		await settle();
		paste(container);
		await settle();
		expect(typed().join("")).toContain('"/tmp/shot.png"');
	});

	it("drops a paste that arrives after the run is gone", async () => {
		let read: (text: string) => void = () => undefined;
		clipboard.readClipboardText.mockReturnValue(new Promise((resolve) => (read = resolve)));
		const container = mountPoint();
		attach(acquire("run"), container);
		await settle();
		paste(container);
		disposeRun("run");
		read("rm -rf");
		await settle();
		expect(typed()).toEqual([]);
	});
});
