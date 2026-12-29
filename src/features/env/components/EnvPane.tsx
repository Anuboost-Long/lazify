import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import type { EnvVariable } from "@/shared/types/lazify";
import { CaptionText, SmallText } from "@/shared/typography";
import { LabelButton } from "@/shared/ui/LabelButton";

import { useProjectEnv } from "../hooks/use-project-env";
import { EnvAddForm } from "./EnvAddForm";
import { EnvFileTabs } from "./EnvFileTabs";
import { EnvSummaryBar } from "./EnvSummaryBar";
import { EnvVariableGroup } from "./EnvVariableGroup";
import { EnvVariableRow } from "./EnvVariableRow";

interface EnvPaneProps {
	projectPath: string | null;
	/** False while the panel is mounted but closed, which holds off the read. */
	active?: boolean;
}

/**
 * Every variable in a project's .env files, and the controls to change them.
 *
 * The body only — the rail panel and the workbench sheet each supply their own
 * header, so this renders the same in a 288px rail as it does full width.
 */
export function EnvPane({ projectPath, active = true }: Readonly<EnvPaneProps>) {
	const { t } = useTranslation();
	const env = useProjectEnv(projectPath, active);

	const [revealed, setRevealed] = useState(true);
	const [adding, setAdding] = useState(false);
	const [busy, setBusy] = useState(false);
	const running = useRef(false);

	const variables = env.file?.variables ?? [];
	const enabled = variables.filter((variable) => variable.enabled);
	const disabled = variables.filter((variable) => !variable.enabled);

	// By name and not by line, so an open editor survives lines moving above it.
	const seen = new Map<string, number>();
	const rowKeys = new Map(
		variables.map(({ key, line }) => {
			const copy = seen.get(key) ?? 0;
			seen.set(key, copy + 1);
			return [line, `${key}-${copy}`];
		}),
	);

	// Every mutation is a write to a file the user cannot afford to have raced,
	// so the rows lock for the round-trip rather than queue up edits.
	const run = async (work: () => Promise<boolean>) => {
		if (running.current) return false;

		running.current = true;
		setBusy(true);
		try {
			return await work();
		} finally {
			running.current = false;
			setBusy(false);
		}
	};

	const renderVariable = (variable: EnvVariable) => (
		<EnvVariableRow
			key={rowKeys.get(variable.line)}
			variable={variable}
			revealed={revealed}
			busy={busy}
			onToggle={(next) => void run(() => env.update(variable.line, variable.key, { enabled: next }))}
			onSave={(patch) => run(() => env.update(variable.line, variable.key, patch))}
			onDelete={() => void run(() => env.remove(variable.line, variable.key))}
		/>
	);

	if (!projectPath) {
		return <SmallText className="text-muted! block p-3 leading-relaxed">{t(translation.EnvPane.NoProject)}</SmallText>;
	}

	return (
		<div className="@container flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden [&_button]:rounded-md [&_button]:focus-visible:outline-2 [&_button]:focus-visible:outline-accent pointer-coarse:[&_button]:min-h-11 pointer-coarse:[&_button]:min-w-11 motion-reduce:[&_*]:transition-none!">
			<EnvFileTabs files={env.files} selected={env.selected} onSelect={env.select} />

			<EnvSummaryBar
				selected={env.selected}
				showName={env.files.length < 2}
				enabledCount={enabled.length}
				disabledCount={disabled.length}
				revealed={revealed}
				loading={env.loading}
				onToggleReveal={() => setRevealed((current) => !current)}
				onRefresh={() => void env.refresh()}
				onAdd={() => setAdding(true)}
			/>

			{env.error ? (
				<CaptionText
					tone="error"
					className="max-h-[35%] shrink-0 overflow-auto border-b border-border bg-error/5 px-3 py-2 leading-relaxed [overflow-wrap:anywhere]"
				>
					{env.error}
				</CaptionText>
			) : null}

			<div className="min-h-0 flex-1 overflow-auto">
				{adding && env.selected ? (
					<div>
						<EnvAddForm
							activeKeys={enabled.map((variable) => variable.key)}
							busy={busy}
							onAdd={(key, value) => run(() => env.add(key, value))}
							onCancel={() => setAdding(false)}
						/>
					</div>
				) : null}

				{env.files.length === 0 && !env.loading ? (
					<div className="p-3">
						{!env.error && (
							<SmallText tone="muted" className="mb-2 block leading-relaxed">
								{t(translation.EnvPane.NoFiles)}
							</SmallText>
						)}
						<LabelButton
							label={translation.EnvPane.CreateFile}
							variant="accent"
							onClick={() => void run(() => env.create(".env"))}
						/>
					</div>
				) : null}

				{env.selected && variables.length === 0 && !env.loading && !env.error && !adding ? (
					<SmallText className="text-muted! block p-3 leading-relaxed">{t(translation.EnvPane.Empty)}</SmallText>
				) : null}

				{enabled.length > 0 ? (
					<EnvVariableGroup label={t(translation.EnvPane.GroupActive)} count={enabled.length}>
						{enabled.map(renderVariable)}
					</EnvVariableGroup>
				) : null}

				{disabled.length > 0 ? (
					<EnvVariableGroup label={t(translation.EnvPane.GroupDisabled)} count={disabled.length} muted>
						{disabled.map(renderVariable)}
					</EnvVariableGroup>
				) : null}
			</div>
		</div>
	);
}
