import { expect, it } from "vitest";

import { ASSISTANT_BRIEF, assistantBrief } from "@/features/agents/lib/assistant/assistant-brief";

it("is the plain brief when no personality and no name are set", () => {
	expect(assistantBrief({ personality: "", callMe: "" })).toBe(ASSISTANT_BRIEF);
	expect(assistantBrief({ personality: "  \n ", callMe: "   " })).toBe(ASSISTANT_BRIEF);
});

it("adds what to call the user and the style, and keeps every rule of the brief", () => {
	const brief = assistantBrief({ personality: "Relaxed and friendly", callMe: "bro" });
	expect(brief.startsWith(ASSISTANT_BRIEF)).toBe(true);
	expect(brief).toContain('Call the user "bro".');
	expect(brief).toContain("Speak in this style: Relaxed and friendly");
	expect(brief).toContain("every rule above still applies");
});

it("adds only the part that was set, on one line", () => {
	expect(assistantBrief({ personality: "", callMe: "Sam" })).not.toContain("Speak in this style");
	const styleOnly = assistantBrief({ personality: "dry\n\nand short", callMe: "" });
	expect(styleOnly).not.toContain("Call the user");
	expect(styleOnly).toContain("Speak in this style: dry and short");
	expect(styleOnly).not.toContain("\n");
});
