import clsx from "clsx";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { errorMessage } from "@/platform/error-message";
import type { NpmPackageSearchResult } from "@/shared/lib/scaffolding/npm-registry";
import type { InstalledPackage } from "@/shared/types/lazify";
import { BodyText, CardTitle, SmallText } from "@/shared/typography";
import { IconButton } from "@/shared/ui/IconButton";
import UiIcon from "@/shared/ui/icons/UiIcon";
import { LabelButton } from "@/shared/ui/LabelButton";

import { PackageRow } from "./dependency/PackageRow";
import { SearchResultRow } from "./dependency/SearchResultRow";
import { PaneHeader } from "./PaneHeader";

type Tab = "all" | "dep" | "dev";

interface DependencyPaneProps {
	projectPath: string;
}

// ─── Package row ─────────────────────────────────────────────────────────────

export function DependencyPane({ projectPath }: Readonly<DependencyPaneProps>) {
	const { t } = useTranslation();

	const [packages, setPackages] = useState<InstalledPackage[]>([]);
	const [loading, setLoading] = useState(false);
	const [loadError, setLoadError] = useState<string | null>(null);
	const [filter, setFilter] = useState("");
	const [tab, setTab] = useState<Tab>("all");

	const [showAddPanel, setShowAddPanel] = useState(false);
	const [searchQuery, setSearchQuery] = useState("");
	const [searchResults, setSearchResults] = useState<NpmPackageSearchResult[]>([]);
	const [searching, setSearching] = useState(false);
	const [searchError, setSearchError] = useState<string | null>(null);

	const [actionPkg, setActionPkg] = useState<string | null>(null);
	const [actionError, setActionError] = useState<string | null>(null);

	const searchInputRef = useRef<HTMLInputElement>(null);

	const loadPackages = async () => {
		setLoading(true);
		setLoadError(null);
		try {
			const result = await globalThis.lazify.listProjectPackages(projectPath);
			setPackages(result);
		} catch (err) {
			setLoadError(errorMessage(err, t(translation.DependencyPane.LoadError)));
		} finally {
			setLoading(false);
		}
	};

	useEffect(() => {
		void loadPackages();
	}, [projectPath]);

	useEffect(() => {
		const normalizedQuery = searchQuery.trim();
		if (normalizedQuery.length < 2) {
			setSearchResults([]);
			setSearching(false);
			setSearchError(null);
			return;
		}

		let cancelled = false;
		const timeoutId = globalThis.setTimeout(async () => {
			setSearching(true);
			setSearchError(null);
			try {
				const results = await globalThis.lazify.searchNpmPackages(normalizedQuery);
				if (!cancelled) setSearchResults(results);
			} catch (err) {
				if (!cancelled) {
					setSearchResults([]);
					setSearchError(errorMessage(err, "npm search failed."));
				}
			} finally {
				if (!cancelled) setSearching(false);
			}
		}, 220);

		return () => {
			cancelled = true;
			globalThis.clearTimeout(timeoutId);
		};
	}, [searchQuery]);

	useEffect(() => {
		if (showAddPanel) {
			globalThis.setTimeout(() => searchInputRef.current?.focus(), 50);
		}
	}, [showAddPanel]);

	const handleInstall = async (packageName: string, dev: boolean) => {
		setActionPkg(packageName);
		setActionError(null);
		try {
			const result = await globalThis.lazify.addProjectPackage({ projectPath, packageName, dev });
			if (!result.success) {
				setActionError(t(translation.DependencyPane.InstallError, { name: packageName }));
			} else {
				setSearchQuery("");
				setSearchResults([]);
				setShowAddPanel(false);
				await loadPackages();
			}
		} catch {
			setActionError(t(translation.DependencyPane.InstallError, { name: packageName }));
		} finally {
			setActionPkg(null);
		}
	};

	const handleRemove = async (packageName: string) => {
		setActionPkg(packageName);
		setActionError(null);
		try {
			const result = await globalThis.lazify.removeProjectPackage({ projectPath, packageName });
			if (!result.success) {
				setActionError(t(translation.DependencyPane.RemoveError, { name: packageName }));
			} else {
				await loadPackages();
			}
		} catch {
			setActionError(t(translation.DependencyPane.RemoveError, { name: packageName }));
		} finally {
			setActionPkg(null);
		}
	};

	const toggleAddPanel = () => {
		setShowAddPanel((v) => !v);
		setSearchQuery("");
		setSearchResults([]);
		setActionError(null);
	};

	const depCount = packages.filter((p) => !p.isDev).length;
	const devCount = packages.filter((p) => p.isDev).length;

	const filteredPackages = packages.filter((pkg) => {
		const matchesTab = tab === "all" || (tab === "dep" && !pkg.isDev) || (tab === "dev" && pkg.isDev);
		const matchesFilter = pkg.name.toLowerCase().includes(filter.toLowerCase());
		return matchesTab && matchesFilter;
	});

	const tabs: { key: Tab; label: string; count: number }[] = [
		{ key: "all", label: t(translation.DependencyPane.TabAll), count: packages.length },
		{ key: "dep", label: t(translation.DependencyPane.TabDeps), count: depCount },
		{ key: "dev", label: t(translation.DependencyPane.TabDev), count: devCount },
	];

	return (
		<div className="m-2 overflow-hidden rounded-xl border border-border bg-soft/50">
			{/* ── Header ── */}
			<PaneHeader
				summary={
					!loading &&
					packages.length > 0 && (
						<SmallText as="span" className="tabular-nums text-xs text-muted">
							{t(translation.DependencyPane.PackagesCount, { count: packages.length })}
						</SmallText>
					)
				}
			>
				<LabelButton
					label={translation.DependencyPane.AddPackage}
					icon={showAddPanel ? "xmark" : "plus"}
					variant={showAddPanel ? "accent" : "default"}
					disabled={loading || !!actionPkg}
					onClick={toggleAddPanel}
				/>
				<LabelButton
					label={loading ? translation.GlobalTerm.Scanning : translation.GlobalTerm.Refresh}
					loading={loading}
					disabled={loading || !!actionPkg}
					onClick={() => void loadPackages()}
				/>
			</PaneHeader>

			<div className="space-y-3">
				{/* ── Error banner ── */}
				{actionError && (
					<div className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
						<BodyText className="min-w-0 wrap-anywhere text-error">{actionError}</BodyText>
						<IconButton
							icon="xmark"
							iconClassName="h-4 w-4"
							onClick={() => setActionError(null)}
							className="shrink-0 text-error hover:underline"
						/>
					</div>
				)}

				{/* ── Loading ── */}
				{loading && (
					<div className="flex items-center gap-2 px-3 py-3 text-sm text-muted">
						<UiIcon name="refresh-circle" className="h-4 w-4 motion-safe:animate-spin text-accent" />
						{t(translation.DependencyPane.Loading)}
					</div>
				)}

				{/* ── Load error ── */}
				{!loading && loadError && <div className=" px-3 py-2 text-sm text-muted">{loadError}</div>}

				{/* ── Add Package panel ── */}
				{showAddPanel && !loading && (
					<div className="px-3 py-2">
						<SmallText className="font-semibold mb-2 text-text">
							{t(translation.DependencyPane.AddPanelTitle)}
						</SmallText>

						{/* Search input */}
						<div className="relative">
							<UiIcon
								name="search"
								className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
							/>
							<input
								ref={searchInputRef}
								type="text"
								value={searchQuery}
								onChange={(e) => setSearchQuery(e.target.value)}
								placeholder={t(translation.DependencyPane.AddPanelSearch)}
								className="w-full rounded-xl border border-border bg-bg py-2.5 pl-10 pr-4 text-sm text-text placeholder:text-muted focus:border-accent focus:outline-hidden"
							/>
						</div>

						{/* Results area */}
						<div className="-mx-3 mt-3">
							{searchQuery.trim().length < 2 && (
								<div className="px-3 py-2 text-sm text-muted">{t(translation.DependencyPane.AddPanelMinChars)}</div>
							)}

							{searching && (
								<div className="flex items-center gap-2 px-3 py-2 text-sm text-muted">
									<UiIcon name="refresh-circle" className="h-4 w-4 motion-safe:animate-spin text-accent" />
									{t(translation.DependencyPane.AddPanelSearching)}
								</div>
							)}

							{!searching && searchError && <div className="px-3 py-2 text-sm text-muted">{searchError}</div>}

							{!searching && !searchError && searchQuery.trim().length >= 2 && searchResults.length === 0 && (
								<div className="px-3 py-2 text-sm text-muted">{t(translation.DependencyPane.AddPanelNoResults)}</div>
							)}

							{!searching && searchResults.length > 0 && (
								<div className="border-t border-border">
									{searchResults.map((pkg) => (
										<SearchResultRow
											key={pkg.name}
											pkg={pkg}
											isInstalled={packages.some((p) => p.name === pkg.name)}
											isActioning={actionPkg === pkg.name}
											anyActioning={!!actionPkg}
											onInstall={(dev) => void handleInstall(pkg.name, dev)}
										/>
									))}
								</div>
							)}
						</div>
					</div>
				)}

				{/* ── Installed packages list ── */}
				{!loading && !loadError && packages.length > 0 && (
					<>
						{/* Filter + tabs row */}
						<div className="flex flex-wrap items-center justify-between gap-2 px-3 pt-3">
							<div className="relative min-w-0 max-w-xs flex-[1_1_12rem]">
								<UiIcon
									name="search"
									className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted"
								/>
								<input
									type="text"
									value={filter}
									onChange={(e) => setFilter(e.target.value)}
									placeholder={t(translation.DependencyPane.SearchInstalled)}
									className="w-full rounded-full border border-border bg-soft py-1.5 pl-8 pr-3 text-xs text-text placeholder:text-muted focus:border-accent focus:outline-hidden"
								/>
							</div>

							<div className="flex flex-wrap items-center gap-2">
								{tabs.map((tabOption) => (
									<button
										key={tabOption.key}
										aria-pressed={tab === tabOption.key}
										type="button"
										onClick={() => setTab(tabOption.key)}
										className={clsx(
											"inline-flex items-center gap-1.5 whitespace-nowrap border-b-2 px-1 py-1 text-xs font-semibold transition-colors",
											tab === tabOption.key
												? "border-accent text-accent"
												: "border-transparent text-muted hover:text-text",
										)}
									>
										{tabOption.label}
										<span className={clsx("tabular-nums", tabOption.count === 0 && "text-muted")}>
											{tabOption.count}
										</span>
									</button>
								))}
							</div>
						</div>

						{/* Package rows */}
						{filteredPackages.length === 0 ? (
							<div className="px-3 py-3 text-sm text-muted">{t(translation.DependencyPane.Empty)}</div>
						) : (
							<div className="@container border-t border-border">
								{filteredPackages.map((pkg) => (
									<PackageRow
										key={pkg.name}
										pkg={pkg}
										removing={actionPkg === pkg.name}
										disabled={!!actionPkg}
										onRemove={() => void handleRemove(pkg.name)}
									/>
								))}
							</div>
						)}
					</>
				)}

				{/* ── Empty state ── */}
				{!loading && !loadError && packages.length === 0 && (
					<div className="px-3 py-3">
						<CardTitle className="text-sm text-muted">{t(translation.DependencyPane.Empty)}</CardTitle>
					</div>
				)}
			</div>
		</div>
	);
}
