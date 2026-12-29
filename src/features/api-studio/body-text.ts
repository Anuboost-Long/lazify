import type { FormEntry } from "./types";

function parsed(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return undefined;
	}
}

const JSON_TOKEN = /"[^"\\]*(?:\\.[^"\\]*)*"|[{}[\],:]|[^\s{}[\],:"]+/g;

/** Laid out from the text itself: a parsed number loses the digits JavaScript cannot hold. */
export function formattedJson(text: string): string {
	if (!text.trim()) return "";
	if (parsed(text) === undefined) return text;

	let depth = 0;
	let previous = "";
	let laidOut = "";
	const newLine = () => `\n${"  ".repeat(depth)}`;

	for (const [token] of text.matchAll(JSON_TOKEN)) {
		const closes = token === "}" || token === "]";
		const opened = previous === "{" || previous === "[";

		if (closes) depth -= 1;
		if (closes ? !opened : opened || previous === ",") laidOut += newLine();
		if (token === "{" || token === "[") depth += 1;

		if (token === ":") laidOut += ": ";
		else laidOut += token.startsWith('"') ? JSON.stringify(JSON.parse(token)) : token;

		previous = token;
	}

	return laidOut;
}

export function isValidJson(text: string): boolean {
	return !text.trim() || parsed(text) !== undefined;
}

export function entriesFromJson(text: string): FormEntry[] {
	const value = parsed(text);

	if (!value || typeof value !== "object" || Array.isArray(value)) return [];

	return Object.entries(value).map(([name, fieldValue]) => ({
		name,
		value:
			fieldValue !== null && typeof fieldValue === "object" ? JSON.stringify(fieldValue) : String(fieldValue ?? ""),
	}));
}
