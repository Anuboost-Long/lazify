import clsx from "clsx";

import type { ImportState } from "@/features/migration/hooks/useElectronImport";
import type { ElectronImportResult, ImportOffer, ProjectLink } from "@/shared/lib/migration/electron-import";
import { BodyText, CardTitle, MonoText, SectionTitle, SmallText } from "@/shared/typography";
import { LabelButton } from "@/shared/ui/LabelButton";

import { useImportLabels } from "./labels";

interface ImportPageProps {
	state: ImportState;
	granted: string[];
	onImport: () => void;
	onNotNow: () => void;
	onChooseProjectFolders: () => void;
	onContinue: () => void;
}

const surface =
	"mx-auto my-5 w-[calc(100%-2rem)] max-w-xl space-y-5 rounded-xl border border-border bg-soft/50 p-4 sm:p-5 text-text [overflow-wrap:anywhere]";
const button =
	"min-h-9 pointer-coarse:min-h-11 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent motion-reduce:transition-none";

function Summary({ offer }: Readonly<{ offer: ImportOffer }>) {
	const { database, jsonStores, folders } = offer.report;
	const customAgents = jsonStores.find((store) => store.name === "custom-agents.json");
	const templates = folders.find((folder) => folder.name === "imported-templates");
	const rows: Array<[string, string]> = [
		["Projects", String(offer.projects.length)],
		["Prompt presets", String(database.rowCounts.prompt_presets ?? 0)],
		["Context entries", String(database.rowCounts.context_entries ?? 0)],
		["Tasks", String(database.rowCounts.tasks ?? 0)],
		["Custom agents", String(customAgents?.records ?? 0)],
		["Imported templates", templates?.present ? "Included" : "None"],
	];

	return (
		<dl className="divide-y divide-border border-y border-border">
			{rows.map(([label, value]) => (
				<div key={label} className="flex items-center justify-between py-2.5 text-sm">
					<dt className="text-muted">{label}</dt>
					<dd className={clsx("font-medium tabular-nums", (value === "0" || value === "None") && "text-muted")}>
						{value}
					</dd>
				</div>
			))}
		</dl>
	);
}

function Warnings({ warnings }: Readonly<{ warnings: string[] }>) {
	if (warnings.length === 0) return null;

	return (
		<ul className="list-disc text-sm text-warning space-y-1 pl-5">
			{warnings.map((warning) => (
				<li key={warning}>{warning}</li>
			))}
		</ul>
	);
}

function projectStatus(project: ProjectLink, granted: string[]) {
	if (!project.exists) return { label: "Not found at this path", emphasis: true };
	if (granted.some((folder) => project.path === folder || project.path.startsWith(`${folder}/`))) {
		return { label: "Access allowed", emphasis: false };
	}

	return { label: "Needs access", emphasis: false };
}

function Projects({
	result,
	granted,
	folderError,
	onChooseProjectFolders,
}: Readonly<{
	result: ElectronImportResult;
	granted: string[];
	folderError?: string;
	onChooseProjectFolders: () => void;
}>) {
	const labels = useImportLabels();
	if (result.projects.length === 0) return null;

	const needsAccess = result.projects.some(
		(project) => project.exists && projectStatus(project, granted).label === "Needs access",
	);

	return (
		<section className="space-y-3">
			<div className="space-y-1">
				<CardTitle as="h2">Your projects</CardTitle>
				{needsAccess && <BodyText tone="muted">{labels.access}</BodyText>}
				{result.projects.some((project) => !project.exists) && <BodyText tone="warning">{labels.moved}</BodyText>}
			</div>
			<ul className="divide-y divide-border border-y border-border">
				{result.projects.map((project) => {
					const status = projectStatus(project, granted);

					return (
						<li key={project.path} className="flex items-center justify-between gap-4 py-2.5">
							<div className="min-w-0">
								<BodyText title={project.name} className="truncate font-medium">
									{project.name}
								</BodyText>
								<SmallText title={project.path} className="truncate">
									{project.path}
								</SmallText>
							</div>
							<span
								className={clsx(
									"max-w-[50%] shrink-0 text-right text-xs",
									status.emphasis ? "text-warning font-medium" : "text-muted",
								)}
							>
								{status.label}
							</span>
						</li>
					);
				})}
			</ul>
			{folderError && (
				<BodyText role="alert" tone="error">
					{folderError}
				</BodyText>
			)}
			{needsAccess && (
				<LabelButton label="Choose project folders" className={button} onClick={onChooseProjectFolders} />
			)}
		</section>
	);
}

function importLabel(kind: ImportState["kind"]) {
	if (kind === "importing") return "Importing…";
	if (kind === "error") return "Try again";

	return "Import";
}

