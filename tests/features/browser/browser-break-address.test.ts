import { describe, expect, it } from "vitest";

import { resolveBrowserInput } from "@/features/browser/lib/browser-url";

describe("addresses that are not plain Latin", () => {
	it("opens a domain in another script instead of searching for it", () => {
		expect(resolveBrowserInput("münchen.de")).toBe("https://xn--mnchen-3ya.de/");
		expect(resolveBrowserInput("пример.рф/путь")).toBe("https://xn--e1afmkfd.xn--p1ai/%D0%BF%D1%83%D1%82%D1%8C");
		expect(resolveBrowserInput("例え.テスト")).toMatch(/^https:\/\/xn--/);
	});

	it("opens a domain already written in its encoded form", () => {
		expect(resolveBrowserInput("xn--e1afmkfd.xn--p1ai")).toBe("https://xn--e1afmkfd.xn--p1ai");
	});

	it("still searches for words in another script", () => {
		expect(resolveBrowserInput("ភាសាខ្មែរ")).toContain("duckduckgo.com");
		expect(resolveBrowserInput("時間:30")).toContain("duckduckgo.com");
	});
});

describe("addresses that cannot be loaded", () => {
	it.each(["localhost:99999", "example.com:70000", "999.999.999.999"])("searches for %s", (input) => {
		expect(resolveBrowserInput(input)).toContain("duckduckgo.com");
	});

	it("searches for half an emoji instead of throwing", () => {
		expect(resolveBrowserInput("smile \ud83d")).toContain("duckduckgo.com");
	});

	it("encodes control characters, which would reach an agent's terminal", () => {
		expect(resolveBrowserInput("example.com/\u001b[2J")).toBe("https://example.com/%1B[2J");
	});

	it("copes with a huge address", () => {
		expect(resolveBrowserInput(`example.com/${"a".repeat(2_000_000)}`)).toHaveLength(2_000_020);
	});
});

describe("which scheme a bare host gets", () => {
	it("loads this machine over http however it is capitalised", () => {
		expect(resolveBrowserInput("LocalHost:3000")).toBe("http://LocalHost:3000");
	});

	it("keeps https for a public domain whose name starts like a private address", () => {
		expect(resolveBrowserInput("10.example.com")).toBe("https://10.example.com");
	});
});
