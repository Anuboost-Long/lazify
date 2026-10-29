"use client";

import clsx from "clsx";
import Image from "next/image";

import { useActiveSection } from "@/lib/use-active-section";

interface VisualStep {
	id: string;
	src: string;
	alt: string;
}

/** A pinned screenshot that crossfades to match whichever step the reader is beside. Desktop only; each step carries its own inline image on mobile. */
export function StickyVisual({ steps }: Readonly<{ steps: readonly VisualStep[] }>) {
	const ids = steps.map((step) => step.id);
	const active = useActiveSection(ids);

	return (
		<div className="hidden h-full lg:block">
			<div
				className="product-shadow sticky top-28 overflow-hidden rounded-2xl border border-white/12 bg-[#0c1715]"
				style={{ aspectRatio: "3024 / 1964" }}
			>
				{steps.map((step) => (
					<Image
						key={step.id}
						src={step.src}
						alt={step.alt}
						fill
						sizes="55vw"
						className={clsx(
							"absolute inset-0 object-cover transition-opacity duration-700",
							active === step.id ? "opacity-100" : "opacity-0",
						)}
					/>
				))}
			</div>
		</div>
	);
}
