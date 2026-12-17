import { appTempPath, createFolder, writeTextFile } from "@/platform/folders";
import { ensureLintBridge } from "@/platform/lint-bridge";
import { LINT_CLIENT_SOURCE } from "@/shared/lib/linting/bridge/client-source";
import { warmLintEngines } from "@/shared/lib/linting/warm";
import path from "@/shared/lib/path";

/**
 * What an agent is given so it can see the app's findings.
 *
 * The teaching is scoped to the session and nothing else: a script and a
 * settings file in the app's temp folder, handed over as flags and environment
 * at launch. Nothing is written into the user's project, so an agent started
 * from a plain terminal behaves exactly as it did before — this is a property
 * of having been opened by Lazify, not of the repository.
 *
 * Claude takes hooks, so its findings arrive on their own after every write.
 * The other CLIs have no equivalent, so they get the script and are told about
 * it; whether they use it is up to them.
 */

const HOOK_TOOLS = "Write|Edit|MultiEdit|NotebookEdit";

/** Past SonarLint's own first-result wait, so a cold start is not cut short. */
const HOOK_TIMEOUT_SECONDS = 130;

export interface AgentSessionLint {
	args: string[];
	env: Record<string, string>;
}

const NONE: AgentSessionLint = { args: [], env: {} };

/** Lets the terminal open before the language servers compete with it for the machine. */
const WARM_DELAY_MS = 3_000;

let sharedFiles: Promise<{ clientPath: string; settingsPath: string }> | undefined;

async function writeSharedFiles() {
	const folder = path.join(await appTempPath(), "lazify-agent-lint");
	const clientPath = path.join(folder, "lint.cjs");
	const settingsPath = path.join(folder, "claude-settings.json");

	await createFolder(folder);
	await Promise.all([
		writeTextFile(clientPath, LINT_CLIENT_SOURCE),
		writeTextFile(settingsPath, JSON.stringify(claudeSettings(clientPath), null, 2)),
	]);

	return { clientPath, settingsPath };
}

function sharedLintFiles() {
	sharedFiles ??= writeSharedFiles().catch((error: unknown) => {
		sharedFiles = undefined;
		throw error;
	});

	return sharedFiles;
}

function guideFor(automatic: boolean): string {
	const analysis =
		"This project is open in Lazify, which runs SonarQube for IDE and Tailwind CSS analysis on the files you edit.";

	const how = automatic
		? "After you write a source file, its findings come back to you automatically. Treat them as part of the change you just made and fix them before moving on."
		: 'After you write a source file, run `node "$LAZIFY_LINT" <file>` and fix what it reports before moving on.';

	return `${analysis} ${how} Findings are about the code, not its formatting — fix the rule and leave the rest of the file alone.`;
}

function claudeSettings(clientPath: string) {
	return {
		hooks: {
			PostToolUse: [
				{
					matcher: HOOK_TOOLS,
					hooks: [
						{
							type: "command",
							command: `node ${JSON.stringify(clientPath)}`,
							timeout: HOOK_TIMEOUT_SECONDS,
						},
					],
				},
			],
		},
	};
}

/**
 * Prepares one session's lint bridge. Answers a no-op when the bridge cannot
 * be bound — an agent that cannot see findings still has to open.
 *
 * The script and Claude's settings are the same for every session, so they are
 * written once per run and reused; what differs per session travels in `env`.
 */
export async function prepareSessionLint(agentId: string, projectPath: string): Promise<AgentSessionLint> {
	const bridge = await ensureLintBridge();

	if (!bridge) return NONE;

	let files: Awaited<ReturnType<typeof sharedLintFiles>>;

	try {
		files = await sharedLintFiles();
	} catch {
		return NONE;
	}

	const { clientPath, settingsPath } = files;

	const automatic = agentId === "claude";

	const env: Record<string, string> = {
		LAZIFY_LINT_URL: bridge.url,
		LAZIFY_LINT_TOKEN: bridge.token,
		LAZIFY_LINT_PROJECT: projectPath,
		LAZIFY_LINT: clientPath,
		// Readable by a custom agent's command, which is the only way an agent
		// with no hooks and no system-prompt flag can be told any of this.
		LAZIFY_LINT_GUIDE: guideFor(automatic),
	};

	// The first analysis of a project pays for the language server starting up.
	// Spending that soon, while the agent is still reading its prompt, keeps it
	// off the agent's first edit.
	setTimeout(() => void warmLintEngines(projectPath), WARM_DELAY_MS);

	if (!automatic) return { args: [], env };

	return {
		args: ["--settings", settingsPath, "--append-system-prompt", guideFor(true)],
		env,
	};
}
