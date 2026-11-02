import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";

import type { ApiCallRow, ApiCatalog as Catalog } from "../../lib/lens-model";
import { CatalogRow, matchesQuery } from "./CatalogRow";
import { Chevron } from "./Chevron";
import { hostLabel } from "./host-label";

const T = translation.CodeAtlas;

interface ApiCatalogProps {
	catalog: Catalog;
	query: string;
	selectedId: string | null;
	onSelect: (id: string) => void;
}

function callLabel(call: ApiCallRow) {
	return `${call.request.method ?? "?"} ${call.request.path ?? ""}`.trim();
}

function Section({ title, count, children }: Readonly<{ title: string; count: number; children: ReactNode }>) {
	return (
		<details open className="group border-b border-border">
			<summary className="flex cursor-pointer items-baseline gap-2 bg-soft px-3 py-1.5 text-[11px] font-semibold text-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent">
				<Chevron />
				<span className="min-w-0 flex-1 truncate">{title}</span>
				<span className="tabular-nums">{count}</span>
			</summary>
			{children}
		</details>
	);
}

/** Endpoints the project serves, then the calls it makes, grouped by where they go. */
export function ApiCatalog({ catalog, query, selectedId, onSelect }: Readonly<ApiCatalogProps>) {
	const { t } = useTranslation();
	const groups = catalog.endpointGroups
		.map((group) => ({
			...group,
			endpoints: group.endpoints.filter((endpoint) =>
				matchesQuery(query, endpoint.name, endpoint.handler, endpoint.at.path),
			),
		}))
		.filter((group) => group.endpoints.length > 0);
	const jobs = catalog.jobs.filter((job) => matchesQuery(query, job.name, job.at.path));

	return (
		<div className="flex flex-col">
			{groups.map((group) => (
				<Section key={group.key} title={`${t(T.ApisEndpoints)} · ${group.key}`} count={group.endpoints.length}>
					{group.endpoints.map((endpoint) => (
						<CatalogRow key={endpoint.id} selected={selectedId === endpoint.id} onSelect={() => onSelect(endpoint.id)}>
							<span className="min-w-0 flex-1 truncate font-mono">{endpoint.name}</span>
							<span className="max-w-24 shrink-0 truncate text-muted">{endpoint.handler.split(".").pop()}</span>
						</CatalogRow>
					))}
				</Section>
			))}
			{jobs.length ? (
				<Section title={t(T.ApisJobs)} count={jobs.length}>
					{jobs.map((job) => (
						<CatalogRow key={job.id} selected={selectedId === job.id} onSelect={() => onSelect(job.id)}>
							<span className="min-w-0 flex-1 truncate font-mono">{job.name}</span>
						</CatalogRow>
					))}
				</Section>
			) : null}
			{catalog.hosts.map((group) => {
				const calls = group.calls.filter((call) =>
					matchesQuery(query, call.request.path, call.request.method, call.at.path),
				);
				if (calls.length === 0) return null;
				return (
					<Section key={group.key} title={`${t(T.ApisOutgoing)} · ${hostLabel(group.host, t)}`} count={calls.length}>
						{calls.map((call) => (
							<CatalogRow key={call.id} selected={selectedId === call.id} onSelect={() => onSelect(call.id)}>
								<span className="min-w-0 flex-1 truncate font-mono">
									{call.request.path === null ? `${call.request.method ?? "?"} ${t(T.PathUnknown)}` : callLabel(call)}
								</span>
								<span className="shrink-0 tabular-nums text-muted">{t(T.CallersCount, { count: call.callers })}</span>
							</CatalogRow>
						))}
					</Section>
				);
			})}
		</div>
	);
}
