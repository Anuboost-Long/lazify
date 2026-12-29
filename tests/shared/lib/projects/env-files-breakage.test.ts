import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { nodeFolders } from "../../../platform/node-folders";

vi.mock("@chain/sdk", () => ({ desktop: { folders: nodeFolders } }));

const { addEnvVariable, listProjectEnvFiles, readProjectEnvFile, updateEnvVariable } =
	await import("@/shared/lib/projects/env");

let project = "";
const file = () => path.join(project, ".env");
const onDisk = () => fs.readFile(file(), "utf8");
const lineOf = async (key: string) =>
	(await readProjectEnvFile(project, ".env")).variables.find((variable) => variable.key === key)!.line;

beforeEach(async () => {
	project = await fs.mkdtemp(path.join(os.tmpdir(), "lazify env $1 "));
});
afterEach(() => fs.rm(project, { recursive: true, force: true }));

describe("escapes inside double quotes", () => {
	it.each([
		String.raw`PRIVATE_KEY="-----BEGIN KEY-----\nabc\n-----END KEY-----\n"`,
		String.raw`FOLDER="C:\\new\\temp"`,
		String.raw`QUOTED="say \"hi\""`,
	])("survives being switched off and on: %s", async (line) => {
		await fs.writeFile(file(), line);
		const key = line.slice(0, line.indexOf("="));

		await updateEnvVariable(project, ".env", 0, key, { enabled: false });
		await updateEnvVariable(project, ".env", 0, key, { enabled: true });

		expect(await onDisk()).toBe(line);
	});

	it("keeps line breaks written as \\n when the rest of the value is edited", async () => {
		await fs.writeFile(file(), String.raw`KEY="one\ntwo"`);
		const [{ value }] = (await readProjectEnvFile(project, ".env")).variables;

		await updateEnvVariable(project, ".env", 0, "KEY", { value: value.replace("two", "three") });

		expect(await onDisk()).toBe(String.raw`KEY="one\nthree"`);
	});

	it.each([String.raw`ends with \ `.trim(), String.raw`a \" b`, `"opens`, "'tis", String.raw`"`])(
		"still lists the variable after its value becomes %s",
		async (value) => {
			for (const start of ['KEY="old"', "KEY=old", "KEY='old'"]) {
				await fs.writeFile(file(), start);
				const { variables } = await updateEnvVariable(project, ".env", 0, "KEY", { value });
				expect(variables.map((variable) => variable.key)).toEqual(["KEY"]);
			}
		},
	);
});

describe("Windows line endings", () => {
	const TEXT = 'A=1\r\nB="two words" # note\r\n';

	it("lists the variables", async () => {
		await fs.writeFile(file(), TEXT);

		expect((await readProjectEnvFile(project, ".env")).variables).toMatchObject([
			{ key: "A", value: "1" },
			{ key: "B", value: "two words", comment: "note" },
		]);
	});

	it("keeps every line's ending through an edit and an addition", async () => {
		await fs.writeFile(file(), TEXT);
		await updateEnvVariable(project, ".env", 0, "A", { value: "2" });
		await addEnvVariable(project, ".env", "C", "3");

		expect(await onDisk()).toBe('A=2\r\nB="two words" # note\r\nC=3\r\n');
	});
});

describe("a value spread over several lines", () => {
	const PEM = 'CERT="-----BEGIN-----\nMIIBabc=\nPORT=1\n-----END-----"\n';

	it("isn't read as variables of its own", async () => {
		await fs.writeFile(file(), `HOST=a\n${PEM}LAST=b\n`);

		const { variables } = await readProjectEnvFile(project, ".env");

		expect(variables.map((variable) => variable.key)).toEqual(["HOST", "LAST"]);
	});

	it("is never split by a new variable", async () => {
		await fs.writeFile(file(), `HOST=a\n${PEM}`);
		await addEnvVariable(project, ".env", "NEW", "1");

		expect(await onDisk()).toContain(PEM);
	});

	it("doesn't hide what follows a quote that was never closed", async () => {
		await fs.writeFile(file(), 'TYPO="abc\nNEXT="fine"\nLAST=1\n');

		const { variables } = await readProjectEnvFile(project, ".env");

		expect(variables.map((variable) => variable.key)).toEqual(["NEXT", "LAST"]);
	});
});

describe("several files and edits at once", () => {
	it("still lists the other files when one can't be read", async () => {
		await fs.writeFile(file(), "A=1");
		await fs.writeFile(path.join(project, ".env.legacy"), Uint8Array.from([0x41, 0x3d, 0xe9]));

		expect(await listProjectEnvFiles(project)).toMatchObject([
			{ name: ".env", variableCount: 1 },
			{ name: ".env.legacy", variableCount: 0 },
		]);
	});

	it("keeps both of two edits made together", async () => {
		await fs.writeFile(file(), "A=1\nB=1\n");

		await Promise.all([
			updateEnvVariable(project, ".env", 0, "A", { value: "2" }),
			updateEnvVariable(project, ".env", 1, "B", { value: "2" }),
			addEnvVariable(project, ".env", "C", "2"),
		]);

		expect(await onDisk()).toBe("A=2\nB=2\nC=2\n");
		expect(await lineOf("C")).toBe(2);
	});
});

describe("lines this editor can't rewrite whole", () => {
	it("keeps a value in backticks in its backticks", async () => {
		await fs.writeFile(file(), 'KEY=`say "hi" # here`');
		const { variables } = await updateEnvVariable(project, ".env", 0, "KEY", { enabled: false });

		expect(variables[0].value).toBe('say "hi" # here');
		expect(await onDisk()).toBe('# KEY=`say "hi" # here`');
	});

	it("leaves a line with text after the closing quote alone, and still reads the next ones", async () => {
		await fs.writeFile(file(), 'ODD="a" b\nNEXT="c"\nLAST=d');
		const { variables } = await readProjectEnvFile(project, ".env");

		expect(variables.map((variable) => variable.key)).toEqual(["NEXT", "LAST"]);
	});

	it("skips over a value in backticks that spans lines", async () => {
		await fs.writeFile(file(), "KEY=`one\nINNER=two\nthree`\nAFTER=1");
		const { variables } = await readProjectEnvFile(project, ".env");

		expect(variables.map((variable) => variable.key)).toEqual(["AFTER"]);
	});

	it("says so when the project folder can't be read", async () => {
		vi.spyOn(nodeFolders, "list").mockRejectedValueOnce({ code: "ACCESS_DENIED", message: "Not granted" });

		await expect(listProjectEnvFiles(project)).rejects.toThrow();
	});
});
