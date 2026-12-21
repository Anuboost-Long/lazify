// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { useState } from "react";
import { expect, it, vi } from "vitest";

import { useRequestQueue } from "@/features/agents/components/assistant/use-request-queue";
import { useVoiceInput } from "@/features/agents/hooks/use-voice-input";

function setup(initiallyBusy: boolean) {
	const deliver = vi.fn(async (_text: string) => "sent" as const);
	const hook = renderHook(() => {
		const [busy, setBusy] = useState(initiallyBusy);
		const queue = useRequestQueue(busy, async (text) => {
			setBusy(true);
			return deliver(text);
		});
		return { ...queue, setBusy };
	});
	return { deliver, hook };
}

it("sends straight away when the assistant is idle", async () => {
	const { deliver, hook } = setup(false);
	await act(async () => void (await hook.result.current.submit("open settings")));
	expect(deliver).toHaveBeenCalledWith("open settings");
	expect(hook.result.current.queue).toEqual([]);
});

it("queues requests made while the assistant is working and sends them in order once it is free", async () => {
	const { deliver, hook } = setup(true);
	await act(async () => {
		expect(await hook.result.current.submit("first")).toBe("sent");
		await hook.result.current.submit("second");
	});
	expect(deliver).not.toHaveBeenCalled();
	expect(hook.result.current.queue.map((request) => request.text)).toEqual(["first", "second"]);

	act(() => hook.result.current.setBusy(false));
	expect(deliver.mock.calls.map(([text]) => text)).toEqual(["first"]);
	expect(hook.result.current.queue.map((request) => request.text)).toEqual(["second"]);

	act(() => hook.result.current.setBusy(false));
	expect(deliver.mock.calls.map(([text]) => text)).toEqual(["first", "second"]);
	expect(hook.result.current.queue).toEqual([]);
});

it("keeps new requests behind ones that are still waiting, even when the assistant looks idle", async () => {
	const { deliver, hook } = setup(true);
	await act(async () => void (await hook.result.current.submit("waiting")));
	act(() => hook.result.current.setBusy(false));
	await act(async () => void (await hook.result.current.submit("later")));
	expect(deliver).toHaveBeenCalledTimes(1);
	expect(hook.result.current.queue.map((request) => request.text)).toEqual(["later"]);
});

it("drops a queued request when it is cancelled, and nothing else", async () => {
	const { deliver, hook } = setup(true);
	await act(async () => {
		await hook.result.current.submit("keep");
		await hook.result.current.submit("cancel me");
	});
	act(() => hook.result.current.cancel(hook.result.current.queue[1].id));
	act(() => hook.result.current.setBusy(false));
	expect(deliver.mock.calls.map(([text]) => text)).toEqual(["keep"]);
});

it("only submits a finished utterance, and keeps a held trailing word instead of losing it", async () => {
	const send = vi.fn(async () => "sent" as const);
	const transcripts = [
		{ text: "Open the settings and", heardSpeech: true, locale: "en-US" },
		{ text: "", heardSpeech: false, locale: "en-US" },
	];
	const { result } = renderHook(() =>
		useVoiceInput({
			recorder: () => ({
				start: vi.fn(async () => undefined),
				stop: vi.fn(async () => transcripts.shift()!),
				cancel: vi.fn(async () => undefined),
			}),
			send,
		}),
	);

	act(() => result.current.press());
	expect(send).not.toHaveBeenCalled();
	await act(async () => result.current.release());
	expect(result.current.state.phase).toBe("idle");
	expect(send).not.toHaveBeenCalled();

	act(() => result.current.press());
	await act(async () => result.current.release());
	expect(result.current.state).toEqual({ phase: "review", text: "Open the settings and" });
	act(() => result.current.confirm());
	expect(send).toHaveBeenCalledWith("Open the settings and");
});
