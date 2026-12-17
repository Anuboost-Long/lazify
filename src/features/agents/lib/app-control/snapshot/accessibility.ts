import { inRedactedRegion, REDACTED } from "./redact";

const INPUT_ROLES: Record<string, string | null> = {
	hidden: null,
	checkbox: "checkbox",
	radio: "radio",
	range: "slider",
	number: "spinbutton",
	search: "searchbox",
	button: "button",
	submit: "button",
	reset: "button",
	image: "button",
	file: "button",
};

const TAG_ROLES: Record<string, string> = {
	button: "button",
	summary: "button",
	textarea: "textbox",
	option: "option",
	dialog: "dialog",
	h1: "heading",
	h2: "heading",
	h3: "heading",
	h4: "heading",
	h5: "heading",
	h6: "heading",
};

export const CONTROL_ROLES = new Set([
	"button",
	"link",
	"textbox",
	"searchbox",
	"checkbox",
	"radio",
	"switch",
	"combobox",
	"listbox",
	"option",
	"slider",
	"spinbutton",
	"tab",
	"menuitem",
	"menuitemcheckbox",
	"menuitemradio",
]);

const NAME_FROM_CONTENT = new Set([
	"button",
	"link",
	"tab",
	"menuitem",
	"menuitemcheckbox",
	"menuitemradio",
	"option",
	"heading",
	"checkbox",
	"radio",
	"switch",
]);

const OMITTED_SUBTREE = ".xterm, .monaco-editor, .cm-editor, .CodeMirror, [data-agent-terminal], [data-agent-editor]";
const NEVER_RENDERED = new Set(["SCRIPT", "STYLE", "TEMPLATE", "NOSCRIPT", "HEAD"]);
const MODAL = "dialog[open], [role=dialog], [role=alertdialog], [aria-modal=true]";

export const isOmittedSubtree = (el: Element) => el.matches(OMITTED_SUBTREE);

export const isHidden = (el: Element) => {
	if (NEVER_RENDERED.has(el.tagName)) return true;
	if (el.hasAttribute("hidden") || el.getAttribute("aria-hidden") === "true" || el.closest("[inert]")) return true;
	if (el.tagName === "DIALOG" && !el.hasAttribute("open")) return true;
	const style = getComputedStyle(el);
	return style.display === "none" || style.visibility === "hidden";
};

export const roleOf = (el: Element): string | null => {
	const explicit = el.getAttribute("role")?.trim().split(/\s+/)[0];
	if (explicit) return explicit;
	const tag = el.tagName.toLowerCase();
	if (tag === "a") return el.hasAttribute("href") ? "link" : null;
	if (tag === "select") return (el as HTMLSelectElement).multiple ? "listbox" : "combobox";
	if (tag === "input") {
		const type = (el as HTMLInputElement).type;
		return type in INPUT_ROLES ? INPUT_ROLES[type] : "textbox";
	}
	return TAG_ROLES[tag] ?? null;
};

export const isNativeLeaf = (el: Element) => ["INPUT", "SELECT", "TEXTAREA"].includes(el.tagName);

export const topModal = (root: Element) => {
	const open = [...root.querySelectorAll(MODAL)].filter((el) => !isHidden(el) && !el.closest("[aria-hidden=true]"));
	return open.at(-1) ?? null;
};

export const isDisabled = (el: Element) => el.matches(":disabled") || el.getAttribute("aria-disabled") === "true";

export const flatText = (el: Element): string => {
	let text = "";
	for (const node of el.childNodes) {
		if (node.nodeType === Node.TEXT_NODE) text += node.textContent ?? "";
		else if (node instanceof Element && !isHidden(node) && !isNativeLeaf(node)) {
			if (isOmittedSubtree(node)) text += " ";
			else text += inRedactedRegion(node) ? REDACTED : flatText(node);
		}
		text += " ";
	}
	return text.replace(/\s+/g, " ").trim();
};

export const usesContentName = (role: string) => NAME_FROM_CONTENT.has(role);
