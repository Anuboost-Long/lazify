import clsx from "clsx";

import { useAgentCursor } from "./use-agent-cursor";

export function AgentCursor({
	target,
	caption,
	name,
	started,
	onTakeover,
}: Readonly<{ target: Element | null; caption: string; name?: string; started?: boolean; onTakeover: () => void }>) {
	const resting = started === true && target === null;
	const { point, pulsing, pulseId } = useAgentCursor(target, onTakeover, resting);
	const visible = (target !== null || resting) && point !== null;
	const tag = caption || (resting ? name : "");

	return (
		<div className="pointer-events-none fixed inset-0 z-110">
			<div aria-live="polite" className="sr-only" role="status">
				{caption}
			</div>
			{point && (
				<div
					aria-hidden="true"
					className={clsx(
						"absolute left-0 top-0 will-change-transform",
						"transition-[transform,opacity] duration-500 ease-out motion-reduce:duration-100",
						visible ? "opacity-100" : "opacity-0",
					)}
					style={{ transform: `translate3d(${point.x}px, ${point.y}px, 0)` }}
				>
					{pulsing && (
						<span
							key={pulseId}
							className={clsx(
								"absolute -left-4 -top-4 size-8 rounded-full border-2 border-accent",
								"animate-ping motion-reduce:animate-none motion-reduce:opacity-60",
							)}
						/>
					)}
					<svg
						className="relative size-5 -translate-x-0.5 -translate-y-0.5 text-accent drop-shadow"
						viewBox="0 0 20 20"
					>
						<path
							d="M3 2l13 7-5.5 1.5L8 16z"
							fill="currentColor"
							stroke="rgb(var(--lz-bg-soft))"
							strokeLinejoin="round"
							strokeWidth="1.5"
						/>
					</svg>
					{tag && (
						<span
							className={clsx(
								"absolute left-5 top-5 max-w-64 truncate whitespace-nowrap",
								"rounded-lg border border-border bg-soft px-2.5 py-1",
								"text-xs text-muted",
							)}
						>
							{tag}
						</span>
					)}
				</div>
			)}
		</div>
	);
}
