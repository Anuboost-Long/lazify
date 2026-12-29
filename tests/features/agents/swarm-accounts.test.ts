import { describe, expect, it } from "vitest";

import { resolveAccount, type SwarmAccount } from "@/features/agents/lib/swarm/swarm-accounts";
import { Refusal, type SwarmHost } from "@/features/agents/lib/swarm/swarm-tools";

const ACCOUNTS: SwarmAccount[] = [
	{ id: "default", label: "Default", signIn: { claude: "signed_in", codex: "signed_out" } },
	{ id: "ccpg", label: "CCPG", active: true, signIn: { claude: "signed_out", codex: "signed_in" } },
	{ id: "infinity", label: "Infinity", signIn: { claude: "unknown", codex: "signed_out" } },
];

const hostWith = (accounts?: SwarmAccount[]) =>
	({ ...(accounts ? { accounts: async () => accounts } : {}) }) as unknown as SwarmHost;

const refusalOf = async (promise: Promise<unknown>) => {
	const error = await promise.then(
		() => null,
		(thrown: unknown) => thrown,
	);
	expect(error).toBeInstanceOf(Refusal);
	return error as Refusal;
};

describe("resolveAccount", () => {
	const host = hostWith(ACCOUNTS);

	it("matches an id or a name, ignoring case", async () => {
		expect((await resolveAccount(host, "claude", "DEFAULT"))?.id).toBe("default");
		expect((await resolveAccount(host, "codex", "ccPG"))?.id).toBe("ccpg");
	});

	it("checks the active account when none is named", async () => {
		expect((await resolveAccount(host, "codex"))?.id).toBe("ccpg");

		const refusal = await refusalOf(resolveAccount(host, "claude", undefined, "/w/demo"));
		expect(refusal.message).toMatch(/CCPG/);
		expect(refusal.message).toMatch(/Default/);
		expect(refusal.projectPath).toBe("/w/demo");
	});

	it("names only the accounts signed in for that agent when refusing a signed-out one", async () => {
		const claudeOnly: SwarmAccount = {
			id: "solo",
			label: "Solo",
			signIn: { claude: "signed_in", codex: "signed_out" },
		};
		const { message } = await refusalOf(resolveAccount(hostWith([...ACCOUNTS, claudeOnly]), "codex", "default"));
		expect(message).not.toMatch(/Solo/);

		expect(message).toMatch(/CCPG/);
		expect(message).not.toMatch(/Infinity/);
	});

	it("allows an account whose sign-in can't be told", async () => {
		expect((await resolveAccount(host, "claude", "infinity"))?.id).toBe("infinity");
		expect((await resolveAccount(host, "custom-thing", "ccpg"))?.id).toBe("ccpg");
		expect((await resolveAccount(hostWith([{ id: "old", label: "Old" }]), "claude", "old"))?.id).toBe("old");
	});

	it("leaves the choice open for a host with no accounts or no active one", async () => {
		expect(await resolveAccount(hostWith(), "claude")).toBeUndefined();
		expect(await resolveAccount(hostWith([{ id: "a", label: "A" }]), "claude")).toBeUndefined();
	});

	it("refuses a name it doesn't know and lists the choices", async () => {
		const { message } = await refusalOf(resolveAccount(host, "claude", "nobody"));

		expect(message).toMatch(/"nobody"/);
		expect(message).toMatch(/CCPG|Infinity|Default/);
	});
});
