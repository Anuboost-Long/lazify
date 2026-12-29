import { useCallback, useEffect, useState } from "react";

import path from "@/shared/lib/path";

const EXTENSION = ".dmg";
const MAX_NAME_BYTES = 255;

const withoutExtension = (name: string) =>
	name.toLowerCase().endsWith(EXTENSION) ? name.slice(0, -EXTENSION.length) : name;

function isFileName(name: string) {
	return (
		name !== "" &&
		!name.startsWith(".") &&
		!/[/:\p{Cc}]/u.test(name) &&
		new TextEncoder().encode(name + EXTENSION).length <= MAX_NAME_BYTES
	);
}

/**
 * Where the image goes, and the new name asked for once the first one turns out to be taken.
 * The field stays after that, so it doesn't vanish while a free name is being typed.
 */
export function useDmgName(outputPath: string, paused: boolean) {
	const [newName, setNewName] = useState<string | null>(null);
	const [takenPath, setTakenPath] = useState("");
	const typed = withoutExtension((newName ?? "").trim());
	const badName = newName !== null && !isFileName(typed);
	const target = newName === null ? outputPath : path.join(path.dirname(outputPath), typed + EXTENSION);

	const askForName = useCallback((taken: string) => {
		setTakenPath(taken);
		setNewName((name) => name ?? withoutExtension(path.basename(taken)));
	}, []);

	useEffect(() => {
		if (!target || badName || paused) return;

		let current = true;
		const check = async () => {
			const exists = await globalThis.lazify.dmgExists(target).catch(() => false);
			if (!current) return;
			if (exists) askForName(target);
			else setTakenPath("");
		};

		void check();
		// The file may have been renamed or removed in Finder.
		window.addEventListener("focus", check);

		return () => {
			current = false;
			window.removeEventListener("focus", check);
		};
	}, [askForName, badName, paused, target]);

	return {
		target,
		newName,
		setNewName,
		askForName,
		badName,
		nameTaken: !paused && !badName && target !== "" && takenPath === target,
	};
}
