import { expect, it } from "vitest";

import { sha256Hex } from "@/shared/lib/agents/sha256";

it("hashes like SHA-256", () => {
	expect(sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
	expect(sha256Hex("")).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
	expect(sha256Hex("a".repeat(100))).toBe("2816597888e4a0d3a36b82b83316ab32680eb8f00f8cd3b904d681246d285a0e");
});

it("gives the Keychain suffix of a real account folder", () => {
	expect(
		sha256Hex("/Users/anuboost/Library/Application Support/dev.chain.lazify-chain/app/agent-accounts/amn/claude").slice(
			0,
			8,
		),
	).toBe("6dd88362");
});
