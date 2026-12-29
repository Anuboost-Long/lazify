/** A `ChainError` is a plain object, not an `Error`, so `instanceof Error` would lose its reason. */
export function errorMessage(error: unknown, fallback = String(error)): string {
	const message = (error as { message?: unknown } | null | undefined)?.message;

	return typeof message === "string" && message ? message : fallback;
}
