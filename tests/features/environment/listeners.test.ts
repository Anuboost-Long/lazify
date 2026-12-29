import { expect, it } from "vitest";

import { groupListeners } from "@/features/environment/lib/listeners";

function sample(pid: number, ports: number[], command: string, commandLine: string, folder: string | null = null) {
	return ports.map((port) => ({
		pid,
		port,
		command,
		commandLine,
		folder,
		address: "*",
		isManaged: pid === 8,
		isProtected: pid === 9,
	}));
}

it("names and groups every listener from the Environment brief once per process", () => {
	const result = groupListeners([
		...sample(1, [3000], "node", "next-server (v16.5.3)", "~/Work/Get AI Working"),
		...sample(2, [3457], "node", "next-server (v16.5.1)", "~/Work/Admin_Portal"),
		...sample(
			3,
			[5000, 7000],
			"ControlCe",
			"/System/Library/CoreServices/ControlCenter.app/Contents/MacOS/ControlCenter",
		),
		...sample(
			4,
			[5432],
			"com.docke",
			"/Applications/Docker.app/Contents/MacOS/com.docker.backend",
			"~/Library/Containers/com.docker.docker/Data",
		),
		...sample(
			5,
			[44950, 44960],
			"figma_age",
			"~/Library/Application Support/Figma/FigmaAgent.app/Contents/MacOS/figma_agent",
		),
		...sample(6, [49399, 64033, 64034], "rapportd", "/usr/libexec/rapportd"),
		...sample(7, [54869], "claude", "~/.local/bin/claude --resume …", "~/Work/lazify-chain"),
		...sample(8, [57321], "claude", "~/.local/bin/claude --session-id …", "~/Work/make_ai_work"),
		...sample(9, [56864, 57312], "lazify", "…/target/debug/lazify", "…/.chain/native"),
		...sample(10, [57845], "lazify", "/Applications/Lazify.app/Contents/MacOS/lazify"),
		...sample(
			11,
			[65328],
			"agent-ser",
			"/Applications/Dia.app/Contents/Resources/…/agent-server",
			"~/Library/Application Support/Dia/…",
		),
	]);
	expect(result.projects).toMatchObject([
		{ name: "Get AI Working", runtime: "Next.js", ports: [3000] },
		{ name: "Admin_Portal", runtime: "Next.js", ports: [3457] },
	]);
	expect(result.agents).toMatchObject([
		{ name: "Claude", isManaged: false },
		{ name: "Claude", isManaged: true },
	]);
	expect(result.apps.map((row) => row.name)).toEqual(["Docker", "Figma Agent", "Dia"]);
	expect(result.lazify).toMatchObject([
		{ name: "Lazify", isProtected: true, ports: [56864, 57312] },
		{ name: "Lazify", isProtected: false },
	]);
	expect(result.system).toMatchObject([
		{ name: "Control Center", ports: [5000, 7000] },
		{ name: "rapportd", ports: [49399, 64033, 64034] },
	]);
});
it("uses a server name without a folder and keeps ambiguous and privileged listeners out of projects", () => {
	const result = groupListeners([
		...sample(1, [5173], "node.exe", '"C:\\Program Files\\node.exe" C:\\work\\node_modules\\vite\\bin\\vite.js'),
		...sample(2, [3000], "node", "node", "~/Work/demo"),
		...sample(3, [80], "vite", "vite"),
	]);
	expect(result.projects).toMatchObject([{ name: "Vite" }]);
	expect(result.apps).toMatchObject([{ name: "Node.js" }]);
	expect(result.system).toMatchObject([{ ports: [80] }]);
});

it.each([
	"python -m uvicorn main:app",
	"gunicorn app",
	"flask run",
	"python manage.py runserver",
	"bin/rails server",
	"bundle exec puma",
	"php artisan serve",
	"php -S localhost:8080",
	"dotnet run",
	"nodemon index",
	"tsx watch",
	"ts-node server",
	"nest start",
	"astro dev",
	"nuxt dev",
	"node node_modules/webpack/bin/webpack.js serve",
	"expo start",
	"metro start",
])("recognises %s in a project folder", (line) => {
	const result = groupListeners(sample(1, [3000], line.split(" ")[0], line, "/Work/demo"));
	expect(result.projects).toMatchObject([{ name: "demo" }]);
});
it.each([
	["php artisan migrate", "/Work/demo"],
	["dotnet runtime", "/Work/demo"],
	["uvicorn app", null],
	["node /bin/metro.js", "/Users/me/Library/Support"],
	["helper --name flask", "/Work/demo"],
])("keeps ambiguous %s in apps", (line, folder) => {
	expect(groupListeners(sample(1, [3000], "helper", line, folder)).apps).toHaveLength(1);
});
