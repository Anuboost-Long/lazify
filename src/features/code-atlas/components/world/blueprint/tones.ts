import { createContext } from "react";

import type { AssetKey } from "../../../lib/blueprint-model";

/**
 * One colour per kind of thing, shared by the pad's edge, the artifact's top piece and the
 * label, so a kind reads the same everywhere. The five district hues come from the asset kit
 * (services mint, controllers blue, API cyan, UI violet, data coral; domain and core are gold); the rest fill in around them.
 * Colour is never the only cue: every pad also has its own silhouette and a label.
 */
export const TONES: Record<AssetKey, string> = {
	core: "#ffb344",
	dock: "#53a0ff",
	component: "#c678ff",
	service: "#38ffb0",
	imports: "#94a3b8",
	data: "#ff6f61",
	gateway: "#42e8ff",
	output: "#f9a8d4",
	types: "#bfd4ff",
	constants: "#cbb98a",
	state: "#a3e635",
	hooks: "#f472b6",
	effects: "#e2e8f0",
	function: "#818cf8",
	tests: "#86efac",
	slab: "#94a3b8",
};

export const ToneContext = createContext(TONES.core);

const channels = (hex: string) => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));

/** `amount` of `to` mixed into `from`, both `#rrggbb`. */
export function blend(from: string, to: string, amount: number) {
	const [a, b] = [channels(from), channels(to)];
	return `#${a
		.map((value, at) =>
			Math.round(value + (b[at] - value) * amount)
				.toString(16)
				.padStart(2, "0"),
		)
		.join("")}`;
}
