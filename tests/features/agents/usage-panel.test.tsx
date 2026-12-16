// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import "@/i18n/i18n";
import { AgentUsagePanel } from "@/features/agents/components/usage/AgentUsagePanel";
import type { FileSlice } from "@/shared/lib/agents/usage/cache";
import { summarize } from "@/shared/lib/agents/usage/summarize";
import { parseCodexLine } from "@/shared/lib/agents/usage/transcripts";

vi.mock("@chain/sdk", () => ({ desktop: {} }));
afterEach(() => {
	cleanup();
	vi.useRealTimers();
});

const now = Date.parse("2026-12-16T10:00:00Z");
const since = new Date(now - 5000).toISOString();
function fixture(since?: string): FileSlice {
	return {
		size: 0,
		mtimeMs: 0,
		offset: 0,
		daily: {},
		hourly: {},
		hourlyFirst: {},
		lastActivity: null,
		rateLimit: null,
		since,
	};
}
function event(seconds: number, input: number, used: number, pool = "codex", confirmed = true) {
	return JSON.stringify({
		timestamp: new Date(now + seconds * 1000).toISOString(),
		payload: {
			type: "token_count",
			info: {
				// A confirmed opening turn anchors this fixture. Later events exercise deltas.
				last_token_usage:
					confirmed && seconds === -10
						? { input_tokens: input, cached_input_tokens: 40, output_tokens: 20, total_tokens: input + 20 }
						: undefined,
				total_token_usage: {
					input_tokens: input,
					cached_input_tokens: 40,
					output_tokens: 20,
					total_tokens: input + 20,
				},
			},
			rate_limits: {
				limit_id: pool,
				primary: { used_percent: used, window_minutes: 300, resets_at: now / 1000 + 30 },
				secondary: { used_percent: 100, window_minutes: 10080, resets_at: now / 1000 + 120 },
			},
		},
	});
}
function show(slice: FileSlice, session: FileSlice) {
	const agent = summarize({
		agentId: "codex",
		label: "Codex · Work",
		slices: [slice],
		sessionTotals: Object.values(session.daily)[0] ?? null,
		weeklyBudget: null,
		blockBudget: null,
	});
	return render(
		<AgentUsagePanel
			variant="modal"
			report={{ agents: [{ ...agent, accountId: "work" }], generatedAt: new Date(now).toISOString(), since }}
			loading={false}
			onRefresh={vi.fn()}
			onClose={vi.fn()}
			onSetBudget={vi.fn()}
		/>,
	);
}

it("shows cumulative token statistics, correct account limits and expiry in the open modal", () => {
	vi.useFakeTimers();
	vi.setSystemTime(now);
	const slice = fixture(),
		session = fixture(since);
	for (const line of [event(-10, 100, 20), event(-4, 180, 65), event(-3, 180, 65), event(-2, 180, 95, "other-model")]) {
		parseCodexLine(line, slice);
		parseCodexLine(line, session);
	}
	const { container } = show(slice, session);
	for (const [label, value] of [
		["Session", "80"],
		["Today", "200"],
		["7 days", "200"],
		["Work", "160"],
		["Cache reads", "40"],
	]) {
		expect(screen.getByText(label).parentElement?.textContent).toContain(value);
	}
	expect(screen.getByText("35% left")).toBeTruthy();
	expect(screen.getByText("0% left")).toBeTruthy();
	expect(container.querySelector('[style*="width: 0%"]')).toBeTruthy();
	expect(screen.getAllByText(/^Resets /)).toHaveLength(2);
	expect(screen.getByText(/^as of /)).toBeTruthy();
	fireEvent.click(screen.getByRole("button", { name: "Codex · Work" }));
	expect(screen.getByText("35% left")).toBeTruthy();
	act(() => vi.advanceTimersByTime(30000));
	expect(screen.queryByText("35% left")).toBeNull();
	expect(screen.getByText("0% left")).toBeTruthy();
	act(() => vi.advanceTimersByTime(90000));
	expect(screen.queryByText("0% left")).toBeNull();
	expect(screen.getByText("Session")).toBeTruthy();
});

it("does not make up a fresh 100% allowance for an idle account", () => {
	vi.useFakeTimers();
	vi.setSystemTime(now + 6 * 3600000);
	const slice = fixture();
	parseCodexLine(event(-10, 100, 50), slice);
	show(slice, fixture());
	expect(screen.queryByText(/% left/)).toBeNull();
	expect(screen.queryByText(/^Resets /)).toBeNull();
	expect(screen.getByText("Today").parentElement?.textContent).toContain("120");
});

it("does not count an unanchored opening balance in rendered statistics", () => {
	vi.useFakeTimers();
	vi.setSystemTime(now);
	const slice = fixture(),
		session = fixture(since);
	for (const line of [event(-10, 100, 20, "codex", false), event(-4, 180, 65)]) {
		parseCodexLine(line, slice);
		parseCodexLine(line, session);
	}
	show(slice, session);
	for (const label of ["Session", "Today", "7 days"])
		expect(screen.getByText(label).parentElement?.textContent).toContain("80");
	expect(screen.getByText("35% left")).toBeTruthy();
});
