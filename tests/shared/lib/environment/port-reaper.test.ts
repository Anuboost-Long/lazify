import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const LAZIFY = 500;
let tree: [pid: number, ppid: number][] = [];
let failing = new Set<string>();
let listening = "";
let notPermitted = new Set<number>();
const alive = new Set<number>();
const signals: string[] = [];

/** `kill`, `ps` and `lsof` are all answered here: nothing real is ever signalled. */
vi.mock("@/platform/exec", () => ({
	currentOs: async () => "macos",
	execFile: async (command: string, args: string[]) => {
		const ok = (stdout: string) => ({ stdout, stderr: "" });
		if (failing.has(command)) throw new Error(`${command} timed out`);
		if (command === "/bin/sh") return ok(args[1] === "echo $PPID" ? `${LAZIFY}\n` : "");
		if (command === "lsof") return ok(listening);
		if (command === "ps") {
			if (args.includes("pid,ppid")) return ok(["PID PPID", ...tree.map((row) => row.join(" "))].join("\n"));
			return ok("");
		}
		if (command === "kill") {
			const pid = Number(args.at(-1));
			if (notPermitted.has(pid)) {
				throw Object.assign(new Error("kill exited with code 1"), {
					stderr: `kill: ${pid}: Operation not permitted\n`,
				});
			}
			if (!alive.has(pid)) throw Object.assign(new Error("kill exited with code 1"), { stderr: "No such process" });
			if (args[0] === "-s") {
				signals.push(`${args[1]} ${pid}`);
				alive.delete(pid);
			}
			return ok("");
		}
		throw new Error(`unexpected ${command}`);
	},
}));

const load = async () => {
	vi.resetModules();
	return import("@/shared/lib/environment/port-reaper");
};

async function end(pid: number, managed: number[] = []) {
	const { killListeningProcess } = await load();
	const result = killListeningProcess(pid, managed);
	await vi.advanceTimersByTimeAsync(2_000);
	return result;
}

beforeEach(() => {
	vi.useFakeTimers();
	tree = [
		[300, 1],
		[LAZIFY, 300],
		[600, LAZIFY],
		[900, 1],
		[901, 900],
	];
	failing = new Set();
	notPermitted = new Set();
	listening = "";
	signals.length = 0;
	alive.clear();
	for (const [pid] of tree) alive.add(pid);
});
afterEach(() => vi.useRealTimers());

describe("ending the process on a port", () => {
	it("ends another program and its children", async () => {
		expect(await end(900)).toEqual({ success: true, message: "Stopped." });
		expect(signals).toEqual(["TERM 901", "TERM 900"]);
	});

	it("refuses Lazify's own processes, but not a script it runs for the user", async () => {
		expect((await end(600)).success).toBe(false);
		expect(signals).toEqual([]);
		expect((await end(600, [600])).success).toBe(true);
	});

	it("refuses while the process table can't be read, when it can't tell whose process it is", async () => {
		failing.add("ps");

		expect((await end(600)).success).toBe(false);
		expect(signals).toEqual([]);
	});

	it("refuses a process that Lazify itself runs under", async () => {
		expect((await end(300)).success).toBe(false);
		expect(signals).toEqual([]);
	});

	it("never says another user's process was stopped", async () => {
		notPermitted.add(900);
		notPermitted.add(901);

		expect((await end(900)).success).toBe(false);
	});
});

describe("listing", () => {
	const HEADER = "COMMAND PID USER FD TYPE DEVICE SIZE/OFF NODE NAME";
	const row = (pid: number, port: number) => `node ${pid} me 23u IPv4 0x1 0t0 TCP *:${port} (LISTEN)`;

	it("locks the process Lazify runs under", async () => {
		listening = [HEADER, row(300, 4000), row(900, 4001)].join("\n");
		const { listListeningProcesses } = await load();

		expect((await listListeningProcesses()).map((entry) => [entry.pid, entry.isProtected])).toEqual([
			[300, true],
			[900, false],
		]);
	});

	it("works again after Lazify's own process couldn't be identified once", async () => {
		listening = [HEADER, row(900, 4001)].join("\n");
		const { listListeningProcesses } = await load();
		failing.add("/bin/sh");
		await listListeningProcesses().catch(() => undefined);
		failing.clear();

		expect(await listListeningProcesses()).toHaveLength(1);
	});
});
