import { afterEach, expect, it } from "vitest";

import {
	answerApproval,
	pendingApprovals,
	requestAssistantApproval,
	setProjectAllowed,
} from "@/features/agents/lib/swarm/swarm-approval";

const request = { kind: "app", projectPath: "/demo", projectName: "demo", message: "Send a task" } as const;

afterEach(() => {
	setProjectAllowed("/demo", false);
	for (const { id } of pendingApprovals()) answerApproval(id, "declined");
});

it("approves an assistant leader without asking", async () => {
	await expect(requestAssistantApproval({ assistant: true }, request)).resolves.toBe("approved");
	expect(pendingApprovals()).toHaveLength(0);
});

it("still asks for any other leader", async () => {
	const answer = requestAssistantApproval({}, request);
	expect(pendingApprovals()).toHaveLength(1);
	answerApproval(pendingApprovals()[0].id, "declined");
	await expect(answer).resolves.toBe("declined");
});
