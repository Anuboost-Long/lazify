import { useAtomValue } from "jotai";
import { useEffect } from "react";

import { damagedTemplateFilesAtom } from "./atoms";
import { useImportedTemplates } from "./use-imported-templates";

/** The template files left out of the list, read again when the user comes back from fixing one. */
export function useDamagedTemplates() {
	const files = useAtomValue(damagedTemplateFilesAtom);
	const { refreshImportedTemplates } = useImportedTemplates();

	useEffect(() => {
		if (files.length === 0) return;

		const readAgain = () => void refreshImportedTemplates().catch(() => undefined);
		window.addEventListener("focus", readAgain);

		return () => window.removeEventListener("focus", readAgain);
	}, [files, refreshImportedTemplates]);

	return files;
}
