// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import "@/i18n/i18n";
import { AgentUsagePanel } from "@/features/agents/components/usage/AgentUsagePanel";
import { useAgentUsage } from "@/features/agents/hooks/use-agent-usage";
import { rateLimitWindow, toRateLimit } from "@/shared/lib/agents/rate-limit";
import { summarize } from "@/shared/lib/agents/usage/summarize";
import { emptyTotals } from "@/shared/lib/agents/usage/totals";
import type { AgentUsageReport, AgentUsageSummary } from "@/shared/types/agents";

import { pickOption } from "../../shared/ui/form/pick-option";

vi.mock("@chain/sdk", () => ({ desktop: {} }));
afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

const accounts = [
	{ id: "work", label: "Work · East" },
	{ id: "personal", label: "Personal" },
];
const now = new Date().toISOString();
function row(agentId: string, accountId: string | undefined, total: number, used?: number): AgentUsageSummary {
	const label = accounts.find((a) => a.id === accountId)?.label ?? "Default";
	const tokens = { ...emptyTotals(), total, input: total };
	return {
		...summarize({
			agentId,
			label: `${agentId === "claude" ? "Claude" : "Codex"} · ${label}`,
			slices: [],
			storedDaily: total ? { [now.slice(0, 10)]: tokens } : {},
			sessionTotals: tokens,
			weeklyBudget: null,
			blockBudget: null,
			liveRateLimit: toRateLimit([rateLimitWindow(used, 300, null)], {
				source: "reported",
				observedAt: now,
				planType: null,
			}),
		}),
		accountId,
	};
}
function report(agents: AgentUsageSummary[]): AgentUsageReport {
	return { agents, generatedAt: now, since: null };
}
const initial = report([
	row("codex", undefined, 111, 12),
	row("codex", "work", 222, 23),
	row("codex", "personal", 333, 34),
	row("claude", undefined, 0),
	row("claude", "work", 444),
	row("claude", "personal", 0),
]);

function Harness({ variant }: { variant: "modal" | "rail" }) {
	const usage = useAgentUsage(true);
	return (
		<AgentUsagePanel
			variant={variant}
			report={usage.report}
			loading={usage.loading}
			onRefresh={usage.refresh}
			onSetBudget={usage.setBudget}
			onClose={() => {}}
		/>
	);
}
const selector = () => screen.getByRole("combobox", { name: "Account" }) as HTMLButtonElement;
const choose = (value: string) => pickOption(selector(), value);

it.each(["modal", "rail"] as const)(
	"isolates profiles across details, manual and activity refreshes in the %s",
	async (variant) => {
		const setActiveAgentAccount = vi.fn();
		const setAgentBudget = vi.fn();
		const getAgentUsage = vi
			.fn()
			.mockResolvedValueOnce(initial)
			.mockResolvedValueOnce(
				report(
					[...initial.agents]
						.reverse()
						.map((a) => (a.accountId === "personal" && a.agentId === "codex" ? row("codex", "personal", 555, 45) : a)),
				),
			)
			.mockResolvedValueOnce(
				report([row("codex", "work", 666, 56), row("codex", "personal", 777, 67), row("codex", undefined, 888, 78)]),
			)
			.mockResolvedValue(initial);
		let notify!: (event: { agentId: string }) => void;
		vi.stubGlobal("lazify", {
			listAgentAccounts: async () => ({ accounts, activeId: "work" }),
			setActiveAgentAccount,
			setAgentBudget,
			getAgentUsage,
			onAgentActivity: (fn: typeof notify) => {
				notify = fn;
				return () => {};
			},
		});
		render(<Harness variant={variant} />);
		await waitFor(() => expect(selector().value).toBe("work"));
		expect(screen.getByText("222 tokens · all time")).toBeTruthy();
		expect(screen.getByText("444 tokens · all time")).toBeTruthy();
		expect(screen.getByText("77% left")).toBeTruthy();
		expect(screen.queryByText("88% left")).toBeNull();
		fireEvent.click(screen.getByRole("button", { name: "Codex · Work · East" }));
		expect(screen.getByText("222 all time")).toBeTruthy();
		choose("personal");
		expect(screen.queryByText("222 all time")).toBeNull();
		expect(screen.queryByRole("button", { name: /Claude/ })).toBeNull();
		expect(screen.getByText("66% left")).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "Codex · Personal" }));
		fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
		await screen.findByText("555 all time");
		expect(selector().value).toBe("personal");
		expect(screen.getByText("55% left")).toBeTruthy();
		await act(async () => notify({ agentId: "codex" }));
		expect(screen.getByText("777 all time")).toBeTruthy();
		expect(screen.getByText("33% left")).toBeTruthy();
		choose("default");
		expect(screen.getByText("888 tokens · all time")).toBeTruthy();
		expect(screen.queryByText("33% left")).toBeNull();
		choose("work");
		expect(screen.getByText("666 tokens · all time")).toBeTruthy();
		expect(screen.getByText("444 tokens · all time")).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "Set weekly budget" }));
		fireEvent.change(screen.getByRole("textbox"), { target: { value: "2" } });
		fireEvent.click(screen.getByRole("button", { name: "Save" }));
		await waitFor(() => expect(setAgentBudget).toHaveBeenCalledWith("claude:work", 2000000));
		expect(selector().value).toBe("work");
		expect(setActiveAgentAccount).not.toHaveBeenCalled();
	},
);

