import clsx from "clsx";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import UiIcon from "@/shared/ui/icons/UiIcon";

interface AgentMonitorSlotProps {
	/** With no sessions, the invitation occupies the canvas. */
	invite: boolean;
	index?: number;
	onAdd: () => void;
}

export function AgentMonitorSlot({ invite, index, onAdd }: Readonly<AgentMonitorSlotProps>) {
	const { t } = useTranslation();

	if (!invite) {
		return (
			<button
				type="button"
				onClick={onAdd}
				className="group relative flex h-full flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-border bg-soft/40 text-muted transition-colors hover:border-accent/50 hover:bg-accent/5 hover:text-text focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
			>
				{index !== undefined && (
					<span
						aria-hidden
						className="absolute left-3 top-3 font-mono text-[11px] leading-none text-muted/60 group-hover:opacity-0 group-focus-visible:opacity-0"
					>
						{String(index).padStart(2, "0")}
					</span>
				)}
				<span className="flex items-center gap-2 text-sm font-medium whitespace-nowrap">
					<UiIcon name="plus" className="size-4" />
					{t(translation.Agents.MonitorAddPanel)}
				</span>
				<span aria-hidden className="text-xs leading-relaxed text-muted">
					{t(translation.Agents.MonitorSourceAgent)} · {t(translation.Agents.MonitorSourceScript)}
				</span>
			</button>
		);
	}

	return (
		<button
			type="button"
			data-tour="monitor-slot"
			onClick={onAdd}
			aria-label={t(translation.Agents.MonitorAddPanel)}
			className={clsx(
				"group relative flex items-center justify-center overflow-hidden border-dashed border-border",
				"h-full col-span-full flex-col gap-4 border-y text-xl",
				"font-medium text-muted",
				"transition-colors duration-150 hover:border-accent/50 hover:text-accent",
				"focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent",
			)}
		>
			<svg
				aria-hidden
				viewBox="0 0 1200 540"
				preserveAspectRatio="none"
				className="pointer-events-none absolute inset-0 h-full w-full text-accent/25"
			>
				<path d="M0 404H150L222 332H410L488 254H690" fill="none" stroke="currentColor" strokeWidth="1" />
				<path d="M1200 126H1018L936 208H794L704 298H568" fill="none" stroke="currentColor" strokeWidth="1" />
				<path
					d="M0 404H150L222 332H410L488 254H690"
					fill="none"
					stroke="currentColor"
					strokeWidth="2"
					strokeDasharray="6 186"
					className="text-accent/80 motion-safe:animate-signalSweep motion-reduce:animate-none"
				/>
				<path
					d="M1200 126H1018L936 208H794L704 298H568"
					fill="none"
					stroke="currentColor"
					strokeWidth="2"
					strokeDasharray="6 186"
					className="text-accent/80 motion-safe:animate-signalSweep motion-reduce:animate-none [animation-delay:-4s]"
				/>
				<path d="M96 116V244H196V312" fill="none" stroke="currentColor" strokeWidth="1" strokeDasharray="5 8" />
				<path d="M1104 424V306H1006V246" fill="none" stroke="currentColor" strokeWidth="1" strokeDasharray="5 8" />
				<circle
					cx="222"
					cy="332"
					r="8"
					fill="currentColor"
					className="motion-safe:animate-signalPulse motion-reduce:animate-none"
				/>
				<circle
					cx="936"
					cy="208"
					r="8"
					fill="currentColor"
					className="motion-safe:animate-signalPulse motion-reduce:animate-none [animation-delay:-1.9s]"
				/>
				<rect x="360" y="96" width="78" height="78" fill="none" stroke="currentColor" strokeWidth="1" />
				<rect x="762" y="366" width="112" height="112" fill="none" stroke="currentColor" strokeWidth="1" />
				<path d="M399 96V174M360 135H438M818 366V478M762 422H874" stroke="currentColor" strokeWidth="1" />
			</svg>

			<span
				aria-hidden
				className={clsx(
					"relative z-10 inline-flex items-center border border-accent/35 bg-bg/90",
					"whitespace-nowrap text-sm font-semibold leading-relaxed text-accent",
					"shadow-[0_0_0_5px_color-mix(in_srgb,var(--color-bg)_72%,transparent)]",
					"transition-[background-color,color,border-color] duration-150",
					"group-hover:border-accent group-hover:bg-accent group-hover:text-bg",
				)}
			>
				<span className="flex size-10 items-center justify-center border-r border-accent/35 transition-colors group-hover:border-bg/30">
					<UiIcon name="plus" className="size-5" strokeWidth={2.2} />
				</span>
				<span className="px-4">{t(translation.Agents.MonitorAddPanel)}</span>
			</span>
			<span aria-hidden className="relative bg-bg/90 px-2 text-xs leading-relaxed">
				{t(translation.Agents.MonitorSourceAgent)} · {t(translation.Agents.MonitorSourceScript)}
			</span>
		</button>
	);
}
