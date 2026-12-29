import { selectHandleOf } from "@/shared/ui/form/select-handles";

import {
	CONTROL_ROLES,
	flatText,
	isDisabled,
	isHidden,
	isNativeLeaf,
	isOmittedSubtree,
	roleOf,
	topModal,
	usesContentName,
} from "./accessibility";
import { hidesValue, REDACTED, safeText } from "./redact";
import { isCurrent, nextVersion } from "./version";

export type Ref = string;

export { isCurrent };

const MAX_LINES = 400;
const MAX_TEXT = 200;
const MAX_OPTIONS = 20;

const clip = (text: string) => (text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}…` : text);

const nameOf = (el: Element, role: string) => {
	const labelledBy = el
		.getAttribute("aria-labelledby")
		?.split(/\s+/)
		.map((id) => el.ownerDocument.getElementById(id))
		.flatMap((node) => (node ? [flatText(node)] : []))
		.join(" ");
	const labels = (el as HTMLInputElement).labels;
	const fromLabels = labels && labels.length > 0 ? [...labels].map(flatText).join(" ") : "";
	const candidates = [
		labelledBy,
		el.getAttribute("aria-label"),
		fromLabels,
		el.getAttribute("alt"),
		usesContentName(role) ? flatText(el) : "",
		el.getAttribute("title"),
		el.getAttribute("placeholder"),
	];
	return safeText(el, clip(candidates.find((text) => text?.trim())?.trim() ?? ""));
};

const valueOf = (el: Element): string | null => {
	const select = selectHandleOf(el);
	if (select) return select.options.find((option) => option.value === select.value)?.label ?? "";
	if (el instanceof HTMLSelectElement) return [...el.selectedOptions].map((option) => option.label).join(", ");
	if (el instanceof HTMLTextAreaElement) return el.value;
	if (el instanceof HTMLInputElement)
		return ["checkbox", "radio", "button", "submit", "reset", "image"].includes(el.type) ? null : el.value;
	return el.getAttribute("aria-valuenow") ?? el.getAttribute("aria-valuetext");
};

const stateOf = (el: Element) => {
	const flags: string[] = [];
	if (isDisabled(el)) flags.push("disabled");
	if (el.ownerDocument.activeElement === el) flags.push("focused");
	if ((el as HTMLInputElement).checked || el.getAttribute("aria-checked") === "true") flags.push("checked");
	if (el.getAttribute("aria-selected") === "true") flags.push("selected");
	if (el.getAttribute("aria-pressed") === "true") flags.push("pressed");
	const expanded =
		el.getAttribute("aria-expanded") ??
		(el.tagName === "SUMMARY" ? String(el.parentElement?.hasAttribute("open")) : null);
	if (expanded === "true") flags.push("expanded");
	if (expanded === "false") flags.push("collapsed");
	if (el.matches("[required], [aria-required=true]")) flags.push("required");
	if (el.matches("[readonly], [aria-readonly=true]")) flags.push("readonly");
	return flags;
};

const optionsOf = (el: Element) =>
	[...(selectHandleOf(el)?.options ?? (el instanceof HTMLSelectElement ? el.options : []))]
		.slice(0, MAX_OPTIONS)
		.map((option) => safeText(el, clip(option.label)));

export const snapshot = (root: Element): { text: string; refs: Map<Ref, Element>; version: number } => {
	const version = nextVersion();
	const refs = new Map<Ref, Element>();
	const lines: string[] = [];

	const describe = (el: Element, role: string) => {
		const name = nameOf(el, role);
		const parts: string[] = [role, JSON.stringify(name)];
		if (role === "heading") {
			const level = el.tagName.match(/^H([1-6])$/)?.[1] ?? el.getAttribute("aria-level");
			if (level) parts.splice(1, 0, `level=${level}`);
			return parts.join(" ");
		}
		if (!CONTROL_ROLES.has(role)) return parts.join(" ");
		const ref = `e${refs.size + 1}`;
		refs.set(ref, el);
		const value = valueOf(el);
		if (value !== null) parts.push(`value=${JSON.stringify(hidesValue(el) ? REDACTED : clip(safeText(el, value)))}`);
		const options = optionsOf(el);
		if (options.length > 0) parts.push(`options=${JSON.stringify(options)}`);
		parts.push(...stateOf(el).map((flag) => `[${flag}]`), `ref=${ref}`);
		return parts.join(" ");
	};

	const visit = (el: Element) => {
		if (lines.length >= MAX_LINES || isHidden(el)) return;
		if (isOmittedSubtree(el)) {
			lines.push("terminal or editor (contents not shared)");
			return;
		}
		const role = roleOf(el);
		if (role === "heading" || role === "dialog" || role === "alertdialog" || CONTROL_ROLES.has(role ?? "")) {
			lines.push(describe(el, role as string));
		}
		const leaf =
			isNativeLeaf(el) || (role !== null && CONTROL_ROLES.has(role) && !["listbox", "combobox"].includes(role));
		if (!leaf) for (const child of el.children) visit(child);
	};

	const scope = topModal(root);
	if (scope) visit(scope);
	else for (const child of root.children) visit(child);
	if (lines.length >= MAX_LINES) lines.push("… screen truncated");
	return { text: lines.join("\n"), refs, version };
};