it("shows a profile with only limits, an empty profile, and falls back when it disappears", async () => {
	vi.stubGlobal("lazify", { listAgentAccounts: async () => ({ accounts, activeId: "personal" }) });
	const props = { loading: false, onRefresh: vi.fn(), onSetBudget: vi.fn(), onClose: vi.fn() };
	const fallback = row("codex", undefined, 111, 12);
	const { rerender } = render(
		<AgentUsagePanel
			{...props}
			report={report([fallback, row("codex", "personal", 0, 77), row("claude", "work", 0)])}
		/>,
	);
	await screen.findByText("23% left");
	expect(screen.queryByText("88% left")).toBeNull();
	choose("work");
	expect(screen.getByText(/No local usage data/)).toBeTruthy();
	expect(screen.queryByText(/% left/)).toBeNull();
	rerender(<AgentUsagePanel {...props} report={report([fallback])} />);
	expect(screen.queryByRole("combobox")).toBeNull();
	expect(screen.getByText("88% left")).toBeTruthy();
});

it("labels unassigned legacy dates separately and switches scoped archive rows with the profile", async () => {
	vi.stubGlobal("lazify", { listAgentAccounts: async () => ({ accounts, activeId: "work" }) });
	const legacyOnly = [
		{ agentId: "claude", accountId: null, days: [{ date: "2024-01-01", total: 999, overlap: true }] },
		{ agentId: "codex", accountId: "work", days: [{ date: "2024-01-02", total: 888 }] },
		{ agentId: "codex", accountId: "default", days: [{ date: "2024-01-03", total: 777 }] },
	];
	render(
		<AgentUsagePanel
			report={{ ...initial, legacyOnly }}
			loading={false}
			onRefresh={vi.fn()}
			onSetBudget={vi.fn()}
			onClose={vi.fn()}
		/>,
	);
	fireEvent.click(await screen.findByText("Legacy history"));
	expect(screen.getByText(/excluded from corrected totals/)).toBeTruthy();
	expect(screen.getByText(/Recovery may be partial/)).toBeTruthy();
	expect(screen.getByText("Overlapping day").closest("div")?.textContent).toContain("999 tokens");
	expect(screen.getByText(/Claude · Account unknown/)).toBeTruthy();
	expect(screen.getByText("888 tokens")).toBeTruthy();
	expect(screen.queryByText("777 tokens")).toBeNull();
	expect(screen.getByText("222 tokens · all time")).toBeTruthy();
	choose("default");
	expect(screen.getByText("777 tokens")).toBeTruthy();
	expect(screen.queryByText("888 tokens")).toBeNull();
	expect(screen.getByText("111 tokens · all time")).toBeTruthy();
});

