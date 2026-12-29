import { useEffect, useState } from "react";

import { isProjectName } from "@/features/init/lib/project-name";

/** Whether the workspace directory already holds something with this name. Create checks again itself. */
export function useNameTaken(directory: string, name: string) {
	const [taken, setTaken] = useState({ directory: "", name: "" });

	useEffect(() => {
		if (!directory.trim() || !isProjectName(name)) return;

		let current = true;
		const check = async () => {
			const exists = await globalThis.lazify.projectFolderExists(directory.trim(), name.trim()).catch(() => false);
			if (current) setTaken(exists ? { directory, name } : { directory: "", name: "" });
		};

		void check();
		// The folder may have been renamed or removed in another app.
		window.addEventListener("focus", check);

		return () => {
			current = false;
			window.removeEventListener("focus", check);
		};
	}, [directory, name]);

	return taken.name !== "" && taken.directory === directory && taken.name === name;
}
