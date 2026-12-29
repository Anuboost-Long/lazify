import clsx from "clsx";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { SmallText } from "@/shared/typography";
import UiIcon, { type UiIconName } from "@/shared/ui/icons/UiIcon";

export interface TabItem<T extends string> {
	key: T;
	/** Already translated by the caller. */
	label: string;
	icon?: UiIconName;
	/** Status shown on the tab itself, so a section can be read without opening it. */
	badge?: ReactNode;
}

interface TabBarProps<T extends string> {
	tabs: TabItem<T>[];
	value: T;
	onChange: (key: T) => void;
	className?: string;
}

/**
 * Contained tab bar with a sliding active indicator, generic over the tab key
 * so any panel switcher can use it. Pairs with {@link TabPanel}.
 */
export function TabBar<T extends string>({ tabs, value, onChange, className }: Readonly<TabBarProps<T>>) {
	const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
	const [indicator, setIndicator] = useState({ left: 0, width: 0 });

	useEffect(() => {
		const updateIndicator = () => {
			const node = tabRefs.current[value];

			if (node) setIndicator({ left: node.offsetLeft, width: node.offsetWidth });
		};

		updateIndicator();
		globalThis.addEventListener("resize", updateIndicator);

		return () => globalThis.removeEventListener("resize", updateIndicator);
	}, [value, tabs]);

	return (
		<div
			className={clsx(
				"relative isolate flex overflow-x-auto",
				"rounded-xl border border-border bg-soft/50 p-1.5",
				className,
			)}
		>
			<span
				className={clsx(
					"absolute inset-y-1.5 z-0",
					"rounded-md bg-accent/12",
					"motion-safe:transition-[left,width] motion-safe:duration-150 ease-out",
				)}
				style={{ left: indicator.left, width: indicator.width }}
			/>

			{tabs.map((tab) => {
				const isActive = tab.key === value;

				return (
					<button
						key={tab.key}
						ref={(node) => {
							tabRefs.current[tab.key] = node;
						}}
						type="button"
						onClick={() => onChange(tab.key)}
						className={clsx(
							"relative z-10 flex min-h-[38px] shrink-0 items-center gap-2 whitespace-nowrap",
							"rounded-md px-3 py-2 text-xs pointer-coarse:min-h-11",
							"focus-visible:outline-2 focus-visible:outline-accent",
							isActive ? "font-semibold text-text" : "font-medium text-muted hover:bg-bg/60 hover:text-text",
						)}
					>
						{tab.icon ? <UiIcon name={tab.icon} className="h-3.5 w-3.5 shrink-0" /> : null}
						<SmallText as="span" className="text-inherit!">
							{tab.label}
						</SmallText>
						{tab.badge}
					</button>
				);
			})}
		</div>
	);
}

/**
 * The body below a {@link TabBar}. Keyed on the active tab so the app's own
 * fade-in replays on every switch — no animation library, unless reduced motion is requested.
 */
export function TabPanel({
	activeKey,
	children,
	className,
}: Readonly<{ activeKey: string; children: ReactNode; className?: string }>) {
	return (
		<div key={activeKey} className={clsx("motion-safe:animate-fadeIn", className)}>
			{children}
		</div>
	);
}
