import { useEffect, useState } from "react";

export interface GitSummary {
	isGitRepo: boolean;
	branch: string | null;
	changedFiles: number;
}

/** The active project's branch and changed-file count, asked again whenever the app regains focus. */
export function useGitSummary(projectPath: string | null, enabled: boolean) {
	const [summary, setSummary] = useState<GitSummary | null>();

	useEffect(() => {
		if (!projectPath || !enabled) {
			setSummary(null);
			return;
		}

		setSummary(undefined);
		let current = true;
		let latest = 0;

		const refresh = async () => {
			latest += 1;
			const asked = latest;

			try {
				const status = await globalThis.lazify.getProjectGitStatus(projectPath);
				if (!current || asked !== latest) return;

				setSummary({
					isGitRepo: status.isGitRepo,
					branch: status.branch,
					changedFiles: status.entries.length,
				});
			} catch {
				if (current && asked === latest) setSummary(null);
			}
		};

		void refresh();
		globalThis.addEventListener("focus", refresh);

		return () => {
			current = false;
			globalThis.removeEventListener("focus", refresh);
		};
	}, [projectPath, enabled]);

	return summary;
}
