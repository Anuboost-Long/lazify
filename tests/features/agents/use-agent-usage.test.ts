// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { useAgentUsage } from "@/features/agents/hooks/use-agent-usage";

afterEach(() => vi.unstubAllGlobals());

it("refreshes every account for the active provider and preserves other providers", async () => {
	const claude = { agentId: "claude", label: "Claude" };
	const codex = { agentId: "codex", label: "Default" };
	const work = { agentId: "codex", accountId: "work", label: "Work" };
	const updated = { ...work, label: "Work updated" };
	const getAgentUsage = vi
		.fn()
		.mockResolvedValueOnce({ agents: [claude, codex, work] })
		.mockResolvedValueOnce({ agents: [codex, updated] });
	let notify!: (event: { agentId: string }) => void;
	vi.stubGlobal("lazify", {
		getAgentUsage,
		onAgentActivity: (callback: typeof notify) => {
			notify = callback;
			return () => {};
		},
	});

	const { result, unmount } = renderHook(() => useAgentUsage(true));
	await waitFor(() => expect(result.current.report?.agents).toEqual([claude, codex, work]));
	await act(async () => notify({ agentId: "codex" }));
	expect(result.current.report?.agents).toEqual([claude, codex, updated]);
	unmount();
});

it("keeps Claude history accessible with only a Codex tab open", async () => {
	const getAgentUsage = vi.fn(async () => ({ agents: [{ agentId: "claude" }, { agentId: "codex" }] }));
	vi.stubGlobal("lazify", { getAgentUsage, onAgentActivity: () => () => {} });
	const { result, unmount } = renderHook(() => useAgentUsage(true, ["codex"]));
	await waitFor(() => expect(result.current.report?.agents.map((agent) => agent.agentId)).toEqual(["codex", "claude"]));
	expect(getAgentUsage).toHaveBeenCalledWith(expect.any(String));
	unmount();
});

it("refreshes legacy history for only the affected provider and removes newly corrected dates", async () => {
	const claude = { agentId: "claude", accountId: null, days: [{ date: "2024-01-02", total: 40 }] };
	const codex = { agentId: "codex", accountId: null, days: [{ date: "2024-01-03", total: 70 }] };
	const getAgentUsage = vi
		.fn()
		.mockResolvedValueOnce({ agents: [], legacyOnly: [claude, codex] })
		.mockResolvedValueOnce({ agents: [] });
	let notify!: (event: { agentId: string }) => void;
	vi.stubGlobal("lazify", {
		getAgentUsage,
		onAgentActivity: (fn: typeof notify) => {
			notify = fn;
			return () => {};
		},
	});
	const { result, unmount } = renderHook(() => useAgentUsage(true));
	await waitFor(() => expect(result.current.report?.legacyOnly).toEqual([claude, codex]));
	await act(async () => notify({ agentId: "claude" }));
	expect(result.current.report?.legacyOnly).toEqual([codex]);
	unmount();
});
