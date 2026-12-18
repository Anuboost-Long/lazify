// @vitest-environment jsdom
import { domToCanvas, type Options } from "modern-screenshot";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createAppControl } from "@/features/agents/lib/app-control/controller";
import {
	fitScale,
	isRendered,
	mask,
	takeScreenshot,
	visiblePart,
	WITHHELD,
} from "@/features/agents/lib/app-control/screenshot";

vi.mock("modern-screenshot", () => ({ domToCanvas: vi.fn() }));

const TOKEN = "ghp_abcdefghijklmnopqrstuvwxyz012345";

afterEach(() => {
	vi.restoreAllMocks();
	vi.mocked(domToCanvas).mockReset();
	document.body.replaceChildren();
});

function copyOf(html: string) {
	document.body.innerHTML = html;
	const copy = document.body.cloneNode(true) as HTMLElement;
	mask(copy);
	return copy;
}

function stubCanvas() {
	const drawImage = vi.fn();
	vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage } as never);
	const toDataURL = vi
		.spyOn(HTMLCanvasElement.prototype, "toDataURL")
		.mockReturnValue("data:image/jpeg;base64,anBlZw==");
	const page = document.createElement("canvas");
	vi.mocked(domToCanvas).mockResolvedValue(page);
	return { drawImage, toDataURL, page };
}

describe("mask", () => {
	it.each([
		['<div class="xterm"><canvas></canvas><span>npm run secret</span></div>'],
		['<div class="monaco-editor"><div>const key = 1</div></div>'],
		['<div class="cm-editor"><div>SELECT 1</div></div>'],
		["<div data-agent-terminal><pre>output</pre></div>"],
		["<div data-agent-editor><pre>source</pre></div>"],
	])("empties the terminal or editor %s", (html) => {
		const copy = copyOf(`<h1>Project</h1>${html}`);
		expect(copy.lastElementChild!.innerHTML).toBe(WITHHELD);
		expect(copy.querySelector("h1")!.textContent).toBe("Project");
	});

	it("clears password and secret-looking fields and keeps ordinary ones", () => {
		document.body.innerHTML = `
			<input type="password" aria-label="Password">
			<input type="text" name="apiToken">
			<input type="text" autocomplete="one-time-code">
			<textarea aria-label="Secret key">sk-live</textarea>
			<input type="text" aria-label="Name">
		`;
		const fields = [...document.body.querySelectorAll<HTMLInputElement>("input, textarea")];
		for (const field of fields) field.value = "typed";
		const copy = document.body.cloneNode(true) as HTMLElement;
		for (const field of copy.querySelectorAll("input")) field.setAttribute("value", "typed");

		mask(copy);

		const copied = [...copy.querySelectorAll<HTMLInputElement>("input, textarea")];
		expect(copied.map((field) => field.value)).toEqual(["", "", "", "", "typed"]);
		expect(copied.map((field) => field.getAttribute("value"))).toEqual(["", "", "", "", "typed"]);
		expect(copied[3].textContent).toBe("");
		expect(fields.map((field) => field.value)).toEqual(Array(5).fill("typed"));
	});

	it("redacts token-shaped text and marked regions", () => {
		const copy = copyOf(`
			<p id="token">Key ${TOKEN} saved</p>
			<section data-agent-redact><p id="private">Customer notes</p><p data-agent-visible id="public">Shown</p></section>
			<p id="plain">Three agents running</p>
		`);
		const text = (id: string) => copy.querySelector(`#${id}`)!.textContent;
		expect(text("token")).toBe("Key [redacted] saved");
		expect(text("private")).toBe("[redacted]");
		expect(text("public")).toBe("Shown");
		expect(text("plain")).toBe("Three agents running");
	});

	it("leaves the page itself untouched", () => {
		copyOf(`<div class="xterm"><span>output</span></div><p>${TOKEN}</p>`);
		expect(document.body.querySelector(".xterm span")!.textContent).toBe("output");
		expect(document.body.querySelector("p")!.textContent).toBe(TOKEN);
	});

	it("keeps an open dialog and what is behind it", () => {
		const copy = copyOf(`<main><button>Behind</button></main><dialog open><h2>Delete project?</h2></dialog>`);
		expect(copy.querySelector("dialog[open] h2")!.textContent).toBe("Delete project?");
		expect(copy.querySelector("main button")!.textContent).toBe("Behind");
	});
});

