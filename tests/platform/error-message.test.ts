import { expect, it, vi } from "vitest";

import { errorMessage } from "@/platform/error-message";
import { stageFiles } from "@/shared/lib/git/git-actions";

const chainError = { code: "UNKNOWN", message: "git couldn't be started" };

vi.mock("@/platform/exec", () => ({ execFile: () => Promise.reject(chainError) }));

it("reads the reason out of a Chain error, which is a plain object", () => {
	expect(errorMessage(chainError, "Something failed.")).toBe("git couldn't be started");
	expect(errorMessage(new Error("disk is full"), "Something failed.")).toBe("disk is full");
});

it("falls back when there is no reason to read", () => {
	expect(errorMessage(null, "Something failed.")).toBe("Something failed.");
	expect(errorMessage({ code: "UNKNOWN", message: "" }, "Something failed.")).toBe("Something failed.");
	expect(errorMessage("plain text")).toBe("plain text");
});

it("says why git couldn't start instead of a generic failure", async () => {
	expect(await stageFiles("/work/a", ["a.ts"])).toEqual({ success: false, message: "git couldn't be started" });
});
