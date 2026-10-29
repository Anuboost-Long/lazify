"use client";

import clsx from "clsx";

import { useActiveSection } from "@/lib/use-active-section";

const categories = [
	{
		group: "Core workflow",
		items: [
			{ id: "scripts", label: "Scripts" },
			{ id: "health", label: "Project health" },
			{ id: "agents", label: "Agents" },
		],
	},
	{
		group: "Also included",
		items: [
			{ id: "templates", label: "Templates" },
			{ id: "browser", label: "Browser" },
			{ id: "monitor", label: "Live monitor" },
			{ id: "environment", label: "Environment" },
		],
	},
] as const;

const allIds = categories.flatMap((category) => category.items.map((item) => item.id));

export function FeaturesNav() {
	const active = useActiveSection(allIds);

	return (
		<nav aria-label="Features" className="hidden lg:block">
			<div className="sticky top-28 space-y-8">
				{categories.map((category) => (
					<div key={category.group}>
						<p className="text-xs font-semibold uppercase tracking-[0.12em] text-stone-600">{category.group}</p>
						<div className="mt-3 space-y-0.5">
							{category.items.map((item) => (
								<a
									key={item.id}
									href={`#${item.id}`}
									aria-current={active === item.id ? "true" : undefined}
									className={clsx(
										"block border-l-2 py-1.5 pl-4 text-sm transition-colors",
										active === item.id
											? "border-emerald-300 text-white"
											: "border-white/10 text-stone-500 hover:border-white/25 hover:text-stone-300",
									)}
								>
									{item.label}
								</a>
							))}
						</div>
					</div>
				))}
			</div>
		</nav>
	);
}
