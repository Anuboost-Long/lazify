// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { CodeSurface } from "@/shared/ui/code/CodeSurface";
import { matchOffsets } from "@/shared/ui/code/find/text-ranges";
import { readCodeSelection } from "@/shared/ui/code/menu/code-selection";

beforeAll(() => {
	Element.prototype.getClientRects = () => [{}] as unknown as DOMRectList;
	Range.prototype.getBoundingClientRect = () => new DOMRect();
});
afterEach(cleanup);

const pressFind = (more = {}) => fireEvent.keyDown(window, { key: "f", ctrlKey: true, ...more });
const findField = () => document.querySelector("input");

function Editor({ initial }: { initial: string }) {
	const [content, setContent] = useState(initial);
	return <CodeSurface content={content} editable fileName="a.txt" label="code" onContentChange={setContent} />;
}

describe("find over code being edited", () => {
	it("leaves the caret where the user is typing", () => {
		render(<Editor initial={"one two one\nend"} />);
		pressFind();
		fireEvent.change(findField()!, { target: { value: "one" } });

		const code = screen.getByLabelText<HTMLTextAreaElement>("code");
		code.focus();
		fireEvent.change(code, { target: { value: "one two one\nend!" } });
		code.setSelectionRange(16, 16);
		fireEvent.change(code, { target: { value: "one two one\nend!!" } });

		// A selection here would be replaced by the next letter typed.
		expect(code.selectionStart).toBe(code.selectionEnd);
		expect(document.activeElement).toBe(code);
	});

	it("still reveals the match when stepping with the buttons", () => {
		render(<Editor initial="one two one" />);
		pressFind();
		fireEvent.change(findField()!, { target: { value: "one" } });
		const code = screen.getByLabelText<HTMLTextAreaElement>("code");
		expect(code.selectionStart).toBe(0);

		fireEvent.keyDown(findField()!, { key: "Enter" });
		expect([code.selectionStart, code.selectionEnd]).toEqual([8, 11]);
	});

	it("gives the code its focus back on Escape", () => {
		render(<Editor initial="one two" />);
		pressFind();
		fireEvent.keyDown(findField()!, { key: "Escape" });
		expect(findField()).toBeNull();
		expect(document.activeElement).toBe(screen.getByLabelText("code"));
	});
});

describe("the find bar's keys", () => {
	it("leaves Enter and Escape to an input method that is composing", () => {
		render(<Editor initial="one two one" />);
		pressFind();
		fireEvent.change(findField()!, { target: { value: "one" } });
		fireEvent.keyDown(findField()!, { key: "Enter", isComposing: true });
		fireEvent.keyDown(findField()!, { key: "Enter", keyCode: 229 });
		expect(document.body.textContent).toContain("1/2");

		fireEvent.keyDown(findField()!, { key: "Escape", isComposing: true });
		expect(findField()).toBeTruthy();
	});

	it("leaves Mod+Shift+F to the project search", () => {
		render(<Editor initial="one" />);
		pressFind({ key: "F", shiftKey: true });
		expect(findField()).toBeNull();

		// Caps lock sends a capital too, without Shift.
		pressFind({ key: "F" });
		expect(findField()).toBeTruthy();
	});
});

it("finds text after a letter that grows when lowercased", () => {
	expect(matchOffsets("İİ answer İ", "answer", 10)).toEqual([3]);
	expect(matchOffsets("aİb", "İ", 10)).toEqual([1]);
	expect(matchOffsets("Straße STRASSE", "straße", 10)).toEqual([0]);
});

it("counts the last line of a selection that ends between two coloured spans", () => {
	const code = document.createElement("pre");
	code.innerHTML =
		'<div data-code-line=""><span>one</span></div><div data-code-line=""><span>two</span><span>three</span></div>';
	document.body.append(code);
	const [one, two, three] = [...code.querySelectorAll("span")].map((span) => span.firstChild!);
	const select = (end: Node, offset: number) => {
		const selection = getSelection()!;
		selection.setBaseAndExtent(one, 0, end, offset);
		return readCodeSelection(code);
	};

	expect(select(three, 0)).toMatchObject({ startLine: 1, endLine: 2 });
	expect(select(two, 0)).toMatchObject({ startLine: 1, endLine: 1 });
	code.remove();
});
