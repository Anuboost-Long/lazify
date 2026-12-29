import { useAtom, useSetAtom } from "jotai";
import { useCallback } from "react";

import type { ProjectTreeNode } from "@/shared/types/lazify";

import {
	damagedTemplateFilesAtom,
	importedTemplateOptionsAtom,
	selectedImportedTemplateAtom,
	selectedImportedTemplateIdAtom,
} from "./atoms";

/** Counts selections, so a template that loads late can't replace one picked after it. */
let picks = 0;

export function useImportedTemplates() {
	const [selectedImportedTemplateId, setSelectedImportedTemplateId] = useAtom(selectedImportedTemplateIdAtom);
	const [selectedImportedTemplate, setSelectedImportedTemplate] = useAtom(selectedImportedTemplateAtom);
	const setImportedTemplateOptions = useSetAtom(importedTemplateOptionsAtom);
	const setDamagedTemplateFiles = useSetAtom(damagedTemplateFilesAtom);

	const refreshImportedTemplates = useCallback(async () => {
		const pick = picks;
		const [templates, damagedFiles] = await Promise.all([
			globalThis.lazify.listImportedTemplates(),
			globalThis.lazify.listDamagedTemplates(),
		]);
		setImportedTemplateOptions(templates);
		setDamagedTemplateFiles(damagedFiles);

		if (templates.length === 0) {
			setSelectedImportedTemplateId("");
			setSelectedImportedTemplate(null);
			return templates;
		}

		if (pick !== picks) return templates;

		if (!selectedImportedTemplateId) {
			setSelectedImportedTemplate(null);
			return templates;
		}

		const resolvedId = templates.some((template) => template.id === selectedImportedTemplateId)
			? selectedImportedTemplateId
			: "";

		if (!resolvedId) {
			setSelectedImportedTemplateId("");
			setSelectedImportedTemplate(null);
			return templates;
		}

		const detail = await globalThis.lazify.getImportedTemplate(resolvedId);
		if (pick !== picks) return templates;

		setSelectedImportedTemplateId(resolvedId);
		setSelectedImportedTemplate(detail);
		return templates;
	}, [
		selectedImportedTemplateId,
		setDamagedTemplateFiles,
		setImportedTemplateOptions,
		setSelectedImportedTemplate,
		setSelectedImportedTemplateId,
	]);

	const loadImportedTemplate = useCallback(
		async (templateId: string) => {
			const pick = ++picks;

			if (!templateId) {
				setSelectedImportedTemplateId("");
				setSelectedImportedTemplate(null);
				return;
			}

			const detail = await globalThis.lazify.getImportedTemplate(templateId);
			if (pick !== picks) return;

			setSelectedImportedTemplateId(templateId);
			setSelectedImportedTemplate(detail);
		},
		[setSelectedImportedTemplate, setSelectedImportedTemplateId],
	);

	const saveImportedTemplateChanges = useCallback(
		async (templateId: string, updates: { name?: string | null; tree?: ProjectTreeNode[] | null }) => {
			const detail = await globalThis.lazify.updateImportedTemplate(templateId, updates);
			await refreshImportedTemplates();
			setSelectedImportedTemplateId(detail.id);
			setSelectedImportedTemplate(detail);
			return detail;
		},
		[refreshImportedTemplates, setSelectedImportedTemplate, setSelectedImportedTemplateId],
	);

	const removeImportedTemplate = useCallback(
		async (templateId: string) => {
			await globalThis.lazify.deleteImportedTemplate(templateId);
			setImportedTemplateOptions((current) => current.filter((template) => template.id !== templateId));
			// It is gone either way, so a list that can't be read again is not a failed delete.
			await refreshImportedTemplates().catch(() => undefined);
		},
		[refreshImportedTemplates, setImportedTemplateOptions],
	);

	return {
		selectedImportedTemplate,
		selectedImportedTemplateId,
		setSelectedImportedTemplateId,
		refreshImportedTemplates,
		loadImportedTemplate,
		saveImportedTemplateChanges,
		removeImportedTemplate,
	};
}
