import {
	customVariableFor,
	deriveEnvironmentVariables,
	withCustomVariables,
	withVariableNames,
} from "@/shared/lib/api-studio/environment";

import type { ApiEnvironment, ApiEnvironmentSet, ApiVariable, SavedRouteSummary } from "../types";
import { projectStore } from "./project-store";

const EMPTY_SET: ApiEnvironmentSet = {
	activeId: "local",
	environments: [{ id: "local", name: "Local", values: {} }],
	variables: [],
	names: {},
};

function uniqueId(existing: ApiEnvironment[]) {
	const taken = new Set(existing.map((environment) => environment.id));

	for (let index = existing.length + 1; ; index += 1) {
		const id = `env-${index}`;
		if (!taken.has(id)) return id;
	}
}

function withName(names: Record<string, string>, key: string, name: string) {
	const { [key]: dropped, ...others } = names;

	return name === key ? others : { ...others, [key]: name };
}

const environments = projectStore(EMPTY_SET, (projectPath) => globalThis.lazify.readApiEnvironments(projectPath));

export function useApiEnvironment(projectPath: string, routes: SavedRouteSummary[]) {
	const { value: set } = environments.useProject(projectPath);
	const variables: ApiVariable[] = withVariableNames(
		withCustomVariables(deriveEnvironmentVariables(routes), set.variables),
		set.names,
	);

	const write = (next: ApiEnvironmentSet) => {
		const declared = withVariableNames(
			withCustomVariables(deriveEnvironmentVariables(routes), next.variables),
			next.names,
		);
		const known = new Set(declared.map((variable) => variable.key));
		const secretNames = [
			...declared.filter((variable) => variable.secret).map((variable) => variable.key),
			...next.environments.flatMap((environment) => Object.keys(environment.values)).filter((key) => !known.has(key)),
		];

		return globalThis.lazify.saveApiEnvironments(projectPath, next, secretNames);
	};

	const save = (change: (set: ApiEnvironmentSet) => ApiEnvironmentSet) =>
		environments.change(projectPath, change, write);

	const active = set.environments.find((environment) => environment.id === set.activeId) ?? set.environments[0];

	const updateActive = (values: Record<string, string>) =>
		save((set) => ({
			...set,
			environments: set.environments.map((environment) =>
				environment.id === active.id ? { ...environment, values: { ...environment.values, ...values } } : environment,
			),
		}));

	const addEnvironment = (name: string, copyFrom?: ApiEnvironment) =>
		save((set) => {
			const environment: ApiEnvironment = {
				id: uniqueId(set.environments),
				name,
				values: copyFrom ? { ...copyFrom.values } : {},
			};

			return { ...set, activeId: environment.id, environments: [...set.environments, environment] };
		});

	const renameEnvironment = (id: string, name: string) =>
		save((set) => ({
			...set,
			environments: set.environments.map((environment) =>
				environment.id === id ? { ...environment, name } : environment,
			),
		}));

	const removeEnvironment = (id: string) =>
		save((set) => {
			const remaining = set.environments.filter((environment) => environment.id !== id);
			if (remaining.length === 0) return set;

			return {
				...set,
				activeId: set.activeId === id ? remaining[0].id : set.activeId,
				environments: remaining,
			};
		});

	const freeKey = () => {
		const taken = new Set(variables.map((variable) => variable.key));

		for (let index = set.variables.length + 1; ; index += 1) {
			const key = `custom-${index}`;
			if (!taken.has(key)) return key;
		}
	};

	const freeName = (wanted: string) => {
		const taken = new Set(variables.map((variable) => variable.name));

		if (!taken.has(wanted)) return wanted;

		for (let index = 2; ; index += 1) {
			const name = `${wanted}${index}`;
			if (!taken.has(name)) return name;
		}
	};

	const addVariable = (wanted: string) => {
		const variable = customVariableFor(freeKey(), freeName(wanted));

		save((set) => ({ ...set, variables: [...set.variables, variable] }));

		return variable.key;
	};

	const duplicateVariable = (key: string) => {
		const copied = variables.find((variable) => variable.key === key);

		if (!copied) return null;

		const variable = customVariableFor(freeKey(), freeName(copied.name), copied.secret);
		const value = active.values[copied.key];

		save((set) => ({
			...set,
			variables: [...set.variables, variable],
			environments: set.environments.map((environment) =>
				environment.id === active.id && value !== undefined
					? { ...environment, values: { ...environment.values, [variable.key]: value } }
					: environment,
			),
		}));

		return variable.key;
	};

	const keepSecret = (key: string, secret: boolean) =>
		save((set) => ({
			...set,
			variables: set.variables.map((variable) => (variable.key === key ? { ...variable, secret } : variable)),
		}));

	/** A removed value must leave the environments too, secrets first. */
	const removeVariable = (key: string) => {
		save((set) => {
			const { [key]: droppedName, ...names } = set.names;

			return {
				...set,
				names,
				variables: set.variables.filter((variable) => variable.key !== key),
				environments: set.environments.map((environment) => {
					const { [key]: dropped, ...values } = environment.values;

					return { ...environment, values };
				}),
			};
		});
	};

	const renameVariable = (key: string, rename: string) => {
		const name = rename.trim();
		const renamed = variables.find((variable) => variable.key === key);

		if (!renamed || !name || name === renamed.name) return;
		if (variables.some((variable) => variable.key !== key && variable.name === name)) return;

		const declared = renamed.custom;

		save((set) => ({
			...set,
			names: declared ? set.names : withName(set.names, key, name),
			variables: declared
				? set.variables.map((variable) => (variable.key === key ? { ...variable, name } : variable))
				: set.variables,
		}));
	};

	const missing = variables.filter((variable) => !active.values[variable.key]?.trim() && !variable.defaultValue);

	return {
		variables,
		environments: set.environments,
		active,
		values: active.values,
		missing,
		selectEnvironment: (id: string) => save((set) => ({ ...set, activeId: id })),
		updateActive,
		addVariable,
		duplicateVariable,
		keepSecret,
		removeVariable,
		renameVariable,
		addEnvironment,
		renameEnvironment,
		removeEnvironment,
	};
}
