import type { ListeningProcess } from "@/shared/lib/environment/port-reaper";

export const groups = ["projects", "agents", "apps", "lazify", "system"] as const;
type Group = (typeof groups)[number];
export type Listener = ListeningProcess & {
	sockets: ListeningProcess[];
	ports: number[];
	name: string;
	runtime?: string;
	agentFolder?: string;
};

const names: Record<string, string> = {
	controlcenter: "Control Center",
	claude: "Claude",
	codex: "Codex",
	gemini: "Gemini",
	postgres: "PostgreSQL",
	"redis-server": "Redis",
	mysqld: "MySQL",
	mongod: "MongoDB",
	"next-server": "Next.js",
	next: "Next.js",
	vite: "Vite",
	node: "Node.js",
	python: "Python",
	bun: "Bun",
	deno: "Deno",
	lazify: "Lazify",
};

const servers = new Map(
	Object.entries({
		uvicorn: "Uvicorn",
		gunicorn: "Gunicorn",
		flask: "Flask",
		"manage.py": "Django",
		rails: "Rails",
		puma: "Puma",
		nodemon: "nodemon",
		tsx: "tsx",
		"ts-node": "ts-node",
		nest: "NestJS",
		astro: "Astro",
		nuxt: "Nuxt",
		webpack: "webpack",
		expo: "Expo",
		metro: "Metro",
	}),
);

function projectServer(key: string, args: string) {
	if (key === "php" && /^artisan\s+serve(?:\s|$)/.test(args)) return "Laravel";
	if (key === "php" && /^-S\s/.test(args)) return "PHP";
	if (key === "dotnet" && /^run(?:\s|$)/.test(args)) return ".NET";
	if (servers.has(key)) return servers.get(key);
	if (!["node", "bun", "deno", "python", "ruby", "bundle"].includes(key)) return;
	const script = args
		.replace(/^(?:-m|exec|run)\s+/, "")
		.split(/\s/)[0]
		.split("/")
		.pop()!;
	return servers.get(script.replace(/["']$/, "").replace(/\.[cm]?js$/, ""));
}

/** The program at the start of a command line. `ps` doesn't quote paths, so a space can cut one short. */
function programOf(line: string, command: string) {
	const program = line.match(/^"[^"]+"|^.+?\.exe\b|^\S+/i)?.[0] ?? "";
	const short = command.toLowerCase();
	if (!line.startsWith("/") || program.split("/").pop()!.toLowerCase().startsWith(short)) return program;
	const start = line.toLowerCase().indexOf("/" + short);
	return start < 0 ? program : line.slice(0, start) + line.slice(start).split(/\s/)[0];
}

function identify(
	row: ListeningProcess,
	lowestPort: number,
): { group: Group; name: string; runtime?: string; agentFolder?: string } {
	const line = (row.commandLine || row.command).trim().replaceAll("\\", "/");
	const bundle = line.match(/(?:^|\/)([^/]+)\.app\/Contents\//i)?.[1];
	const program = programOf(line, row.command);
	const file = (program.replaceAll('"', "") || row.command)
		.split("/")
		.pop()!
		.replace(/\.exe$/i, "");
	const key = file.toLowerCase().replace(/^python[23](?:\.\d+)?$/, "python");
	const name =
		bundle && bundle !== "ControlCenter"
			? bundle.replace(/([a-z])([A-Z])/g, "$1 $2")
			: Object.hasOwn(names, key)
				? names[key]
				: file;
	if (row.isProtected || key === "lazify" || bundle === "Lazify") return { group: "lazify", name };
	if (lowestPort < 1024 || /^"?(?:\/System\/|\/usr\/libexec\/)/.test(line)) return { group: "system", name };
	const folder = row.folder?.split(/[\\/]/).filter(Boolean).pop();
	const agent = key === "node" ? line.match(/\/(claude|codex|gemini)(?:\.js)?"?(?:\s|$)/i)?.[1]?.toLowerCase() : key;
	if (agent && ["claude", "codex", "gemini"].includes(agent))
		return { group: "agents", name: names[agent], agentFolder: folder };
	// macOS runs the framework Python from inside a Python.app.
	if (bundle && bundle !== "Python") return { group: "apps", name };
	const script = ["node", "bun", "deno"].includes(key)
		? line.match(/(?:\s|\/)(vite|next)(?:\.js)?"?(?=\s|$)/i)?.[1]
		: undefined;
	const runtime = script ? names[script.toLowerCase()] : name;
	const server =
		["next-server", "next", "vite"].includes(key) || script || (key === "python" && / -m http\.server\b/.test(line));
	const normalFolder =
		folder &&
		!/(?:^|\/)(?:Library|Applications|Program Files|usr|opt|var|\.config|\.local)(?:\/|$)/.test(
			row.folder!.replaceAll("\\", "/"),
		);
	const detected = normalFolder && projectServer(key, line.slice(program.length).trimStart());
	if (detected) return { group: "projects", name: folder!, runtime: detected };
	const localScript =
		normalFolder &&
		["node", "python", "bun", "deno"].includes(key) &&
		/\s[^ ]+\.(?:[cm]?[jt]s|py)["']?(?:\s|$)/i.test(line);
	if (server || localScript || row.isManaged)
		return folder ? { group: "projects", name: folder, runtime } : { group: "projects", name: runtime };
	return { group: "apps", name };
}

export function groupListeners(rows: ListeningProcess[]) {
	const byPid = new Map<number, ListeningProcess[]>();
	for (const row of rows) {
		const sockets = byPid.get(row.pid) ?? [];
		sockets.push(row);
		byPid.set(row.pid, sockets);
	}
	const result: Record<Group, Listener[]> = { projects: [], agents: [], apps: [], lazify: [], system: [] };
	for (const sockets of byPid.values()) {
		const row = sockets.find((s) => s.isProtected) ?? sockets[0];
		const ports = [...new Set(sockets.map((s) => s.port))].sort((a, b) => a - b);
		const { group, ...title } = identify(row, ports[0]);
		result[group].push({ ...row, ...title, ports, sockets });
	}
	for (const group of groups) result[group].sort((a, b) => a.ports[0] - b.ports[0]);
	return result;
}

/** Where a project's folder is, to tell two of the same name apart. */
export function parentFolder(folder: string) {
	return folder
		.replaceAll("\\", "/")
		.replace(/\/+[^/]+\/*$/, "")
		.replace(/^\/(?:Users|home)\/[^/]+(?=\/|$)/, "~");
}

export function isLocal(address: string) {
	return /^(?:localhost|\[?(?:::ffff:)?127(?:\.\d+){3}\]?|\[?::1\]?|0:0:0:0:0:0:0:1)$/i.test(address);
}
