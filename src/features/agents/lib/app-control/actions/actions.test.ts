// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { act, bindRefSource, risk } from "./index";

let current = 1;
const refs = new Map<string, Element>();

function mount(html: string, ...ids: string[]) {
	document.body.innerHTML = html;
	refs.clear();
	for (const id of ids) refs.set(id, document.getElementById(id) as Element);
}

beforeEach(() => {
	current = 1;
	bindRefSource({ isCurrent: (v) => v === current, resolve: (r) => refs.get(r) });
});

afterEach(() => bindRefSource(undefined));

describe("act", () => {
	it("clicks a read control", () => {
		mount('<button id="b">Open settings</button>', "b");
		const onClick = vi.fn();
		refs.get("b")!.addEventListener("click", onClick);
		expect(act(1, "b", { kind: "click" })).toBe("ok");
		expect(onClick).toHaveBeenCalledOnce();
	});

	it("returns stale_ref for an old version or unknown ref", () => {
		mount('<button id="b">Open</button>', "b");
		current = 2;
		expect(act(1, "b", { kind: "click" })).toBe("stale_ref");
		expect(act(2, "nope", { kind: "click" })).toBe("stale_ref");
	});

	it("reports hidden and disabled controls without clicking", () => {
		mount('<button id="h" hidden>H</button><button id="d" disabled>D</button>', "h", "d");
		expect(act(1, "h", { kind: "click" })).toBe("hidden");
		expect(act(1, "d", { kind: "click" })).toBe("disabled");
	});

	it("treats controls behind an open modal as hidden", () => {
		mount('<button id="o">Outside</button><dialog open><button id="m">In</button></dialog>', "o", "m");
		expect(act(1, "o", { kind: "click" })).toBe("hidden");
		expect(act(1, "m", { kind: "click" })).toBe("ok");
	});

	it("types through the native setter and fires input events", () => {
		mount('<input id="i" />', "i");
		const onInput = vi.fn();
		refs.get("i")!.addEventListener("input", onInput);
		const action = { kind: "type", text: "hello" } as const;
		expect(act(1, "i", action)).toBe("needs_approval");
		expect((refs.get("i") as HTMLInputElement).value).toBe("");
		expect(act(1, "i", action, { ref: "i", action })).toBe("ok");
		expect((refs.get("i") as HTMLInputElement).value).toBe("hello");
		expect(onInput).toHaveBeenCalledOnce();
	});

	it("refuses password-like and redacted fields even with approval", () => {
		mount(
			'<input id="p" type="password" /><input id="r" data-agent-redact /><input id="t" name="api_token" />',
			"p",
			"r",
			"t",
		);
		const action = { kind: "type", text: "x" } as const;
		for (const id of ["p", "r", "t"]) expect(act(1, id, action, { ref: id, action })).toBe("refused");
		expect((refs.get("p") as HTMLInputElement).value).toBe("");
	});

	it("needs an approval matching the exact ref and action for write clicks", () => {
		mount(
			'<button id="a" data-agent-risk="write">Save</button><button id="b" data-agent-risk="write">Save</button>',
			"a",
			"b",
		);
		const onClick = vi.fn();
		refs.get("a")!.addEventListener("click", onClick);
		const click = { kind: "click" } as const;
		expect(act(1, "a", click)).toBe("needs_approval");
		expect(act(1, "a", click, { ref: "b", action: click })).toBe("needs_approval");
		expect(act(1, "a", click, { ref: "a", action: { kind: "scroll", direction: "up" } })).toBe("needs_approval");
		expect(onClick).not.toHaveBeenCalled();
		expect(act(1, "a", click, { ref: "a", action: click })).toBe("ok");
		expect(onClick).toHaveBeenCalledOnce();
	});

	it("selects an option and refuses unknown values or non-selects", () => {
		mount(
			'<select id="s"><option value="a">A</option><option value="b">B</option></select><div id="d"></div>',
			"s",
			"d",
		);
		expect(act(1, "s", { kind: "select", value: "b" })).toBe("ok");
		expect((refs.get("s") as HTMLSelectElement).value).toBe("b");
		expect(act(1, "s", { kind: "select", value: "zzz" })).toBe("refused");
		expect(act(1, "d", { kind: "select", value: "a" })).toBe("refused");
	});

	it("scrolls without approval", () => {
		mount('<div id="l"></div>', "l");
		expect(act(1, "l", { kind: "scroll", direction: "down" })).toBe("ok");
		expect(refs.get("l")!.scrollTop).toBeGreaterThan(0);
	});

	it("refuses a nested call while an action runs", () => {
		mount('<button id="a">One</button><button id="b">Two</button>', "a", "b");
		let nested: string | undefined;
		refs.get("a")!.addEventListener("click", () => {
			nested = act(1, "b", { kind: "click" });
		});
		expect(act(1, "a", { kind: "click" })).toBe("ok");
		expect(nested).toBe("refused");
		expect(act(1, "b", { kind: "click" })).toBe("ok");
	});
});

describe("risk", () => {
	it.each([
		['<form><button id="x">Go</button></form>', "write"],
		['<input id="x" type="submit" />', "write"],
		['<button id="x">Delete project</button>', "write"],
		['<button id="x">Stop agent</button>', "write"],
		['<div role="alertdialog"><button id="x">OK</button></div>', "write"],
		['<div data-agent-risk="write"><button id="x">OK</button></div>', "write"],
		['<div class="xterm"><textarea id="x"></textarea></div>', "write"],
		['<button id="x" type="button">Settings</button>', "read"],
		['<a id="x" href="#/home">Home</a>', "read"],
	])("%s is %s", (html, expected) => {
		document.body.innerHTML = html;
		expect(risk(document.getElementById("x")!)).toBe(expected);
	});
});
