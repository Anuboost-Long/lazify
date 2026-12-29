import { currentOs, execFile as execFileAsync } from "@/platform/exec";

export interface ListeningPort {
	pid: number;
	port: number;
	command: string;
	address: string;
}

const onWindows = async () => (await currentOs()) === "windows";

/**
 * A PowerShell pipeline, asked for CSV.
 *
 * Everything this file needs from Windows — listening sockets, the process
 * table, each process's command line — used to come from `netstat` and `wmic`.
 * wmic is deprecated and gone from recent Windows 11, and netstat translates
 * its own state column on a localised install. The PowerShell cmdlets are the
 * supported replacements and are locale-independent, and CSV is the shape of
 * their output that parses without a table-width guess.
 */
async function powershellCsv(pipeline: string): Promise<string[][]> {
	const { stdout } = await execFileAsync(
		"powershell",
		["-NoProfile", "-NonInteractive", "-Command", `${pipeline} | ConvertTo-Csv -NoTypeInformation`],
		{ timeout: 8000, maxBuffer: 4 * 1024 * 1024 },
	);

	return stdout
		.split("\n")
		.slice(1) // the header row
		.map((line) => line.trim())
		.filter(Boolean)
		.map((line) => line.split('","').map((cell) => cell.replace(/^"|"$/g, "")));
}

/** The process table, the one way of asking for it that is still supported. */
const cimProcesses = (select: string) => powershellCsv(`Get-CimInstance Win32_Process | Select-Object ${select}`);

// ---------------------------------------------------------------------------
// Port scanning
// ---------------------------------------------------------------------------

const LOOPBACK = /^(?:localhost|\[?(?:::ffff:)?127(?:\.\d+){3}\]?|\[?::1\]?)$/i;

/** One row per process and port. Open at several addresses, it is as reachable as the most open of them. */
function onePerPort(rows: ListeningPort[]): ListeningPort[] {
	const results = new Map<string, ListeningPort>();

	for (const row of rows) {
		const key = `${row.pid}:${row.port}`;
		const kept = results.get(key);
		if (!kept || (LOOPBACK.test(kept.address) && !LOOPBACK.test(row.address))) results.set(key, row);
	}

	return [...results.values()];
}

/** `lsof -i TCP -sTCP:LISTEN -P -n`, the macOS answer and the first Linux one. */
function parseLsof(stdout: string): ListeningPort[] {
	const rows: ListeningPort[] = [];

	for (const line of stdout.split("\n").slice(1)) {
		const parts = line.trim().split(/\s+/);
		if (parts.length < 9) continue;

		const command = parts[0];
		const pid = Number.parseInt(parts[1], 10);
		const name = parts[8]; // e.g. "*:3000", "127.0.0.1:8080", "[::]:5173"

		const portMatch = /:(\d+)$/.exec(name);
		if (!portMatch || Number.isNaN(pid)) continue;

		const port = Number.parseInt(portMatch[1], 10);
		const address = name.slice(0, name.lastIndexOf(":")) || "*";

		rows.push({ pid, port, command, address });
	}

	return onePerPort(rows);
}

/**
 * Windows, in preference order: Get-NetTCPConnection, then netstat.
 *
 * The cmdlet is the better answer — it names the state rather than printing a
 * word that a German or French install would translate — but it is a module
 * that a locked-down machine can be missing, and netstat is always there. The
 * fallback identifies a listener by its empty foreign address instead of by the
 * state column, so it does not care what language that column is in.
 */
async function scanWindowsPorts(): Promise<ListeningPort[]> {
	const names = await readProcessNames();

	const collect = (rows: Array<Omit<ListeningPort, "command">>) =>
		onePerPort(rows.map((row) => ({ ...row, command: names.get(row.pid) ?? "unknown" })));

	try {
		const rows = await powershellCsv(
			"Get-NetTCPConnection -State Listen | Select-Object LocalAddress,LocalPort,OwningProcess",
		);

		return collect(
			rows
				.map(([address, port, pid]) => ({
					address: address || "*",
					port: Number.parseInt(port, 10),
					pid: Number.parseInt(pid, 10),
				}))
				.filter((row) => !Number.isNaN(row.port) && !Number.isNaN(row.pid)),
		);
	} catch {
		// TCP    0.0.0.0:3000    0.0.0.0:0    LISTENING    1234
		const { stdout } = await execFileAsync("netstat", ["-ano", "-p", "TCP"], {
			timeout: 6000,
			maxBuffer: 4 * 1024 * 1024,
		});

		const rows: Array<{ address: string; port: number; pid: number }> = [];

		for (const line of stdout.split("\n")) {
			const parts = line.trim().split(/\s+/);
			if (parts.length < 5 || parts[0].toUpperCase() !== "TCP") continue;

			// A listening socket is the one with no peer on the other end.
			if (!parts[2].endsWith(":0")) continue;

			const portMatch = /:(\d+)$/.exec(parts[1]);
			const pid = Number.parseInt(parts[4], 10);
			if (!portMatch || Number.isNaN(pid)) continue;

			rows.push({
				address: parts[1].slice(0, parts[1].lastIndexOf(":")) || "*",
				port: Number.parseInt(portMatch[1], 10),
				pid,
			});
		}

		return collect(rows);
	}
}

