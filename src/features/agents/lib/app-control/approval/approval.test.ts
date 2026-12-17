import { describe, expect, it, vi } from "vitest";

import { guardAction } from "./adapter";
import { classify, type ControlAction, type ControlInfo } from "./risk";

const button: ControlInfo = { role: "button", label: "Save" };
const field: ControlInfo = { role: "textbox", label: "Project name", inputType: "text" };
const click: ControlAction = { kind: "click" };

describe("classify", () => {
	it("refuses typing into password-like fields", () => {
		const type: ControlAction = { kind: "type", text: "x" };
		expect(classify({ ...field, inputType: "password" }, type)).toBe("refuse");
		expect(classify({ ...field, name: "apiKey" }, type)).toBe("refuse");
		expect(classify({ ...field, autocomplete: "current-password" }, type)).toBe("refuse");
		expect(classify({ ...field, label: "Access token" }, type)).toBe("refuse");
	});

	it("requires approval for writes, confirm dialogs and terminal sends", () => {
		expect(classify(field, { kind: "type", text: "hi" })).toBe("approve");
		expect(classify({ ...button, markedWrite: true }, click)).toBe("approve");
		expect(classify({ ...button, inConfirmDialog: true }, click)).toBe("approve");
		expect(classify({ ...button, inTerminal: true }, click)).toBe("approve");
		expect(classify({ ...field, inTerminal: true }, { kind: "type", text: "ls" })).toBe("approve");
	});

	it("needs no approval for navigation, tabs, scrolling and expand/collapse", () => {
		for (const action of [
			{ kind: "navigate" },
			{ kind: "tab" },
			{ kind: "scroll", direction: "down" },
			{ kind: "toggle-expanded" },
		] satisfies ControlAction[]) {
			expect(classify(button, action)).toBe("none");
		}
		expect(classify(button, click)).toBe("none");
	});
});

describe("guardAction", () => {
	it("never asks for read-only actions", async () => {
		const ask = vi.fn();
		expect(await guardAction(button, { kind: "scroll", direction: "up" }, ask)).toBe("approved");
		expect(ask).not.toHaveBeenCalled();
	});

	it("refuses secret fields without asking", async () => {
		const ask = vi.fn();
		const secret = { ...field, inputType: "password" };
		expect(await guardAction(secret, { kind: "type", text: "hunter2" }, ask)).toBe("refused");
		expect(ask).not.toHaveBeenCalled();
	});

	it("asks with a message request that cannot hit the allowed-projects list", async () => {
		const ask = vi.fn().mockResolvedValue("approved");
		const result = await guardAction({ ...button, label: "Delete project", markedWrite: true }, click, ask);
		expect(result).toBe("approved");
		expect(ask).toHaveBeenCalledWith({
			kind: "message",
			projectPath: "lazify:app-control",
			projectName: "Lazify",
			workerName: "Lazify app",
			message: 'Click "Delete project"',
		});
	});

	it.each(["declined", "timed out"] as const)("passes %s through so nothing happens", async (answer) => {
		const ask = vi.fn().mockResolvedValue(answer);
		expect(await guardAction({ ...button, inConfirmDialog: true }, click, ask)).toBe(answer);
	});

	it("clips long typed text in the prompt", async () => {
		const ask = vi.fn().mockResolvedValue("approved");
		await guardAction(field, { kind: "type", text: "a".repeat(200) }, ask);
		expect(ask.mock.calls[0][0].message.length).toBeLessThan(140);
	});
});
