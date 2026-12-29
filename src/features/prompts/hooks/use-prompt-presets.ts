import { useCallback } from "react";

import type { PromptPreset, PromptPresetInput } from "@/features/prompts/lib/types";

import { useStoredList } from "./use-stored-list";

const readPresets = (): Promise<PromptPreset[]> => globalThis.lazify.listPromptPresets();

export function usePromptPresets() {
	const { items: presets, loading, error, dismissError, refresh, change } = useStoredList(readPresets);

	const create = useCallback(
		(input: PromptPresetInput) => change(() => globalThis.lazify.createPromptPreset(input)),
		[change],
	);

	const update = useCallback(
		(id: string, input: PromptPresetInput) => change(() => globalThis.lazify.updatePromptPreset(id, input)),
		[change],
	);

	const remove = useCallback((id: string) => change(() => globalThis.lazify.deletePromptPreset(id)), [change]);

	return { presets, loading, error, dismissError, refresh, create, update, remove };
}