it("keeps corrected totals separate from same-day legacy readings across switches and a fresh mount", async () => {
	const date = now.slice(0, 10);
	const history = (accountId: string | null, total: number) => ({
		agentId: "codex",
		accountId,
		days: [{ date, total, overlap: true }],
	});
	const snapshot = {
		...initial,
		legacyOnly: [history("work", 901), history("personal", 902), history(null, 903)],
	};
	const getAgentUsage = vi.fn(async () => structuredClone(snapshot));
	const listAgentAccounts = vi.fn(async () => ({ accounts, activeId: "work" }));
	vi.stubGlobal("lazify", { getAgentUsage, listAgentAccounts, onAgentActivity: () => () => {} });

	function verify(id: "work" | "personal") {
		const work = id === "work";
		expect(selector().value).toBe(id);
		const totals = screen.getAllByText(/tokens · all time$/).map((el) => el.textContent);
		expect(totals).toEqual(work ? ["222 tokens · all time", "444 tokens · all time"] : ["333 tokens · all time"]);
		expect(screen.getAllByText(/% left$/).map((el) => el.textContent)).toEqual([work ? "77% left" : "66% left"]);
		const summary = screen.getByText("Legacy history");
		const details = summary.closest("details")!;
		if (!details.open) fireEvent.click(summary);
		expect(details.open).toBe(true);
		const archive = within(details);
		expect(
			archive.getByText(
				/may overlap or be inflated.*Recovery may be partial.*excluded from corrected totals, charts and budgets.*Do not add them together/,
			),
		).toBeTruthy();
		expect(archive.getAllByRole("heading")).toHaveLength(2);
		for (const [label, total] of [
			[work ? "Work · East" : "Personal", work ? 901 : 902],
			["Account unknown", 903],
		] as const) {
			const section = archive.getByRole("heading", { name: "Codex · " + label }).closest("section")!;
			const entry = within(section).getByText("Overlapping day").closest("div")!;
			expect(entry.textContent).toContain(date);
			expect(within(entry).getByText(total + " tokens")).toBeTruthy();
		}
		expect(screen.queryByText((work ? 902 : 901) + " tokens")).toBeNull();
	}

	const first = render(<Harness variant="modal" />);
	await screen.findByRole("combobox");
	verify("work");
	choose("personal");
	verify("personal");
	first.unmount();

	render(<Harness variant="modal" />);
	await screen.findByRole("combobox");
	expect(getAgentUsage).toHaveBeenCalledTimes(2);
	expect(listAgentAccounts).toHaveBeenCalledTimes(2);
	verify("work");
	choose("personal");
	verify("personal");
});

it("shows estimate and persistence warnings only for the affected profile even without a confirmed turn", async () => {
	vi.stubGlobal("lazify", { listAgentAccounts: async () => ({ accounts, activeId: "work" }) });
	render(
		<AgentUsagePanel
			report={report([
				{ ...row("codex", "work", 0), uncertain: true, persistence: "recovery" },
				{ ...row("codex", "personal", 18), persistence: "volatile" },
				row("codex", undefined, 111),
			])}
			loading={false}
			onRefresh={vi.fn()}
			onSetBudget={vi.fn()}
			onClose={vi.fn()}
		/>,
	);
	await screen.findByText(/Usage is estimated/);
	expect(screen.getByText(/Using separate recovery history/)).toBeTruthy();
	expect(screen.queryByText(/could not be saved/)).toBeNull();
	choose("personal");
	expect(screen.getByText(/could not be saved/)).toBeTruthy();
	expect(screen.queryByText(/Usage is estimated|Using separate recovery history/)).toBeNull();
	choose("default");
	expect(screen.queryByText(/could not be saved|Usage is estimated|Using separate recovery history/)).toBeNull();
});
