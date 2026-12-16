import clsx from "clsx";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { MonoText, PillText } from "@/shared/typography";
import UiIcon from "@/shared/ui/icons/UiIcon";
import { LabelButton } from "@/shared/ui/LabelButton";

interface ScriptRowProps {
	name: string;
	command: string;
	isRunningHere: boolean; // this script is the one running in the active tab
	isDisabled: boolean; // active tab is busy with a different script
	onRun: () => void;
	onStop: () => void;
	onRestart: () => void;
}

export function ScriptRow({
	name,
	command,
	isRunningHere,
	isDisabled,
	onRun,
	onStop,
	onRestart,
}: Readonly<ScriptRowProps>) {
	const { t } = useTranslation();
	return (
		<div
			className={clsx(
				"group relative flex min-h-14 w-full items-center gap-3 border-b border-border px-3 py-2 pl-4",
				"last:border-b-0 transition-colors hover:bg-text/3",
			)}
		>
			<div
				className={clsx(
					"pointer-events-none absolute inset-y-1.5 left-0 w-0.5 rounded-r-full transition-colors duration-300",
					isRunningHere ? "bg-accent" : "bg-transparent group-hover:bg-border/60",
				)}
			/>

			{isRunningHere ? (
				<UiIcon name="refresh-circle" className="h-4 w-4 shrink-0 animate-spin text-accent" />
			) : (
				<UiIcon name="play" className="h-4 w-4 shrink-0 text-muted" />
			)}

			<div className="min-w-0 flex-1">
				<MonoText as="span" className="block text-[13px] font-semibold leading-tight text-text">
					{name}
				</MonoText>
				<MonoText as="span" className="mt-0.5 block truncate text-[11px] leading-tight text-muted">
					{command}
				</MonoText>
			</div>

			{isRunningHere && (
				<PillText as="span" className="shrink-0 text-[9px] font-bold uppercase tracking-[0.16em] text-accent">
					{t(translation.ScriptsPane.Running)}
				</PillText>
			)}

			{isRunningHere ? (
				<>
					<LabelButton
						label={translation.ScriptsPane.Restart}
						icon="refresh-circle"
						variant="accent"
						onClick={onRestart}
						className="rounded-md px-2"
					/>
					<LabelButton
						label={translation.ScriptsPane.Stop}
						icon="stop-circle"
						variant="error"
						onClick={onStop}
						className="rounded-md px-2"
					/>
				</>
			) : (
				<LabelButton
					label={translation.ScriptsPane.Run}
					icon="play"
					variant="accent"
					disabled={isDisabled}
					onClick={onRun}
					className="rounded-md px-2"
				/>
			)}
		</div>
	);
}
