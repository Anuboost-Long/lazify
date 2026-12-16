import { translation } from "@/i18n/translation";

const { PackageSearch } = translation;

export const REGISTRIES = {
	npm: {
		title: PackageSearch.NpmPackages,
		description: PackageSearch.NpmDesc,
		placeholder: PackageSearch.SearchPlaceholder,
		error: PackageSearch.NpmError,
		search: (query: string) => globalThis.lazify.searchNpmPackages(query),
	},
	pypi: {
		title: PackageSearch.PypiPackages,
		description: PackageSearch.PypiDesc,
		placeholder: PackageSearch.PypiPlaceholder,
		error: PackageSearch.PypiError,
		search: (query: string) => globalThis.lazify.searchPypiPackages(query),
	},
	nuget: {
		title: PackageSearch.NugetPackages,
		description: PackageSearch.NugetDesc,
		placeholder: PackageSearch.NugetPlaceholder,
		error: PackageSearch.NugetError,
		search: (query: string) => globalThis.lazify.searchNugetPackages(query),
	},
} as const;

export type Registry = keyof typeof REGISTRIES;

const REGISTRY_OF_PROJECT_TYPE: Record<string, Registry> = { python: "pypi", dotnet: "nuget" };

export const registryOf = (projectType?: string): Registry =>
	(projectType && REGISTRY_OF_PROJECT_TYPE[projectType]) || "npm";
