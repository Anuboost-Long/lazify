import clsx from "clsx";

import { AgentGlyph } from "@/features/agents/components/AgentGlyph";
import DevIcon from "@/shared/ui/icons/DevIcon";
import UiIcon from "@/shared/ui/icons/UiIcon";

const AGENTS: Record<string, string> = {
	claude: "claude",
	codex: "codex",
	gemini: "gemini",
	copilot: "copilot",
	"cursor-agent": "cursor",
};

const LOGOS: Record<string, string> = {
	node: "nodejs-plain",
	npm: "npm-original-wordmark",
	yarn: "yarn-plain",
	pnpm: "pnpm-plain",
	bun: "bun-plain",
	python3: "python-plain",
	pip3: "pypi-plain",
	dotnet: "dotnetcore-plain",
	go: "go-original-wordmark",
	cargo: "rust-original",
	ruby: "ruby-plain",
	git: "git-plain",
	docker: "docker-plain",
};

/** Their own colour vanishes on a light or a dark card. */
const PLAIN_LOGOS = new Set(["bun", "cargo"]);

/** A tool's own logo, in its colours once it is installed. */
export function ToolMark({ name, installed }: Readonly<{ name: string; installed: boolean }>) {
	const mark = () => {
		if (AGENTS[name]) return <AgentGlyph agentId={AGENTS[name]} className="h-5 w-5" />;
		if (LOGOS[name]) {
			return (
				<DevIcon name={LOGOS[name]} className={clsx("text-xl", installed && !PLAIN_LOGOS.has(name) && "colored")} />
			);
		}
		return <UiIcon name="package" className="h-5 w-5" />;
	};

	return (
		<span
			aria-hidden
			className={clsx(
				"flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-text/6 text-text",
				!installed && "opacity-45 grayscale",
			)}
		>
			{mark()}
		</span>
	);
}