/** pid -> executable name, for the netstat rows that only carry a pid. */
async function readProcessNames(): Promise<Map<number, string>> {
	const names = new Map<number, string>();

	try {
		const { stdout } = await execFileAsync("tasklist", ["/fo", "csv", "/nh"], {
			timeout: 6000,
			maxBuffer: 4 * 1024 * 1024,
		});

		for (const line of stdout.split("\n")) {
			const cells = line
				.trim()
				.split('","')
				.map((cell) => cell.replace(/^"|"$/g, ""));
			const pid = Number.parseInt(cells[1], 10);
			if (cells[0] && !Number.isNaN(pid)) names.set(pid, cells[0]);
		}
	} catch {
		// Names are a label; the rows are still usable without them.
	}

	return names;
}

/**
 * Everything listening on a TCP port, however this OS is willing to say it.
 *
 * Each backend answers the same question with a different tool, and every one
 * of them can be missing — so a failure here is an empty list rather than an
 * error. The pane above it reads "nothing is listening", which is wrong but
 * harmless; what it must never do is take the app down for a missing binary.
 */
export async function scanListeningPorts(): Promise<ListeningPort[]> {
	try {
		if (await onWindows()) {
			return (await scanWindowsPorts()).sort((a, b) => a.port - b.port);
		}

		try {
			// -i TCP  : TCP sockets only
			// -sTCP:LISTEN : only LISTEN state
			// -P      : show port numbers (not service names)
			// -n      : no hostname resolution
			const { stdout } = await execFileAsync("lsof", ["-i", "TCP", "-sTCP:LISTEN", "-P", "-n"], {
				timeout: 4000,
				maxBuffer: 2 * 1024 * 1024,
			});
			return parseLsof(stdout).sort((a, b) => a.port - b.port);
		} catch (error) {
			// lsof also exits 1 over a single thing it couldn't read, with the rest printed.
			return parseLsof((error as { stdout?: string }).stdout ?? "").sort((a, b) => a.port - b.port);
		}
	} catch {
		return [];
	}
}

// ---------------------------------------------------------------------------
// Process table
// ---------------------------------------------------------------------------

// Returns a Map<childPid, parentPid> for the entire process table.
export async function buildProcessTree(): Promise<Map<number, number>> {
	const tree = new Map<number, number>();

	try {
		if (await onWindows()) {
			for (const [pid, ppid] of await cimProcesses("ProcessId,ParentProcessId")) {
				const child = Number.parseInt(pid, 10);
				const parent = Number.parseInt(ppid, 10);
				if (!Number.isNaN(child) && !Number.isNaN(parent)) tree.set(child, parent);
			}

			return tree;
		}

		const { stdout } = await execFileAsync("ps", ["-eo", "pid,ppid"], {
			timeout: 3000,
			maxBuffer: 2 * 1024 * 1024,
		});

		for (const line of stdout.split("\n").slice(1)) {
			const parts = line.trim().split(/\s+/);
			if (parts.length >= 2) {
				const pid = Number.parseInt(parts[0], 10);
				const ppid = Number.parseInt(parts[1], 10);
				if (!Number.isNaN(pid) && !Number.isNaN(ppid)) tree.set(pid, ppid);
			}
		}

		return tree;
	} catch {
		return new Map();
	}
}

/**
 * pid -> full command line, so a row reading `node` can say which node.
 *
 * One call for the whole table rather than one per row: the list is rebuilt
 * on every poll, and a process spawn per listening port is not free.
 */
export async function readCommandLines(): Promise<Map<number, string>> {
	const lines = new Map<number, string>();

	try {
		if (await onWindows()) {
			for (const [pid, commandLine] of await cimProcesses("ProcessId,CommandLine")) {
				const parsed = Number.parseInt(pid, 10);
				if (!Number.isNaN(parsed) && commandLine) lines.set(parsed, commandLine);
			}

			return lines;
		}

		const { stdout } = await execFileAsync("ps", ["-eo", "pid=,command="], {
			timeout: 4000,
			maxBuffer: 4 * 1024 * 1024,
		});

		for (const row of stdout.split("\n")) {
			const match = /^(\d+)\s(.*)$/.exec(row.trim());
			if (match) lines.set(Number(match[1]), match[2].trim());
		}
	} catch {
		// Without argv the list still works, just with terser labels.
	}

	return lines;
}

/** pid -> the folder a process runs in. Windows has no supported way to ask. */
export async function readWorkingFolders(pids: number[]): Promise<Map<number, string>> {
	const folders = new Map<number, string>();
	if (pids.length === 0 || (await onWindows())) return folders;

	try {
		// lsof exits 1 when any one pid has ended, though it still answers for the rest.
		const { stdout } = await execFileAsync(
			"/bin/sh",
			["-c", 'lsof -a -d cwd -Fpn -p "$1" 2>/dev/null; exit 0', "sh", [...new Set(pids)].join(",")],
			{ timeout: 4000, maxBuffer: 2 * 1024 * 1024 },
		);

		let pid = 0;
		for (const line of stdout.split("\n")) {
			if (line.startsWith("p")) pid = Number(line.slice(1));
			else if (line.startsWith("n/")) folders.set(pid, line.slice(1));
		}
	} catch {
		// The folder is a label; the rows are still usable without it.
	}

	return folders;
}

// Returns the set of all descendant PIDs (inclusive of rootPid).
export function getDescendantPids(rootPid: number, tree: Map<number, number>): Set<number> {
	const result = new Set<number>([rootPid]);
	let changed = true;
	while (changed) {
		changed = false;
		for (const [child, parent] of tree) {
			if (result.has(parent) && !result.has(child)) {
				result.add(child);
				changed = true;
			}
		}
	}
	return result;
}
