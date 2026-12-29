import clsx from "clsx";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { MonoText, SmallText } from "@/shared/typography";
import { LabelButton } from "@/shared/ui/LabelButton";

interface ScriptRowProps {
	name: string;
	command: string;
	isRunningHere: boolean; // this script is the one running in the active tab
	isStarting: boolean; // it has no process yet, so there is nothing to restart
	isDisabled: boolean; // active tab is busy with a different script
	onRun: () => void;
	onStop: () => void;
	onRestart: () => void;
}

export function ScriptRow({
	name,
	command,
	isRunningHere,
	isStarting,
	isDisabled,
	onRun,
	onStop,
	onRestart,
}: Readonly<ScriptRowProps>) {
	const { t } = useTranslation();
	return (
		<div
			className={clsx(
				"flex min-h-12 flex-wrap w-full items-center gap-3 border-b border-border px-3 py-2.5",
				"last:border-b-0 transition-colors hover:bg-text/3",
			)}
		>
			<div className="grid min-w-0 flex-[1_1_9rem] grid-cols-1 items-center gap-x-3 @lg:grid-cols-[minmax(0,32%)_minmax(0,1fr)] @2xl:grid-cols-[10rem_minmax(0,1fr)]">
				<MonoText as="span" title={name} className="truncate text-[13px] font-semibold text-text">
					{name}
				</MonoText>
				<MonoText as="span" title={command} className="truncate text-xs text-muted">
					{command}
				</MonoText>
			</div>

			{isRunningHere && (
				<SmallText as="span" className="rounded-md px-1.5 py-0.5 text-xs font-medium bg-accent/10 text-accent">
					{t(translation.ScriptsPane.Running)}
				</SmallText>
			)}

			{isRunningHere ? (
				<div className="ml-auto flex flex-wrap justify-end gap-2">
					<LabelButton
						label={translation.ScriptsPane.Restart}
						icon="refresh-circle"
						variant="default"
						disabled={isStarting}
						onClick={onRestart}
						className="pointer-coarse:min-h-11 px-2"
					/>
					<LabelButton
						label={translation.ScriptsPane.Stop}
						icon="stop-circle"
						variant="error"
						onClick={onStop}
						className="pointer-coarse:min-h-11 px-2"
					/>
				</div>
			) : (
				<LabelButton
					label={translation.ScriptsPane.Run}
					icon="play"
					variant="default"
					disabled={isDisabled}
					onClick={onRun}
					className="pointer-coarse:min-h-11 px-2"
				/>
			)}
		</div>
	);
}
