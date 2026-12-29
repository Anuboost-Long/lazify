import { selectHandleOf } from "@/shared/ui/form/select-handles";

import { labelText } from "../snapshot/redact";
import { risk } from "./risk";
import type { Action, ActResult, Approval, Ref, RefSource } from "./types";

export { risk } from "./risk";
export type { Action, ActResult, Approval, Ref, RefSource } from "./types";

const MODAL = '[aria-modal="true"], dialog[open]';
const SECRET_FIELD =
	/pass(word|wd|code|phrase)|pwd|secret|api[-_ ]?key|token|otp|one-time|cvv|cvc|card[-_ ]?number|ssn/i;
const TEXT_INPUT_TYPES = new Set(["text", "search", "url", "tel", "email", "number"]);
const MIN_SCROLL_STEP = 200;

let source: RefSource | undefined;
let busy = false;

export function bindRefSource(next: RefSource | undefined): void {
	source = next;
}

function isHidden(el: Element): boolean {
	if (!el.isConnected || el.closest("[hidden], [aria-hidden='true'], [inert]")) return true;
	const view = el.ownerDocument.defaultView;
	for (let node: Element | null = el; node; node = node.parentElement) {
		if (view?.getComputedStyle(node).display === "none") return true;
	}
	if (view?.getComputedStyle(el).visibility === "hidden") return true;
	const modals = el.ownerDocument.querySelectorAll(MODAL);
	const topModal = modals[modals.length - 1];
	return topModal !== undefined && !topModal.contains(el);
}

function isDisabled(el: Element): boolean {
	return el.matches(":disabled") || el.closest("[aria-disabled='true']") !== null;
}

function isSecretField(el: Element): boolean {
	if (el.closest("[data-agent-redact], [data-redacted]")) return true;
	if (el instanceof HTMLInputElement && el.type === "password") return true;
	const hints = ["autocomplete", "name", "id", "aria-label", "placeholder"].map((name) => el.getAttribute(name) ?? "");
	return SECRET_FIELD.test([...hints, labelText(el)].join(" ")) || /cc-|current-password|new-password/.test(hints[0]);
}

function isTextField(el: Element): el is HTMLInputElement | HTMLTextAreaElement {
	if (el instanceof HTMLTextAreaElement) return !el.readOnly;
	return el instanceof HTMLInputElement && !el.readOnly && TEXT_INPUT_TYPES.has(el.type);
}

function sameAction(a: Action, b: Action): boolean {
	if (a.kind !== b.kind) return false;
	switch (a.kind) {
		case "click":
			return true;
		case "type":
			return b.kind === "type" && a.text === b.text;
		case "select":
			return b.kind === "select" && a.value === b.value;
		case "slider":
			return b.kind === "slider" && a.value === b.value;
		case "scroll":
			return b.kind === "scroll" && a.direction === b.direction;
	}
}

export function sliderProblem(el: Element, value: number): string | undefined {
	if (!(el instanceof HTMLInputElement) || el.type !== "range") return "This control isn't a slider.";
	const min = Number(el.min || 0);
	const max = Number(el.max || 100);
	const step = Number(el.step || 1);
	if (!Number.isFinite(value) || value < min || value > max)
		return `${value} is outside this slider's range of ${min} to ${max}.`;
	const steps = (value - min) / step;
	if (Math.abs(steps - Math.round(steps)) > 1e-6)
		return `${value} doesn't fit this slider's step of ${step}, counted from ${min}.`;
	return undefined;
}

function setNativeValue(el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: string): void {
	const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value")?.set;
	if (setter) setter.call(el, value);
	else el.value = value;
}

function notify(el: Element, text?: string): void {
	el.dispatchEvent(new InputEvent("input", { bubbles: true, data: text, inputType: "insertText" }));
	el.dispatchEvent(new Event("change", { bubbles: true }));
}

function needsApproval(el: Element, action: Action): boolean {
	if (action.kind === "scroll") return false;
	return action.kind === "type" || action.kind === "slider" || risk(el) === "write";
}

function perform(el: Element, action: Action): ActResult {
	switch (action.kind) {
		case "click":
			(el as HTMLElement).click();
			return "ok";
		case "type":
			if (!isTextField(el) || isSecretField(el)) return "refused";
			setNativeValue(el, action.text);
			notify(el, action.text);
			return "ok";
		case "select": {
			const custom = selectHandleOf(el);
			const native = el instanceof HTMLSelectElement ? el : null;
			const option = [...(custom?.options ?? native?.options ?? [])].find(
				(o) => o.value === action.value || o.label === action.value,
			);
			if (!option || option.disabled) return "refused";
			custom?.choose(option.value);
			if (!native) return "ok";
			setNativeValue(native, option.value);
			notify(native);
			return "ok";
		}
		case "slider":
			if (sliderProblem(el, action.value)) return "refused";
			setNativeValue(el as HTMLInputElement, String(action.value));
			notify(el);
			return "ok";
		case "scroll": {
			const step = Math.max(el.clientHeight * 0.8, MIN_SCROLL_STEP);
			el.scrollTop += action.direction === "down" ? step : -step;
			return "ok";
		}
	}
}

function isRefusedInAdvance(el: Element, action: Action): boolean {
	if (action.kind === "type") return !isTextField(el) || isSecretField(el);
	if (action.kind === "select") return !(el instanceof HTMLSelectElement) && !selectHandleOf(el);
	if (action.kind === "slider") return sliderProblem(el, action.value) !== undefined;
	return false;
}

export function act(version: number, ref: Ref, action: Action, approval?: Approval): ActResult {
	if (busy) return "refused";
	busy = true;
	try {
		const el = source?.isCurrent(version) ? source.resolve(ref) : undefined;
		if (!el) return "stale_ref";
		if (isHidden(el)) return "hidden";
		if (isDisabled(el)) return "disabled";
		if (isRefusedInAdvance(el, action)) return "refused";
		const approved = approval !== undefined && approval.ref === ref && sameAction(approval.action, action);
		if (needsApproval(el, action) && !approved) return "needs_approval";
		return perform(el, action);
	} finally {
		busy = false;
	}
}
