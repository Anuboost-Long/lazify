import type { RequestHeader } from "../../runner/types";

const SECRET_HEADERS = new Set([
	"authorization",
	"proxy-authorization",
	"cookie",
	"set-cookie",
	"x-api-key",
	"api-key",
	"apikey",
	"x-auth-token",
	"auth-token",
	"x-access-token",
	"access-token",
	"x-csrf-token",
	"x-xsrf-token",
	"x-session-token",
	"x-signature",
	"x-secret",
]);

const SECRET_NAME =
	/token|password|passcode|secret|(?:api|access|private|auth|client|license)[-_]?key|authorization|credential|signature|refresh|session[-_]?(?:id|key)|(?:pin|otp)$/i;
/** `pinCode` and `user_otp`, but not `shipping` or `opinion`. */
const PIN_WORD = /(?:^|[^A-Za-z])(?:pin|otp|Pin|Otp|PIN|OTP)(?![a-z])|[a-z](?:Pin|Otp|PIN|OTP)(?![a-z])/;
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const JWT = /^ey[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{6,}\./;
const OPAQUE = /^[A-Za-z0-9+/=_\-.%]+$/;

/** Fewer names than for text: `tokens_used` holds a number that isn't a secret. */
const SECRET_NUMBER = /(?:password|passcode|pin|otp)$/i;
const VARIABLE_LINK = /^(?:\w+ )?\{\{[^{}]+\}\}$/;
const SECRET_IN_TEXT =
	/((?:token|password|passcode|secret|api[-_]?key|authorization|credential|signature|session[-_]?(?:id|key))[\w-]{0,40}"?\s*[:=]\s*)("(?:[^"\\]|\\.)*"?|(?:(?:bearer|basic) )?(?:\{\{[^{}]*\}\}|[^"&\s,}]+))/gi;
const SECRET_IN_XML =
	/(<[\w:-]{0,40}(?:token|password|passcode|secret|api[-_]?key|credential|signature|session[-_]?(?:id|key))[\w:-]{0,40}(?:\s[^<>]*)?>)([^<]+)/gi;

export const HIDDEN = "<hidden>";

function namesSecret(name: string): boolean {
	return SECRET_NAME.test(name) || PIN_WORD.test(name);
}

function looksSecret(value: string): boolean {
	if (UUID.test(value)) return false;
	if (value.length < 32 || /\s/.test(value) || value.includes("://")) return false;
	if (JWT.test(value)) return true;
	if (!OPAQUE.test(value)) return false;

	return !value.includes("/") || /(=|%3D)$/i.test(value);
}

function placeholderFor(name: string, value: string): string {
	const [scheme] = value.split(" ");

	if (/^bearer$/i.test(scheme)) return "Bearer <token>";
	if (/^basic$/i.test(scheme)) return "Basic <credentials>";

	return `<${name.toLowerCase()}>`;
}

export function redactHeaders(headers: RequestHeader[]): RequestHeader[] {
	return headers.map((header) => {
		const name = header.name.toLowerCase();

		if (!SECRET_HEADERS.has(name) && !namesSecret(name) && !looksSecret(header.value ?? "")) {
			return header;
		}

		return { ...header, value: placeholderFor(header.name, header.value ?? "") };
	});
}

export function redactUrl(url: string): string {
	const split = url.indexOf("?");

	if (split === -1) return url;

	const query = url
		.slice(split + 1)
		.split("&")
		.map((pair) => {
			const equals = pair.indexOf("=");

			if (equals === -1) return pair;

			const name = pair.slice(0, equals);
			const value = pair.slice(equals + 1);

			return namesSecret(name) || looksSecret(value) ? `${name}=<${name.toLowerCase()}>` : pair;
		})
		.join("&");

	return `${url.slice(0, split)}?${query}`;
}

function redactValue(key: string, value: unknown): unknown {
	if (typeof value === "string") {
		if (VARIABLE_LINK.test(value)) return value;

		return namesSecret(key) || looksSecret(value) ? HIDDEN : value;
	}

	if (typeof value === "number") return SECRET_NUMBER.test(key) || PIN_WORD.test(key) ? HIDDEN : value;

	if (Array.isArray(value)) return value.map((entry) => redactValue(key, entry));

	if (value && typeof value === "object") {
		return Object.fromEntries(Object.entries(value).map(([name, held]) => [name, redactValue(name, held)]));
	}

	return value;
}

export function redactBody(text: string): string {
	const body = text.trim();

	if (!body) return text;

	try {
		return JSON.stringify(redactValue("", JSON.parse(body)), null, 2);
	} catch {
		return body
			.replace(SECRET_IN_TEXT, (match, prefix: string, value: string) => {
				if (VARIABLE_LINK.test(value.replaceAll('"', ""))) return match;

				return `${prefix}${value.startsWith('"') ? `"${HIDDEN}"` : HIDDEN}`;
			})
			.replace(SECRET_IN_XML, (_match, tag: string) => `${tag}${HIDDEN}`)
			.replace(/\bey[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]+/g, HIDDEN);
	}
}

/** The text exactly as it was, unless something in it had to be hidden. */
export function withoutSecrets(text: string): string {
	const redacted = redactBody(text);

	return redacted.includes(HIDDEN) ? redacted : text;
}
