// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";

import { risk } from "@/features/agents/lib/app-control/actions";

const el = (html: string, id = "t") => {
	document.body.innerHTML = html;
	return document.getElementById(id) as Element;
};

afterEach(() => {
	document.body.innerHTML = "";
});

describe("risk", () => {
	it("is read for plain navigation controls", () => {
		expect(risk(el('<button id="t">Open settings</button>'))).toBe("read");
		expect(risk(el('<a id="t" href="#/home">Home</a>'))).toBe("read");
	});

	it("is write for data-agent-risk=write, on the element or an ancestor", () => {
		expect(risk(el('<button id="t" data-agent-risk="write">Apply</button>'))).toBe("write");
		expect(risk(el('<div data-agent-risk="write"><button id="t">Apply</button></div>'))).toBe("write");
	});

	it("is write for every control inside a confirm dialog", () => {
		expect(risk(el('<div role="alertdialog"><button id="t">Cancel</button></div>'))).toBe("write");
		expect(risk(el('<div data-agent-confirm><button id="t">Close</button></div>'))).toBe("write");
	});
});
