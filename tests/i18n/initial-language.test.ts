// @vitest-environment jsdom
import { expect, it } from "vitest";

it("starts in the saved language, not English, once its words are loaded", async () => {
	localStorage.setItem("lazify-language", "kh");
	const { default: i18n, initialLanguageReady } = await import("@/i18n/i18n");
	await initialLanguageReady;

	expect(i18n.resolvedLanguage).toBe("kh");
});
