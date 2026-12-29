// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { bindRefSource } from "@/features/agents/lib/app-control/actions";
import { createAppControl } from "@/features/agents/lib/app-control/controller";
import { hideCursor } from "@/features/agents/lib/app-control/cursor";
import {
	answerApproval,
	declineAllApprovals,
	pendingApprovals,
	requestApproval,
} from "@/features/agents/lib/swarm/swarm-approval";

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	declineAllApprovals();
	vi.useRealTimers();
	hideCursor();
	bindRefSource(undefined);
	document.body.replaceChildren();
});

const request = { kind: "app", projectPath: "/a", projectName: "Alpha", message: "Start Codex" } as const;

function control(html: string) {
	document.body.innerHTML = html;
	const app = createAppControl({ root: () => document.body, goTo: vi.fn() });
	const { text } = app.look();
	const ref = (label: string) =>
		text
			.split("\n")
			.find((row) => row.includes(JSON.stringify(label)))!
			.match(/ref=(e\d+)$/)![1];
	return { app, text, ref };
}

it("never presses a button in Lazify's own approval popup", async () => {
	const { app, ref } = control(`<dialog open><button>Allow</button></dialog>`);
	const answer = requestApproval(request);
	const allow = vi.fn(() => answerApproval(pendingApprovals()[0].id, "approved"));
	document.querySelector("button")!.addEventListener("click", allow);

	const acted = app.act(ref("Allow"), { kind: "click" });
	await vi.advanceTimersByTimeAsync(5_000);
	expect((await acted).outcome).toBe("refused");
	expect(allow).not.toHaveBeenCalled();

	declineAllApprovals();
	expect(await answer).toBe("declined");
});

it("doesn't press a button when a popup opens while the cursor is on its way", async () => {
	const { app, ref } = control(`<dialog open><button>Allow</button></dialog>`);
	const click = vi.fn();
	document.querySelector("button")!.addEventListener("click", click);
	const acted = app.act(ref("Allow"), { kind: "click" });
	await vi.advanceTimersByTimeAsync(100);
	void requestApproval(request);
	await vi.advanceTimersByTimeAsync(5_000);
	expect((await acted).outcome).toBe("refused");
	expect(click).not.toHaveBeenCalled();
});

it.each([
	["a wrapping label", `<label>API key <input type="text" value="hunter2"></label>`, "API key"],
	["a label beside it", `<label for="f">Password</label><input id="f" type="text" value="hunter2">`, "Password"],
	["aria-labelledby", `<span id="l">Secret token</span><input aria-labelledby="l" value="hunter2">`, "Secret token"],
])("hides and refuses a secret field named only by %s", async (_case, html, name) => {
	const { app, text, ref } = control(html);
	expect(text).not.toContain("hunter2");
	const acted = app.act(ref(name), { kind: "type", text: "changed" });
	await vi.advanceTimersByTimeAsync(5_000);
	expect((await acted).outcome).toBe("refused");
	expect(document.querySelector("input")!.value).toBe("hunter2");
	expect(pendingApprovals()).toEqual([]);
});
