import type { AnalysisInput, AnalysisOutput } from "./analyze-typescript";
import type { AtlasEdge, AtlasNode, AtlasProject } from "./atlas-graph";
import type { ManifestFile } from "./detect-projects";
import { analyzeProjects } from "./run-analysis";

export interface WorkspaceAnalysis {
	projects: AtlasProject[];
	records: { nodes: AtlasNode[]; edges: AtlasEdge[] };
	warnings: string[];
	/** The analyzers ran and failed: the projects are left as detected, and the scan isn't worth keeping. */
	failed?: boolean;
}

/** The languages with an analyzer, and how deep that analysis goes. */
const ANALYSIS_BY_LANGUAGE: Record<string, AtlasProject["analysis"]> = {
	TypeScript: "calls",
	JavaScript: "calls",
	"C#": "calls",
	Python: "calls",
};
const CONFIG_NAMES = new Set(["tsconfig.json", "jsconfig.json"]);

const basename = (file: string) => file.slice(file.lastIndexOf("/") + 1);
const within = (project: AtlasProject, file: string) => project.dir === "." || file.startsWith(`${project.dir}/`);

/** Each file belongs to the deepest project folder containing it, so a nested app isn't counted in its parent. */
function sourcesByProject(projects: AtlasProject[], sources: { path: string; text: string }[]) {
	const deepestFirst = [...projects].sort((a, b) => b.dir.length - a.dir.length);
	const grouped = new Map<string, { path: string; text: string }[]>();
	for (const source of sources) {
		const owner = deepestFirst.find((project) => within(project, source.path));
		if (owner) grouped.set(owner.id, [...(grouped.get(owner.id) ?? []), source]);
	}
	return grouped;
}

/**
 * Runs the TypeScript analyzer on every JavaScript or TypeScript project and
 * marks only those as analyzed. A failure leaves the projects as they were and
 * says so, rather than reporting a partial result as complete.
 */
export async function analyzeWorkspace(
	projects: AtlasProject[],
	sources: { path: string; text: string }[],
	manifests: ManifestFile[],
	signal?: AbortSignal,
	run: (inputs: AnalysisInput[], signal?: AbortSignal) => Promise<AnalysisOutput[]> = analyzeProjects,
): Promise<WorkspaceAnalysis> {
	const targets = projects.filter((project) => project.language in ANALYSIS_BY_LANGUAGE);
	const grouped = sourcesByProject(projects, sources);
	const configs = new Map(
		manifests.filter((file) => CONFIG_NAMES.has(basename(file.path))).map((file) => [file.path, file.text]),
	);
	const packageJsonOf = (project: AtlasProject) =>
		manifests.find((file) => file.path === (project.dir === "." ? "package.json" : `${project.dir}/package.json`))
			?.text ?? "";

	const inputs = targets.map((project): AnalysisInput => ({
		project,
		sources: grouped.get(project.id) ?? [],
		packageJson: packageJsonOf(project),
		configs,
	}));
	const records = { nodes: [] as AtlasNode[], edges: [] as AtlasEdge[] };
	if (!inputs.length) return { projects, records, warnings: [] };

	try {
		const outputs = await run(inputs, signal);
		for (const output of outputs) {
			records.nodes.push(...output.nodes);
			records.edges.push(...output.edges);
		}
		const analyzed = new Set(targets.map((project) => project.id));
		const unfollowed = new Map(targets.map((project, index) => [project.id, outputs[index]?.unfollowedCalls ?? 0]));
		return {
			projects: projects.map((project) =>
				analyzed.has(project.id)
					? {
							...project,
							analysis: ANALYSIS_BY_LANGUAGE[project.language],
							unfollowedCalls: unfollowed.get(project.id) ?? 0,
						}
					: project,
			),
			records,
			warnings: outputs.flatMap((output) => output.warnings),
		};
	} catch (error) {
		if (signal?.aborted) throw error;
		const reason = error instanceof Error ? error.message : String(error);
		return { projects, records, warnings: [`Screens and components couldn't be analyzed: ${reason}`], failed: true };
	}
}
