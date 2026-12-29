import { scanEnvironment } from "@/shared/lib/environment/scanner";
import path from "@/shared/lib/path";
import { getTemplate, listTemplates as readTemplates } from "@/shared/lib/scaffolding/harmonizer";
import { listTemplatePackageEntries } from "@/shared/lib/scaffolding/template-package-manifest";
import { createProject as create } from "@/shared/lib/scaffolding/workflow/create";
import { resolveUserPath } from "@/shared/lib/scaffolding/workflow/paths";
import type {
	CreateProjectPayload,
	WorkflowContext,
	WorkflowProgressEvent,
} from "@/shared/lib/scaffolding/workflow/types";

import { commandRunner } from "./commands";
import { pathExists } from "./folders";

const progressListeners = new Set<(event: WorkflowProgressEvent) => void>();

export const workflow: WorkflowContext = {
	commandRunner,
	emitProgress: (event) => {
		for (const listener of progressListeners) listener(event);
	},
};

export function onWorkflowProgress(callback: (event: WorkflowProgressEvent) => void): () => void {
	progressListeners.add(callback);

	return () => {
		progressListeners.delete(callback);
	};
}

export const createProject = (payload: CreateProjectPayload) => create(workflow, payload);

export const projectFolderExists = async (baseDirectory: string, name: string) =>
	pathExists(path.resolve(await resolveUserPath(baseDirectory), name));

export const listTemplates = async () => readTemplates();

export const getTemplatePackageManifest = async (templateId: string) =>
	listTemplatePackageEntries(getTemplate(templateId));

export const checkEnvironment = scanEnvironment;

export {
	deleteImportedTemplate,
	getImportedTemplate,
	listDamagedTemplates,
	listImportedTemplates,
	saveImportedTemplateFromProject as saveImportedTemplate,
	updateImportedTemplate,
} from "@/shared/lib/scaffolding/imported-template-store";
