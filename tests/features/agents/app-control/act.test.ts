// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { act, bindRefSource } from "@/features/agents/lib/app-control/actions";
import { isCurrent, snapshot } from "@/features/agents/lib/app-control/snapshot";

let refs = new Map<string, Element>();

const open = (html: string) => {
	document.body.innerHTML = html;
	const shot = snapshot(document.body);
	refs = shot.refs;
	return shot;
};

beforeEach(() => bindRefSource({ isCurrent, resolve: (ref) => refs.get(ref) }));
afterEach(() => {
	bindRefSource(undefined);
	document.body.innerHTML = "";
});

describe("act", () => {
	it("clicks a read control", () => {
		const { version } = open('<button id="b">Open settings</button>');
		const onClick = vi.fn();
		document.getElementById("b")!.addEventListener("click", onClick);
		expect(act(version, "e1", { kind: "click" })).toBe("ok");
		expect(onClick).toHaveBeenCalledOnce();
	});

	it("returns stale_ref after a newer snapshot and never clicks", () => {
		const { version } = open('<button id="b">Open</button>');
		const onClick = vi.fn();
		document.getElementById("b")!.addEventListener("click", onClick);
		snapshot(document.body);
		expect(act(version, "e1", { kind: "click" })).toBe("stale_ref");
		expect(onClick).not.toHaveBeenCalled();
	});

	it("returns stale_ref for an unknown ref", () => {
		const { version } = open("<button>Open</button>");
		expect(act(version, "e99", { kind: "click" })).toBe("stale_ref");
	});

	it("returns disabled for a disabled control", () => {
		const { version } = open('<button id="b" disabled>Open</button><button aria-disabled="true">Other</button>');
		const onClick = vi.fn();
		document.getElementById("b")!.addEventListener("click", onClick);
		expect(act(version, "e1", { kind: "click" })).toBe("disabled");
		expect(act(version, "e2", { kind: "click" })).toBe("disabled");
		expect(onClick).not.toHaveBeenCalled();
	});

	it("returns hidden when the control was hidden after the snapshot", () => {
		const { version } = open('<button id="b">Open</button>');
		const button = document.getElementById("b")!;
		const onClick = vi.fn();
		button.addEventListener("click", onClick);
		button.hidden = true;
		expect(act(version, "e1", { kind: "click" })).toBe("hidden");
		expect(onClick).not.toHaveBeenCalled();
	});

	it("returns hidden when a modal opens over the control", () => {
		const { version } = open('<button id="b">Open</button>');
		document.body.insertAdjacentHTML("beforeend", '<div aria-modal="true"><button>Ok</button></div>');
		expect(act(version, "e1", { kind: "click" })).toBe("hidden");
	});

	it("types into a text field with an approval for that exact action", () => {
		const { version } = open('<input id="f" aria-label="Project name" />');
		const field = document.getElementById("f") as HTMLInputElement;
		const onInput = vi.fn();
		field.addEventListener("input", onInput);
		const action = { kind: "type", text: "lazify" } as const;
		expect(act(version, "e1", action)).toBe("needs_approval");
		expect(field.value).toBe("");
		expect(act(version, "e1", action, { ref: "e1", action })).toBe("ok");
		expect(field.value).toBe("lazify");
		expect(onInput).toHaveBeenCalled();
	});

	it("refuses typing into a password field even when approved", () => {
		const { version } = open('<input id="p" type="password" aria-label="Password" />');
		const action = { kind: "type", text: "hunter2" } as const;
		expect(act(version, "e1", action, { ref: "e1", action })).toBe("refused");
		expect((document.getElementById("p") as HTMLInputElement).value).toBe("");
	});

	it("refuses typing into a secret-named field", () => {
		const { version } = open('<input id="t" name="api_token" aria-label="Field" />');
		const action = { kind: "type", text: "abc" } as const;
		expect(act(version, "e1", action, { ref: "e1", action })).toBe("refused");
	});

	describe("write risk", () => {
		const html = '<button id="b" data-agent-risk="write">Apply</button>';

		it("needs approval without one", () => {
			const { version } = open(html);
			const onClick = vi.fn();
			document.getElementById("b")!.addEventListener("click", onClick);
			expect(act(version, "e1", { kind: "click" })).toBe("needs_approval");
			expect(onClick).not.toHaveBeenCalled();
		});

		it("needs approval when the approval is for another ref or action", () => {
			const { version } = open(`${html}<button>Other</button>`);
			expect(act(version, "e1", { kind: "click" }, { ref: "e2", action: { kind: "click" } })).toBe("needs_approval");
			expect(act(version, "e1", { kind: "click" }, { ref: "e1", action: { kind: "scroll", direction: "up" } })).toBe(
				"needs_approval",
			);
		});

		it("clicks with a matching approval", () => {
			const { version } = open(html);
			const onClick = vi.fn();
			document.getElementById("b")!.addEventListener("click", onClick);
			expect(act(version, "e1", { kind: "click" }, { ref: "e1", action: { kind: "click" } })).toBe("ok");
			expect(onClick).toHaveBeenCalledOnce();
		});
	});

	it("selects an option", () => {
		const { version } = open(
			'<select id="s" aria-label="Theme"><option value="a">Auto</option><option value="d">Dark</option></select>',
		);
		expect(act(version, "e1", { kind: "select", value: "d" })).toBe("ok");
		expect((document.getElementById("s") as HTMLSelectElement).value).toBe("d");
		expect(act(version, "e1", { kind: "select", value: "missing" })).toBe("refused");
	});

	it("serializes calls: a nested act while one is running is refused", () => {
		const { version } = open('<button id="b">Open</button><button>Other</button>');
		let nested: string | undefined;
		document.getElementById("b")!.addEventListener("click", () => {
			nested = act(version, "e2", { kind: "click" });
		});
		expect(act(version, "e1", { kind: "click" })).toBe("ok");
		expect(nested).toBe("refused");
		expect(act(version, "e2", { kind: "click" })).toBe("ok");
	});
});
