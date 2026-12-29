export const REDACTED = "[redacted]";

const SECRET_AUTOCOMPLETE = new Set([
	"current-password",
	"new-password",
	"one-time-code",
	"cc-number",
	"cc-csc",
	"cc-exp",
]);
const SECRET_NAME = /\b(token|secret|key|password|passcode|pin|card|cvv|cvc|ssn)s?\b/i;
const TOKEN_SHAPED =
	/\b(?:sk|pk|ghp|gho|ghs|github_pat|xox[a-z])[-_][A-Za-z0-9_-]{12,}|\beyJ[\w-]{10,}\.[\w-]{10,}(?:\.[\w-]*)?|\bAKIA[0-9A-Z]{12,}|(?=[A-Za-z0-9_+=-]*\d)(?=[A-Za-z0-9_+=-]*[A-Za-z])[A-Za-z0-9_+=-]{32,}/g;

const spaced = (text: string) => text.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_.-]/g, " ");

export const redactTokens = (text: string) => text.replace(TOKEN_SHAPED, REDACTED);

const hasHardSecret = (el: Element) => {
	if (!(el instanceof HTMLInputElement)) return false;
	if (el.type === "password" || el.type === "file") return true;
	return el.autocomplete.split(/\s+/).some((token) => SECRET_AUTOCOMPLETE.has(token));
};

export const inRedactedRegion = (el: Element) => {
	const nearest = el.closest("[data-agent-redact], [data-agent-visible]");
	return nearest !== null && nearest.hasAttribute("data-agent-redact") && !nearest.hasAttribute("data-agent-visible");
};

/** What a field's labels call it, when its own attributes don't. */
export const labelText = (el: Element) => {
	const labelledBy = el.getAttribute("aria-labelledby")?.split(/\s+/) ?? [];
	return [...((el as HTMLInputElement).labels ?? []), ...labelledBy.map((id) => el.ownerDocument.getElementById(id))]
		.map((label) => label?.textContent ?? "")
		.join(" ");
};

const looksSecret = (el: Element) =>
	[el.getAttribute("name"), el.id, el.getAttribute("aria-label"), el.getAttribute("placeholder"), labelText(el)].some(
		(hint) => hint !== null && SECRET_NAME.test(spaced(hint)),
	);

export const hidesValue = (el: Element) => {
	if (hasHardSecret(el)) return true;
	if (el.hasAttribute("data-agent-visible")) return false;
	return inRedactedRegion(el) || looksSecret(el);
};

export const safeText = (el: Element, text: string) => (inRedactedRegion(el) && text ? REDACTED : redactTokens(text));
