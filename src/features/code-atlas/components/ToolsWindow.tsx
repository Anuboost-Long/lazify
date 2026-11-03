import clsx from "clsx";
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import UiIcon from "@/shared/ui/icons/UiIcon";

const T = translation.CodeAtlas;

const STORAGE_KEY = "lazify-code-atlas-tools-window";

interface Placement {
	x: number;
	y: number;
}

interface Saved {
	at: Placement | null;
	collapsed: boolean;
}

function stored(): Saved {
	try {
		return { at: null, collapsed: false, ...JSON.parse(globalThis.localStorage.getItem(STORAGE_KEY) ?? "{}") };
	} catch {
		return { at: null, collapsed: false };
	}
}

/**
 * The map's tools in one floating window: dragged by its title bar inside the page,
 * collapsed to the bar alone, and left where the user put it between visits.
 */
export function ToolsWindow({ children }: Readonly<{ children: ReactNode }>) {
	const { t } = useTranslation();
	const [saved, setSaved] = useState(stored);
	const frame = useRef<HTMLElement>(null);
	const grab = useRef<Placement | null>(null);

	useEffect(() => {
		globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
	}, [saved]);

	const keptInside = (x: number, y: number): Placement => {
		const el = frame.current;
		const parent = el?.offsetParent;
		if (!el || !parent) return { x, y };
		return {
			x: Math.min(Math.max(0, x), Math.max(0, parent.clientWidth - el.offsetWidth)),
			y: Math.min(Math.max(0, y), Math.max(0, parent.clientHeight - el.offsetHeight)),
		};
	};

	useEffect(() => {
		setSaved((current) => (current.at ? { ...current, at: keptInside(current.at.x, current.at.y) } : current));
	}, []);

	const startDrag = (event: PointerEvent<HTMLDivElement>) => {
		const el = frame.current;
		if (!el || (event.target instanceof Element && event.target.closest("button"))) return;
		grab.current = { x: event.clientX - el.offsetLeft, y: event.clientY - el.offsetTop };
		event.currentTarget.setPointerCapture(event.pointerId);
	};

	const drag = (event: PointerEvent<HTMLDivElement>) => {
		if (!grab.current) return;
		const at = keptInside(event.clientX - grab.current.x, event.clientY - grab.current.y);
		setSaved((current) => ({ ...current, at }));
	};

	const drop = () => {
		grab.current = null;
	};

	const label = t(saved.collapsed ? T.ExpandTools : T.CollapseTools);
	return (
		<section
			ref={frame}
			aria-label={t(T.ToolsWindow)}
			style={saved.at ? { left: saved.at.x, top: saved.at.y } : undefined}
			className={clsx(
				"absolute z-30 w-80 rounded-xl border border-border bg-soft/95 shadow-panel backdrop-blur",
				!saved.at && "left-1/2 top-3 -translate-x-1/2",
			)}
		>
			<div
				onPointerDown={startDrag}
				onPointerMove={drag}
				onPointerUp={drop}
				onPointerCancel={drop}
				className="flex h-8 cursor-grab touch-none select-none items-center gap-2 pl-3 pr-1 active:cursor-grabbing"
			>
				<UiIcon name="tools" className="h-3.5 w-3.5 text-muted" />
				<h2 className="min-w-0 flex-1 text-xs font-semibold text-text">{t(T.ToolsWindow)}</h2>
				<button
					type="button"
					aria-expanded={!saved.collapsed}
					aria-label={label}
					title={label}
					onClick={() => setSaved((current) => ({ ...current, collapsed: !current.collapsed }))}
					className="grid h-6 w-6 place-items-center rounded-md text-muted hover:bg-text/5 hover:text-text focus-visible:outline-2 focus-visible:outline-accent"
				>
					<UiIcon name={saved.collapsed ? "more" : "minus"} className="h-3.5 w-3.5" />
				</button>
			</div>
			{saved.collapsed ? null : <div className="flex flex-col gap-2 border-t border-border p-2">{children}</div>}
		</section>
	);
}
