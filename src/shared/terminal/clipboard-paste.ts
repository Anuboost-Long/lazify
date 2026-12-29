import type { Terminal } from "@xterm/xterm";

import { readClipboardText, saveClipboardImage } from "@/platform/system";

/**
 * xterm's own paste handling relies on the browser firing a native "paste"
 * event against its off-screen helper textarea, which is unreliable in Chromium
 * on Windows (macOS's text-input responder chain is more forgiving of a
 * programmatically-focused, near-invisible field). Reading the clipboard
 * directly sidesteps that native event entirely, so paste works the same way on
 * every platform.
 */
export function attachClipboardPaste(container: HTMLElement, term: Terminal) {
	// A copied screenshot has no text representation, so it is only looked for
	// when the clipboard has no text. Saved to disk and pasted as a path, the
	// agent can open it with its own file-reading tools the same way it would a
	// path the user typed.
	const pasteFromClipboard = async () => {
		const text = await readClipboardText().catch(() => null);
		const imagePath = text ? null : await saveClipboardImage().catch(() => null);

		if (text) term.paste(text);
		else if (imagePath) term.paste(`"${imagePath}"`);
	};

	const handlePasteShortcut = (event: KeyboardEvent) => {
		const isPasteShortcut =
			(event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === "v";

		if (!isPasteShortcut) return;

		event.preventDefault();
		// xterm's own textarea keydown handler stops propagation for keys it
		// recognizes (including Ctrl+V) before a bubble-phase listener would ever
		// see them, so this has to run in the capture phase to get there first —
		// and stop it here too, so xterm doesn't also process the key.
		event.stopPropagation();
		void pasteFromClipboard();
	};

	// On macOS the app menu's Paste item takes Cmd+V before any keydown reaches
	// the page and hands xterm a native paste event instead, which carries no
	// text for an image.
	const handleNativePaste = (event: ClipboardEvent) => {
		event.preventDefault();
		event.stopPropagation();
		void pasteFromClipboard();
	};

	const handleContextMenu = (event: MouseEvent) => {
		event.preventDefault();
		void pasteFromClipboard();
	};

	container.addEventListener("keydown", handlePasteShortcut, true);
	container.addEventListener("paste", handleNativePaste, true);
	container.addEventListener("contextmenu", handleContextMenu);

	return () => {
		container.removeEventListener("keydown", handlePasteShortcut, true);
		container.removeEventListener("paste", handleNativePaste, true);
		container.removeEventListener("contextmenu", handleContextMenu);
	};
}
