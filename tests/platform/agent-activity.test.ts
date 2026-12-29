import { expect, it, vi } from "vitest";

const watchAgentActivity = vi.fn();

vi.mock("@chain/sdk", () => ({ desktop: {} }));
vi.mock("@/shared/lib/diagnostics/logger", () => ({ logError: vi.fn() }));
vi.mock("@/shared/lib/agents/agent-activity-watcher", () => ({ watchAgentActivity }));

it("watches again for the next listener when the first watch couldn't start", async () => {
	watchAgentActivity.mockRejectedValueOnce(new Error("accounts could not be read")).mockResolvedValue(() => undefined);
	const { onAgentActivity } = await import("@/platform/agents");

	onAgentActivity(() => undefined);
	await new Promise((resolve) => setTimeout(resolve, 0));
	onAgentActivity(() => undefined);

	expect(watchAgentActivity).toHaveBeenCalledTimes(2);
});