function Results({ result }: Readonly<{ result: ElectronImportResult }>) {
	const l = useImportLabels();
	const { database, files, settings } = result;
	const tables = Object.values(database?.tables ?? {});
	const stores = (outcome: ElectronImportResult["files"]["stores"][number]["outcome"]) =>
		files.stores.filter((store) => store.outcome === outcome);
	const rows: [string, number, number][] = [
		[l.records, tables.reduce((n, t) => n + t.inserted, 0), tables.reduce((n, t) => n + t.alreadyPresent, 0)],
		[
			l.files,
			files.folders.reduce((n, f) => n + f.imported, stores("imported").length),
			files.folders.reduce((n, f) => n + f.kept, stores("kept").length),
		],
		[l.settings, settings.imported.length, settings.kept.length],
	];
	const issues: [string, number | string][] = [
		[l.skipped, tables.reduce((n, t) => n + t.orphaned, 0)],
		[l.missing, database?.missingAfterImport.length ?? 0],
		[l.links, database?.foreignKeyProblems ?? 0],
		[l.integrity, database && database.integrity !== "ok" ? database.integrity || "—" : ""],
		[
			l.invalid,
			stores("invalid")
				.map((f) => f.name)
				.join(", "),
		],
	];
	const held = stores("held")
		.map((f) => f.name)
		.join(", ");
	const warnings = issues.filter(([, value]) => value).map(([label, value]) => label + " · " + value);
	const copied = rows.some(([, count]) => count > 0);
	return (
		<>
			<div className="space-y-2">
				<SectionTitle as="h1">{warnings.length ? l.review : copied ? l.done : l.unchanged}</SectionTitle>
				<BodyText tone="muted">{l.safe}</BodyText>
			</div>
			<BodyText as="table" className="w-full text-right tabular-nums">
				<thead className="text-muted">
					<tr>
						<th />
						<th className="pb-2 pl-2 font-medium">{l.copied}</th>
						<th className="pb-2 pl-2 font-medium">{l.kept}</th>
					</tr>
				</thead>
				<tbody>
					{rows.map(([label, added, kept]) => (
						<tr key={label} className="border-y border-border">
							<th scope="row" className="py-2 text-left font-normal">
								{label}
							</th>
							<td className={clsx(!added && "text-muted")}>{added}</td>
							<td className="text-muted">{kept}</td>
						</tr>
					))}
				</tbody>
			</BodyText>
			<Warnings warnings={warnings} />
			<div>
				<BodyText>{l.backup}</BodyText>
				<MonoText as="p">{result.backupFolder}</MonoText>
				{held && (
					<SmallText className="mt-2">
						{l.held} · {held}
					</SmallText>
				)}
			</div>
		</>
	);
}

export default function ImportPage({
	state,
	granted,
	onImport,
	onNotNow,
	onChooseProjectFolders,
	onContinue,
}: Readonly<ImportPageProps>) {
	const labels = useImportLabels();
	switch (state.kind) {
		case "checking":
			return (
				<main className={surface}>
					<BodyText role="status">Looking for your Lazify data…</BodyText>
				</main>
			);
		case "none":
			return (
				<main className={surface}>
					<SectionTitle as="h1">{labels.empty}</SectionTitle>
					<BodyText tone="muted">{labels.later}</BodyText>
					<LabelButton label="Continue" variant="accent" className={button} onClick={onContinue} />
				</main>
			);
		case "offer":
		case "importing":
		case "error": {
			const importing = state.kind === "importing";

			return (
				<main className={surface}>
					<div className="space-y-2">
						<SectionTitle as="h1">
							{state.kind !== "error" ? "Import your Lazify data" : state.offer ? labels.failed : labels.unreadable}
						</SectionTitle>
						{state.kind === "error" ? (
							<div role="alert" className="space-y-2">
								<BodyText tone="error">{state.message}</BodyText>
								{state.offer && <BodyText>{labels.retry}</BodyText>}
							</div>
						) : importing ? (
							<BodyText role="status">{labels.busy}</BodyText>
						) : (
							<BodyText tone="muted">{labels.intro}</BodyText>
						)}
						<BodyText>{labels.safe}</BodyText>
					</div>
					{state.offer && (
						<>
							<Summary offer={state.offer} />
							<Warnings warnings={state.offer.report.warnings} />
						</>
					)}
					<div className="flex flex-wrap gap-2">
						<LabelButton
							label={importLabel(state.kind)}
							variant="accent"
							className={button}
							onClick={onImport}
							disabled={importing}
						/>
						<LabelButton label="Not now" className={button} onClick={onNotNow} disabled={importing} />
					</div>
				</main>
			);
		}
		case "done":
			return (
				<main className={surface}>
					<Results result={state.result} />
					<Projects
						result={state.result}
						granted={granted}
						folderError={state.folderError}
						onChooseProjectFolders={onChooseProjectFolders}
					/>
					<LabelButton label="Continue" variant="accent" className={button} onClick={onContinue} />
				</main>
			);
	}
}