it("does not render what sits inside a terminal or editor", () => {
	document.body.innerHTML = `<div class="xterm"><canvas></canvas>text</div><p>Shown</p>`;
	const terminal = document.body.querySelector(".xterm")!;
	expect([...terminal.childNodes].map(isRendered)).toEqual([false, false]);
	expect(isRendered(terminal)).toBe(true);
	expect(isRendered(document.body.querySelector("p")!.firstChild!)).toBe(true);
});

describe("visiblePart", () => {
	it("keeps a region inside the window", () => {
		expect(visiblePart({ x: 10, y: 20, width: 30, height: 40 }, 1024, 768)).toEqual({
			x: 10,
			y: 20,
			width: 30,
			height: 40,
		});
	});

	it("clips a region that overhangs the window", () => {
		expect(visiblePart({ x: -50, y: 700, width: 200, height: 200 }, 1024, 768)).toEqual({
			x: 0,
			y: 700,
			width: 150,
			height: 68,
		});
	});

	it.each([
		[{ x: 2000, y: 0, width: 10, height: 10 }],
		[{ x: 0, y: 0, width: 0, height: 10 }],
		[{ x: 0, y: 0, width: 10, height: -5 }],
	])("has nothing to show for %j", (region) => {
		expect(visiblePart(region, 1024, 768)).toBeNull();
	});
});

describe("fitScale", () => {
	const area = (width: number, height: number) => ({ x: 0, y: 0, width, height });

	it("shrinks a large window to 1280 px on its longest side", () => {
		expect(fitScale(1, area(2560, 1440))).toBe(0.5);
		expect(fitScale(2, area(1000, 1600))).toBe(0.8);
	});

	it("keeps the requested scale when the result fits", () => {
		expect(fitScale(1, area(1024, 768))).toBe(1);
		expect(fitScale(0.5, area(1024, 768))).toBe(0.5);
		expect(fitScale(2, area(300, 200))).toBe(2);
	});

	it("keeps the scale within its limits", () => {
		expect(fitScale(8, area(100, 100))).toBe(2);
		expect(fitScale(0, area(100, 100))).toBe(0.1);
	});
});

describe("takeScreenshot", () => {
	it("renders the window masked and returns it as a JPEG", async () => {
		const { toDataURL, drawImage, page } = stubCanvas();

		const shot = await takeScreenshot(document.body);

		expect(shot).toEqual({ data: "anBlZw==", mimeType: "image/jpeg", width: 1024, height: 768, scale: 1 });
		expect(domToCanvas).toHaveBeenCalledWith(
			document.body,
			expect.objectContaining({ width: 1024, height: 768, scale: 1, style: { margin: "0" }, filter: isRendered }),
		);
		expect(drawImage).toHaveBeenCalledWith(page, 0, 0, 1024, 768, 0, 0, 1024, 768);
		expect(toDataURL).toHaveBeenCalledWith("image/jpeg", 0.8);

		const copy = document.createElement("div");
		copy.innerHTML = '<input type="password" value="hunter2">';
		const [, options] = vi.mocked(domToCanvas).mock.calls[0] as unknown as [Node, Options];
		await options.onCloneNode?.(copy);
		expect(copy.querySelector("input")!.value).toBe("");
	});

	it("crops to a region at the requested scale", async () => {
		const { drawImage, page } = stubCanvas();

		const shot = await takeScreenshot(document.body, { scale: 2, region: { x: 100, y: 50, width: 300, height: 200 } });

		expect(shot).toMatchObject({ width: 600, height: 400, scale: 2 });
		expect(domToCanvas).toHaveBeenCalledWith(document.body, expect.objectContaining({ scale: 2 }));
		expect(drawImage).toHaveBeenCalledWith(page, 200, 100, 600, 400, 0, 0, 600, 400);
	});

	it("captures nothing for a region outside the window", async () => {
		stubCanvas();
		expect(await takeScreenshot(document.body, { region: { x: 5000, y: 0, width: 10, height: 10 } })).toBeNull();
		expect(domToCanvas).not.toHaveBeenCalled();
	});
});

it("takes the screenshot of the controller's root", async () => {
	stubCanvas();
	const control = createAppControl({ root: () => document.body, goTo: vi.fn() });
	expect(await control.screenshot({ scale: 0.5 })).toMatchObject({ width: 512, height: 384, scale: 0.5 });
	expect(domToCanvas).toHaveBeenCalledWith(document.body, expect.objectContaining({ scale: 0.5 }));
});
