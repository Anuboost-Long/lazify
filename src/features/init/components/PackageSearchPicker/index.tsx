import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { initLabels } from "@/features/init/labels";
import { translation } from "@/i18n/translation";
import { errorMessage as reasonOf } from "@/platform/error-message";
import type { PackageOption } from "@/shared/types/lazify";
import { TextInput } from "@/shared/ui/form/FormInput";

import { REGISTRIES } from "./registries";
import { SearchResultsList } from "./SearchResultsList";
import { SelectedPackageList } from "./SelectedPackageList";
import { TemplatePackagesPanel } from "./TemplatePackagesPanel";
import type { PackageSearchPickerProps, TemplatePackagePreview } from "./types";
import { getFallbackPackageOption, parsePackageNames, resolveTemplatePackagePreviews } from "./utils";

export function PackageSearchPicker({
	value,
	selectedTemplateId,
	registry,
	busy,
	onChange,
}: Readonly<PackageSearchPickerProps>) {
	const { t, i18n } = useTranslation();
	const copy = initLabels(i18n.resolvedLanguage);
	const source = REGISTRIES[registry];
	const selectedPackages = useMemo(() => parsePackageNames(value), [value]);
	const [query, setQuery] = useState("");
	const [results, setResults] = useState<PackageOption[]>([]);
	const [loading, setLoading] = useState(false);
	const [errorMessage, setErrorMessage] = useState("");
	const [selectedPackageDetails, setSelectedPackageDetails] = useState<Record<string, PackageOption>>({});
	const [templatePackages, setTemplatePackages] = useState<TemplatePackagePreview[]>([]);
	const [templatePackagesLoading, setTemplatePackagesLoading] = useState(false);
	const [templatePackagesError, setTemplatePackagesError] = useState("");

	useEffect(() => {
		setSelectedPackageDetails((current) => {
			const nextEntries = selectedPackages.map((packageName) => [
				packageName,
				current[packageName] ?? getFallbackPackageOption(packageName),
			]);

			return Object.fromEntries(nextEntries);
		});
	}, [selectedPackages]);

	useEffect(() => {
		const normalizedQuery = query.trim();

		if (normalizedQuery.length < 2) {
			setResults([]);
			setLoading(false);
			setErrorMessage("");
			return;
		}

		let cancelled = false;
		setLoading(true);
		setErrorMessage("");
		const timeoutId = globalThis.setTimeout(async () => {
			try {
				const packages = await source.search(normalizedQuery);

				if (!cancelled) {
					setResults(packages);
					setSelectedPackageDetails((current) => {
						const next = { ...current };

						for (const pkg of packages) {
							if (selectedPackages.includes(pkg.name)) {
								next[pkg.name] = pkg;
							}
						}

						return next;
					});
				}
			} catch (error) {
				if (!cancelled) {
					setResults([]);
					setErrorMessage(reasonOf(error, t(source.error)));
				}
			} finally {
				if (!cancelled) setLoading(false);
			}
		}, 220);

		return () => {
			cancelled = true;
			globalThis.clearTimeout(timeoutId);
		};
	}, [query]);

	useEffect(() => {
		if (!selectedTemplateId.trim()) {
			setTemplatePackages([]);
			setTemplatePackagesError("");
			setTemplatePackagesLoading(false);
			return;
		}

		let cancelled = false;

		const loadTemplatePackages = async () => {
			setTemplatePackagesLoading(true);
			setTemplatePackagesError("");

			try {
				const manifestPackages = await globalThis.lazify.getTemplatePackageManifest(selectedTemplateId);
				const previews = await resolveTemplatePackagePreviews(manifestPackages);

				if (!cancelled) setTemplatePackages(previews);
			} catch (error) {
				if (!cancelled) {
					setTemplatePackages([]);
					setTemplatePackagesError(reasonOf(error, t(translation.PackageSearch.TemplateError)));
				}
			} finally {
				if (!cancelled) setTemplatePackagesLoading(false);
			}
		};

		void loadTemplatePackages();

		return () => {
			cancelled = true;
		};
	}, [selectedTemplateId]);

	const addPackage = (pkg: PackageOption) => {
		if (selectedPackages.includes(pkg.name)) {
			setQuery("");
			return;
		}

		setSelectedPackageDetails((current) => ({ ...current, [pkg.name]: pkg }));
		onChange([...selectedPackages, pkg.name].join(", "));
		setQuery("");
		setResults([]);
		setErrorMessage("");
	};

	const removePackage = (packageName: string) => {
		onChange(selectedPackages.filter((item) => item !== packageName).join(", "));
	};

	return (
		<div className="flex flex-col gap-4">
			{registry === "npm" ? (
				<TemplatePackagesPanel
					loading={templatePackagesLoading}
					error={templatePackagesError}
					packages={templatePackages}
				/>
			) : null}

			<div className="flex flex-col gap-2">
				<TextInput
					size="md"
					value={query}
					onChange={(event) => setQuery(event.target.value)}
					placeholder={copy[registry]}
					aria-label={t(source.title)}
					icon="search"
				/>

				<SearchResultsList
					query={query}
					loading={loading}
					error={errorMessage}
					results={results}
					selectedPackages={selectedPackages}
					busy={busy}
					onAdd={addPackage}
				/>
			</div>

			<SelectedPackageList
				packages={selectedPackages}
				packageDetails={selectedPackageDetails}
				busy={busy}
				onRemove={removePackage}
			/>
		</div>
	);
}
