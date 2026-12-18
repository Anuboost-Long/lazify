/** Extra command-line arguments and environment a feature adds to a new agent session. */
export interface LaunchExtras {
	args: string[];
	env: Record<string, string>;
}

/** Extras for one fresh swarm lead. It only applies to the agent it names. */
export type LeadExtras = (() => LaunchExtras) & { readonly agentId: string; readonly assistant?: boolean };

type Source = (agentId: string) => LaunchExtras | null;

const sources = new Map<string, Source>();

/** Registers a feature's extras, or removes them with null. They apply to sessions started afterwards. */
export function setLaunchExtras(name: string, source: Source | null) {
	if (source) sources.set(name, source);
	else sources.delete(name);
}

export function launchExtrasFor(agentId: string): LaunchExtras {
	const found = [...sources.values()].flatMap((source) => source(agentId) ?? []);
	return {
		args: found.flatMap((extras) => extras.args),
		env: Object.assign({}, ...found.map((extras) => extras.env)),
	};
}
