// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { bindRefSource } from "@/features/agents/lib/app-control/actions";
import { createAppControl } from "@/features/agents/lib/app-control/controller";
import { cursorView, hideCursor, takeOverFromAgent } from "@/features/agents/lib/app-control/cursor";
import { requestApproval } from "@/features/agents/lib/swarm/swarm-approval";

vi.mock("@/features/agents/lib/swarm/swarm-approval", () => ({ requestApproval: vi.fn(), pendingApprovals: () => [] }));

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
	vi.mocked(requestApproval).mockReset();
	hideCursor();
	bindRefSource(undefined);
	document.body.replaceChildren();
});

function page() {
	document.body.innerHTML = `
		<button>Open settings</button>
		<input type="text" aria-label="Name" value="Old">
		<input type="password" aria-label="Password">
		<input type="range" aria-label="Speech speed" min="0.5" max="2" step="0.1" value="1.2">
		<select aria-label="Theme"><option>Dark</option></select>
		<div style="overflow:auto;height:40px"><div style="height:200px">Details</div></div>
	`;
	const goTo = vi.fn();
	const control = createAppControl({ root: () => document.body, goTo });
	const { text } = control.look();
	const ref = (label: string) => {
		const line = text.split("\n").find((row) => row.includes(JSON.stringify(label)));
		const id = line?.match(/ref=(e\d+)$/)?.[1];
		if (!id) throw new Error(`Missing ref for ${label} in ${text}`);
		return id;
	};
	const button = document.querySelector("button")!;
	const click = vi.fn();
	button.addEventListener("click", click);
	const [input, password] = Array.from(document.querySelectorAll("input"));
	return { control, goTo, ref, button, click, input, password };
}

async function finish<T>(pending: Promise<T>) {
	await vi.runAllTimersAsync();
	return pending;
}

it("lists distinct refs for each named control", () => {
	const { ref } = page();
	expect(new Set(["Open settings", "Name", "Password", "Theme"].map(ref)).size).toBe(4);
});

it("clicks a read-only button without approval", async () => {
	const { control, ref, click } = page();
	const result = await finish(control.act(ref("Open settings"), { kind: "click" }));
	expect(result.outcome).toBe("ok");
	expect(click).toHaveBeenCalledOnce();
	expect(requestApproval).not.toHaveBeenCalled();
});

it.each(["approved", "declined", "timed out"] as const)("gates typing when approval is %s", async (decision) => {
	const { control, ref, input } = page();
	let decide!: (answer: typeof decision) => void;
	const approval = new Promise<typeof decision>((resolve) => {
		decide = resolve;
	});
	vi.mocked(requestApproval).mockReturnValueOnce(approval);
	const pending = control.act(ref("Name"), { kind: "type", text: "New" });
	await vi.runAllTimersAsync();
	expect(requestApproval).toHaveBeenCalledOnce();
	expect(input.value).toBe("Old");
	decide(decision);
	const result = await finish(pending);
	expect(result.outcome).toBe(decision === "approved" ? "ok" : decision);
	expect(input.value).toBe(decision === "approved" ? "New" : "Old");
});

it("refuses password entry without asking", async () => {
	const { control, ref, password } = page();
	const result = await finish(control.act(ref("Password"), { kind: "type", text: "secret" }));
	expect(result.outcome).toBe("refused");
	expect(password.value).toBe("");
	expect(requestApproval).not.toHaveBeenCalled();
});

it("returns a fresh screen when the referenced button was removed", async () => {
	const { control, ref, button, click } = page();
	button.remove();
	const result = await finish(control.act(ref("Open settings"), { kind: "click" }));
	expect(result.outcome).toBe("stale_ref");
	expect(result.text).not.toContain("Open settings");
	expect(result.text).toContain("Name");
	expect(click).not.toHaveBeenCalled();
});

it("cancels the click when the user takes over during the glide", async () => {
	const { control, ref, button, click } = page();
	const pending = control.act(ref("Open settings"), { kind: "click" });
	await vi.advanceTimersByTimeAsync(1);
	expect(cursorView().target).toBe(button);
	takeOverFromAgent();
	expect((await finish(pending)).outcome).toBe("interrupted");
	expect(click).not.toHaveBeenCalled();
});

