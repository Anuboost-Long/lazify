const CONFIRM_DIALOG = '[role="alertdialog"], [data-agent-confirm]';
const MARKED_WRITE = '[data-agent-risk="write"]';
const TERMINAL = ".xterm, [data-agent-terminal]";
const WRITE_LABEL =
	/\b(delete|remove|discard|reset|erase|destroy|stop|start|restart|kill|terminate|launch|run|send|submit)\b/i;

function labelOf(el: Element): string {
	const text = el instanceof HTMLInputElement ? el.value : el.textContent;
	return [el.getAttribute("aria-label"), el.getAttribute("title"), text].filter(Boolean).join(" ");
}

function submits(el: Element): boolean {
	if (el instanceof HTMLInputElement) return el.type === "submit" || el.type === "image";
	if (el instanceof HTMLButtonElement) return el.type === "submit" && el.form !== null;
	return false;
}

export function risk(el: Element): "read" | "write" {
	if (el.closest(MARKED_WRITE) || el.closest(CONFIRM_DIALOG) || el.closest(TERMINAL)) return "write";
	if (submits(el)) return "write";
	return WRITE_LABEL.test(labelOf(el)) ? "write" : "read";
}
