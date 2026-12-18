import { domToCanvas } from "modern-screenshot";

import { isOmittedSubtree } from "./snapshot/accessibility";
import { hidesValue, safeText } from "./snapshot/redact";

export type Region = Readonly<{ x: number; y: number; width: number; height: number }>;

export type ScreenshotOptions = Readonly<{ scale?: number; region?: Region }>;

export type Screenshot = Readonly<{ data: string; mimeType: string; width: number; height: number; scale: number }>;

const MAX_SIDE = 1280;
const MIN_SCALE = 0.1;
export const MAX_SCALE = 2;
const MIME_TYPE = "image/jpeg";
const QUALITY = 0.8;
export const WITHHELD = "contents not shared";

/** Blanks, on a copy of the page, what app_snapshot withholds: terminals and editors, secret field values, token-shaped text. */
export function mask(copy: Element) {
	for (const el of copy.querySelectorAll("*")) if (isOmittedSubtree(el)) el.replaceChildren(WITHHELD);

	for (const field of copy.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea")) {
		if (!hidesValue(field)) continue;
		field.value = "";
		field.setAttribute("value", "");
		field.replaceChildren();
	}

	const texts = copy.ownerDocument.createTreeWalker(copy, NodeFilter.SHOW_TEXT);
	while (texts.nextNode()) {
		const text = texts.currentNode as Text;
		if (text.parentElement && text.data.trim()) text.data = safeText(text.parentElement, text.data);
	}
}

/** Skips rendering what mask would blank anyway; a terminal's canvas is slow to copy. */
export const isRendered = (node: Node) => !(node.parentElement && isOmittedSubtree(node.parentElement));

export function visiblePart(region: Region, width: number, height: number): Region | null {
	const x = Math.max(0, region.x);
	const y = Math.max(0, region.y);
	const part = {
		x,
		y,
		width: Math.min(width, region.x + region.width) - x,
		height: Math.min(height, region.y + region.height) - y,
	};
	return part.width > 0 && part.height > 0 ? part : null;
}

export const fitScale = (scale: number, area: Region) =>
	Math.min(Math.max(scale, MIN_SCALE), MAX_SCALE, MAX_SIDE / Math.max(area.width, area.height));

/** The page as a JPEG, or null when the region lies outside the window. */
export async function takeScreenshot(
	root: Element,
	{ scale = 1, region }: ScreenshotOptions = {},
): Promise<Screenshot | null> {
	const width = globalThis.innerWidth;
	const height = globalThis.innerHeight;
	const area = visiblePart(region ?? { x: 0, y: 0, width, height }, width, height);
	if (!area) return null;

	const fitted = fitScale(scale, area);
	const page = await domToCanvas(root, {
		width,
		height,
		scale: fitted,
		// The library drops the root's margin, which gives a copied <body> the browser's 8px back.
		style: { margin: "0" },
		filter: isRendered,
		onCloneNode: (copy) => mask(copy as Element),
	});

	const shot = root.ownerDocument.createElement("canvas");
	shot.width = Math.round(area.width * fitted);
	shot.height = Math.round(area.height * fitted);
	const pen = shot.getContext("2d");
	if (!pen) throw new Error("No 2D canvas.");
	pen.drawImage(page, area.x * fitted, area.y * fitted, shot.width, shot.height, 0, 0, shot.width, shot.height);

	return {
		data: shot.toDataURL(MIME_TYPE, QUALITY).split(",")[1],
		mimeType: MIME_TYPE,
		width: shot.width,
		height: shot.height,
		scale: fitted,
	};
}
