import { expect, it } from "vitest";

import { effectChain, startDelay } from "@/features/agents/lib/assistant/say/voice-output";

it("holds a short first sentence until the long next one is nearly ready", () => {
	const delay = startDelay(72, 0.855, 0.609);
	expect(delay).toBeGreaterThan(2);
	expect(delay).toBeLessThan(3);
});

it("starts at once when the first sentence outlasts the rest of the generation", () => {
	expect(startDelay(77, 2.141, 1.308)).toBe(0);
});

it("starts at once for a reply of one sentence", () => {
	expect(startDelay(5, 0.852, 0.689)).toBe(0);
});

it("never waits longer than the audio still to come", () => {
	expect(startDelay(72, 0.855, 60)).toBeCloseTo(72 * 0.07 - 0.855);
});

function fakeContext() {
	const nodes: { kind: string; connect: (to: unknown) => unknown; [param: string]: unknown }[] = [];
	const make = (kind: string, ...params: string[]) => {
		const node = {
			kind,
			connect: (to: unknown) => to,
			...Object.fromEntries(params.map((param) => [param, { value: 0 }])),
		};
		nodes.push(node);
		return node;
	};
	const context = {
		createGain: () => make("gain", "gain"),
		createBiquadFilter: () => make("filter", "frequency", "gain", "Q"),
		createDelay: () => make("delay", "delayTime"),
		createWaveShaper: () => make("shaper"),
		createDynamicsCompressor: () => make("limiter", "threshold", "knee", "ratio", "attack", "release"),
	};
	return { context: context as unknown as BaseAudioContext, nodes };
}

it("builds nothing but a level and a limiter for an empty effect", () => {
	const { context, nodes } = fakeContext();
	effectChain(context, {}, {} as AudioNode);
	expect(nodes.map((node) => node.kind)).toEqual(["gain", "gain", "limiter"]);
});

it("builds one filter per band and two delay taps at the ring delay and twice it", () => {
	const { context, nodes } = fakeContext();
	effectChain(
		context,
		{ eq: [{ type: "peaking", hz: 900, db: 3, q: 0.9 }], ring: { delayMs: 2, mix: 0.5 }, drive: 0.2, levelDb: -6 },
		{} as AudioNode,
	);
	const kinds = nodes.map((node) => node.kind);
	expect(kinds.filter((kind) => kind === "filter")).toHaveLength(1);
	expect(kinds).toContain("shaper");
	const delays = nodes
		.filter((node) => node.kind === "delay")
		.map((node) => (node.delayTime as { value: number }).value);
	expect(delays).toEqual([0.002, 0.004]);
	const filter = nodes.find((node) => node.kind === "filter")!;
	expect(filter).toMatchObject({ frequency: { value: 900 }, gain: { value: 3 }, Q: { value: 0.9 } });
});
