import type { AttributeUse } from "./csharp-syntax";

export interface RouteUse {
	/** `GET`, `POST`…, or `ANY` for a bare `[Route]` that accepts every verb. */
	verb: string;
	/** As written; null for `[HttpGet]` with no template. */
	template: string | null;
	line: number;
}

const HTTP_VERBS: Record<string, string> = {
	HttpGet: "GET",
	HttpPost: "POST",
	HttpPut: "PUT",
	HttpPatch: "PATCH",
	HttpDelete: "DELETE",
	HttpHead: "HEAD",
	HttpOptions: "OPTIONS",
};

/** The routes a method declares: one per `[HttpX]`, or an `ANY` route when only `[Route]` is present. */
export function methodRoutes(attributes: AttributeUse[]): RouteUse[] {
	const verbs = attributes.flatMap((attribute) => {
		const verb = HTTP_VERBS[attribute.name];
		return verb ? [{ verb, template: attribute.args[0] ?? null, line: attribute.line }] : [];
	});
	if (verbs.length) return verbs;
	return attributes
		.filter((attribute) => attribute.name === "Route")
		.map((attribute) => ({ verb: "ANY", template: attribute.args[0] ?? null, line: attribute.line }));
}

/** The templates of a controller's `[Route]` attributes, each with the line it is on. */
export function classRoutes(attributes: AttributeUse[]) {
	return attributes
		.filter((attribute) => attribute.name === "Route")
		.map((attribute) => ({ template: attribute.args[0] ?? "", line: attribute.line }));
}

/** `[controller]` is the class name without `Controller`; `[action]` is the method (or its `[ActionName]`). */
export function withTokens(template: string, controller: string, action: string) {
	return template.replaceAll(/\[controller\]/gi, controller).replaceAll(/\[action\]/gi, action);
}

/** A leading slash, single slashes between parts, none at the end. The case and any `{id:int}` constraint stay as written. */
function tidy(path: string) {
	const parts = path.split("/").filter(Boolean);
	return `/${parts.join("/")}`;
}

/**
 * The path a method answers: its template under the controller's, or alone when
 * the template starts with `/` or `~/`. A bare `[HttpGet]` answers the controller's own path.
 */
export function joinRoute(prefix: string, template: string | null) {
	if (template === null) return tidy(prefix);
	if (template.startsWith("/") || template.startsWith("~/")) return tidy(template.replace(/^~?\//, ""));
	return tidy(`${prefix}/${template}`);
}