it.each([
	["Open settings", { kind: "click" }],
	["Name", { kind: "type", text: "New" }],
	["Theme", { kind: "select", value: "Dark" }],
	["Open settings", { kind: "scroll", direction: "down" }],
] as const)("moves the cursor to %s before a %o action runs", async (label, action) => {
	const { control, ref, click, input } = page();
	vi.mocked(requestApproval).mockResolvedValue("approved");
	const pending = control.act(ref(label), action);
	await vi.advanceTimersByTimeAsync(1);
	expect(cursorView().target?.getAttribute("aria-label") ?? cursorView().target?.textContent).toBe(label);
	expect(click).not.toHaveBeenCalled();
	expect(input.value).toBe("Old");
	expect(requestApproval).not.toHaveBeenCalled();
	await finish(pending);
	expect(cursorView().target).toBeNull();
});

it("holds a concurrent click until the first action finishes", async () => {
	const { control, ref, click } = page();
	const id = ref("Open settings");
	const first = control.act(id, { kind: "click" });
	const second = control.act(id, { kind: "click" });
	await vi.advanceTimersToNextTimerAsync();
	expect(click).toHaveBeenCalledTimes(1);
	await vi.advanceTimersToNextTimerAsync();
	expect((await first).outcome).toBe("ok");
	expect(click).toHaveBeenCalledTimes(1);
	expect((await finish(second)).outcome).toBe("ok");
	expect(click).toHaveBeenCalledTimes(2);
});

it("lists valid keys for an unknown route and navigates by known key", async () => {
	const { control, goTo } = page();
	expect(await control.navigate({ route: "missing" })).toMatchObject({
		ok: false,
		valid: expect.arrayContaining(["settings", "agents"]),
	});
	expect(goTo).not.toHaveBeenCalled();
	expect(await finish(control.navigate({ route: "settings" }))).toMatchObject({ ok: true, screen: "settings" });
	expect(goTo).toHaveBeenCalledWith("/settings");
});

const speech = () => document.querySelector<HTMLInputElement>('input[type="range"]')!;

it.each(["approved", "declined", "timed out"] as const)(
	"gates a slider change when approval is %s",
	async (decision) => {
		const { control, ref } = page();
		vi.mocked(requestApproval).mockResolvedValueOnce(decision);
		const onInput = vi.fn();
		speech().addEventListener("input", onInput);
		const result = await finish(control.act(ref("Speech speed"), { kind: "slider", value: 1 }));
		expect(requestApproval).toHaveBeenCalledWith(expect.objectContaining({ message: "Set Speech speed to 1" }));
		if (decision === "approved") {
			expect(result.outcome).toBe("ok");
			expect(result.reason).toBeUndefined();
			expect(speech().value).toBe("1");
			expect(onInput).toHaveBeenCalledOnce();
		} else {
			expect(result.outcome).toBe(decision);
			expect(result.reason).toMatch(/declined|didn't answer/);
			expect(speech().value).toBe("1.2");
			expect(onInput).not.toHaveBeenCalled();
		}
	},
);

it.each([
	[3, /outside this slider's range of 0\.5 to 2/],
	[0.25, /outside this slider's range/],
	[1.05, /step of 0\.1/],
])("refuses slider value %s with a reason and without asking", async (value, reason) => {
	const { control, ref } = page();
	const result = await finish(control.act(ref("Speech speed"), { kind: "slider", value }));
	expect(result.outcome).toBe("refused");
	expect(result.reason).toMatch(reason);
	expect(requestApproval).not.toHaveBeenCalled();
	expect(speech().value).toBe("1.2");
});

it("refuses a slider value on a control that is not a slider", async () => {
	const { control, ref } = page();
	const result = await finish(control.act(ref("Name"), { kind: "slider", value: 1 }));
	expect(result).toMatchObject({ outcome: "refused", reason: "This control isn't a slider." });
});
