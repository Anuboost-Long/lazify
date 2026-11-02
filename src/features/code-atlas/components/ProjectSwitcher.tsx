import clsx from "clsx";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import UiIcon from "@/shared/ui/icons/UiIcon";

import { SAMPLE } from "../hooks/use-atlas-source";

const T = translation.CodeAtlas;

interface ProjectSwitcherProps {
	projects: { projectPath: string; projectName: string }[];
	source: string;
	onChoose: (source: string) => void;
}

const optionClass = (active: boolean) =>
	clsx(
		"flex w-full flex-col rounded-lg px-2.5 py-1.5 text-left transition-colors",
		"focus-visible:outline-2 focus-visible:outline-accent",
		active ? "bg-accent/12" : "hover:bg-text/5",
	);

/** Which project the atlas maps: any synced project, or the sample city. */
export function ProjectSwitcher({ projects, source, onChoose }: Readonly<ProjectSwitcherProps>) {
	const { t } = useTranslation();
	const [open, setOpen] = useState(false);
	const root = useRef<HTMLDivElement>(null);
	const current =
		source === SAMPLE
			? t(T.SampleCity)
			: (projects.find((project) => project.projectPath === source)?.projectName ?? source);

	useEffect(() => {
		if (!open) return;
		const close = (event: PointerEvent | KeyboardEvent) => {
			if (event instanceof KeyboardEvent ? event.key === "Escape" : !root.current?.contains(event.target as Node))
				setOpen(false);
		};
		globalThis.addEventListener("pointerdown", close);
		globalThis.addEventListener("keydown", close);
		return () => {
			globalThis.removeEventListener("pointerdown", close);
			globalThis.removeEventListener("keydown", close);
		};
	}, [open]);

	const choose = (next: string) => {
		setOpen(false);
		if (next !== source) onChoose(next);
	};

	return (
		<div ref={root} className="relative">
			<button
				type="button"
				aria-expanded={open}
				aria-haspopup="true"
				onClick={() => setOpen((shown) => !shown)}
				className={clsx(
					"flex h-7 max-w-56 items-center gap-1.5 rounded-full border border-border bg-soft pl-2.5 pr-2 text-xs",
					"text-text transition-colors hover:border-accent/50 focus-visible:outline-2 focus-visible:outline-accent",
				)}
			>
				<UiIcon name="folder" className="h-3.5 w-3.5 shrink-0 text-muted" />
				<span className="truncate font-medium">{current}</span>
				<UiIcon name="arrow-right" className="h-3 w-3 shrink-0 rotate-90 text-muted" />
			</button>

			{open ? (
				<div className="absolute right-0 top-9 z-40 flex max-h-96 w-80 flex-col overflow-y-auto rounded-xl border border-border bg-soft p-1 shadow-panel">
					<p className="px-2.5 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-muted">
						{t(T.SyncedProjects)}
					</p>
					{projects.length ? (
						projects.map((project) => (
							<button
								key={project.projectPath}
								type="button"
								onClick={() => choose(project.projectPath)}
								aria-current={project.projectPath === source ? "true" : undefined}
								className={optionClass(project.projectPath === source)}
							>
								<span className="truncate text-xs font-medium text-text">{project.projectName}</span>
								<span className="truncate font-mono text-[11px] text-muted">{project.projectPath}</span>
							</button>
						))
					) : (
						<p className="px-2.5 py-2 text-xs text-muted">{t(T.NoSyncedProjects)}</p>
					)}
					<div className="my-1 h-px bg-border" />
					<button
						type="button"
						onClick={() => choose(SAMPLE)}
						aria-current={source === SAMPLE ? "true" : undefined}
						className={optionClass(source === SAMPLE)}
					>
						<span className="text-xs font-medium text-text">{t(T.SampleCity)}</span>
						<span className="text-[11px] text-muted">{t(T.SampleCityHint)}</span>
					</button>
				</div>
			) : null}
		</div>
	);
}
