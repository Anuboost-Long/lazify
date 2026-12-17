// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";

import { snapshot } from "@/features/agents/lib/app-control/snapshot";

const mount = (html: string) => {
	document.body.innerHTML = html;
	return document.body;
};

afterEach(() => {
	document.body.innerHTML = "";
});

describe("snapshot", () => {
	it("lists controls with refs and headings", () => {
		const { text, refs } = snapshot(
			mount('<h1>Settings</h1><button id="save">Save</button><input aria-label="Project name" value="lazify" />'),
		);
		expect(text).toContain('heading level=1 "Settings"');
		expect(text).toContain('button "Save"');
		expect(text).toContain('textbox "Project name" value="lazify"');
		expect(refs.size).toBe(2);
		expect([...refs.values()][0]).toBe(document.getElementById("save"));
	});

	it("bumps the version on every snapshot", () => {
		const root = mount("<button>A</button>");
		const first = snapshot(root).version;
		expect(snapshot(root).version).toBe(first + 1);
	});

	it("skips hidden, aria-hidden and inert controls", () => {
		const { text, refs } = snapshot(
			mount(
				'<button hidden>Gone</button><button aria-hidden="true">Masked</button>' +
					'<div inert><button>Frozen</button></div><button style="display:none">None</button><button>Shown</button>',
			),
		);
		expect(text).toContain("Shown");
		for (const name of ["Gone", "Masked", "Frozen", "None"]) expect(text).not.toContain(name);
		expect(refs.size).toBe(1);
	});

	it("lists only the modal while one is open", () => {
		const { text, refs } = snapshot(
			mount('<button>Behind</button><div role="dialog" aria-modal="true"><button>Confirm</button></div>'),
		);
		expect(text).toContain("Confirm");
		expect(text).not.toContain("Behind");
		expect(refs.size).toBe(1);
	});

	describe("redaction", () => {
		const secret = "hunter2-very-private";

		it.each([
			["password type", `<input type="password" aria-label="Login" value="${secret}" />`],
			[
				"current-password autocomplete",
				`<input aria-label="Login" autocomplete="current-password" value="${secret}" />`,
			],
			["one-time-code autocomplete", `<input aria-label="Login" autocomplete="one-time-code" value="${secret}" />`],
			["name pattern", `<input name="api_token" aria-label="Field" value="${secret}" />`],
			["id pattern", `<input id="clientSecret" aria-label="Field" value="${secret}" />`],
			["aria-label pattern", `<input aria-label="Access token" value="${secret}" />`],
			["placeholder pattern", `<input placeholder="Paste your secret" value="${secret}" />`],
			["data-agent-redact subtree", `<div data-agent-redact><input aria-label="Note" value="${secret}" /></div>`],
			["file input", `<input type="file" aria-label="Upload" value="" data-note="${secret}" />`],
		])("hides the value of a %s", (_label, html) => {
			const { text } = snapshot(mount(html));
			expect(text).not.toContain(secret);
			if (!html.includes('type="file"')) expect(text).toContain("[redacted]");
		});

		it("never prints a redacted value anywhere in the full text", () => {
			const { text } = snapshot(
				mount(
					`<label for="p">Password</label><input id="p" type="password" value="${secret}" />` +
						`<div data-agent-redact><p>${secret}</p><button>${secret}</button></div>` +
						`<button title="${secret}" aria-label="Key" data-agent-redact>x</button>`,
				),
			);
			expect(text).not.toContain(secret);
		});

		it("redacts token-shaped values in names, titles, placeholders and values", () => {
			const token = "ghp_abcdefghijklmnop1234";
			const { text } = snapshot(
				mount(
					`<button>Copy ${token}</button><button title="${token}">Hover</button>` +
						`<input aria-label="Plain" placeholder="${token}" value="${token}" />`,
				),
			);
			expect(text).not.toContain(token);
			expect(text).toContain("[redacted]");
		});

		it("lets data-agent-visible be the only override", () => {
			const { text } = snapshot(
				mount(
					'<input name="api_token" aria-label="Public key" data-agent-visible value="shown-value" />' +
						'<input name="api_token" aria-label="Other" value="hidden-value" />',
				),
			);
			expect(text).toContain("shown-value");
			expect(text).not.toContain("hidden-value");
		});

		it("keeps a password field hidden even with data-agent-visible", () => {
			const { text } = snapshot(
				mount(`<input type="password" aria-label="Pw" data-agent-visible value="${secret}" />`),
			);
			expect(text).not.toContain(secret);
		});

		it("redacts a value that changes after the first snapshot", () => {
			const root = mount('<input id="f" aria-label="Notes" value="harmless" />');
			expect(snapshot(root).text).toContain("harmless");
			const field = document.getElementById("f") as HTMLInputElement;
			field.setAttribute("name", "access_token");
			field.value = secret;
			expect(snapshot(root).text).not.toContain(secret);
			field.removeAttribute("name");
			field.value = "ghp_abcdefghijklmnop1234";
			expect(snapshot(root).text).not.toContain("ghp_abcdefghijklmnop1234");
		});
	});
});
