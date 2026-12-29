import { errorMessage } from "@/platform/error-message";
import { execFile, launch, pathExistsOnDisk } from "@/platform/exec";

export interface OpenInEditorRequest {
	/** The project the file belongs to, opened as the editor's window. */
	projectPath: string;
	filePath: string;
	line: number | null;
	/** `code {folder} -g {file}:{line}`. Empty means whatever the OS opens it with. */
	command: string;
}

export interface EditorInvocation {
	program: string;
	args: string[];
}

export type OpenInEditorResult = { ok: true } | { ok: false; error: string };

const FOLDER_SETTLE_MS = 400;

/** Splits a command the way a shell would, without handing one a string to run. */
function argumentsOf(command: string): string[] {
	return Array.from(command.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)).map((match) => match[1] ?? match[2] ?? match[3]);
}

function filled(argument: string, request: OpenInEditorRequest) {
	const values = { folder: request.projectPath, file: request.filePath, line: String(request.line ?? 1) };

	return argument.replace(/\{(folder|file|line)\}/g, (_match, name: keyof typeof values) => values[name]);
}

/**
 * An editor opened on a lone file is a window with no project behind it: no
 * search, no go-to-definition, nothing the rest of the code would tell it. So
 * the folder is opened first and the file second, unless the command already
 * says where the folder goes.
 */
export function editorInvocations(request: OpenInEditorRequest): EditorInvocation[] {
	const template = request.command.trim();
	if (!template) return [];

	const [program, ...rest] = argumentsOf(template);
	const args = rest.map((argument) => filled(argument, request));

	if (rest.some((argument) => argument.includes("{folder}"))) {
		return [{ program, args }];
	}

	const withFile = args.some((argument) => argument.includes(request.filePath)) ? args : [...args, request.filePath];

	return [
		{ program, args: [request.projectPath] },
		{ program, args: withFile },
	];
}

const failure = (error: unknown): OpenInEditorResult => ({
	ok: false,
	error: errorMessage(error),
});

function run(invocation: EditorInvocation): Promise<OpenInEditorResult> {
	return launch(invocation.program, invocation.args).then(() => ({ ok: true }) as const, failure);
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function openInEditor(request: OpenInEditorRequest): Promise<OpenInEditorResult> {
	if (!request.filePath || !(await pathExistsOnDisk(request.filePath))) {
		return { ok: false, error: "That file is no longer on disk." };
	}

	const invocations = editorInvocations(request);

	if (invocations.length === 0) {
		return execFile("open", [request.filePath]).then(() => ({ ok: true }) as const, failure);
	}

	for (const [at, invocation] of invocations.entries()) {
		if (at > 0) await wait(FOLDER_SETTLE_MS);

		const result = await run(invocation);
		if (!result.ok) return result;
	}

	return { ok: true };
}
