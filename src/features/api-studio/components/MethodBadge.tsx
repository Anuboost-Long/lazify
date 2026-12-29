import clsx from "clsx";

import type { HttpMethod } from "../types";

const METHOD_TONES: Record<HttpMethod, string> = {
	GET: "text-[#15803d] dark:text-[#4ade80]",
	POST: "text-[#b45309] dark:text-[#fbbf24]",
	PUT: "text-[#1d4ed8] dark:text-[#60a5fa]",
	PATCH: "text-[#7e22ce] dark:text-[#c084fc]",
	DELETE: "text-[#b91c1c] dark:text-[#f87171]",
	HEAD: "text-[#0f766e] dark:text-[#2dd4bf]",
	OPTIONS: "text-[#475569] dark:text-[#94a3b8]",
};

interface MethodBadgeProps {
	method: HttpMethod;
	className?: string;
}

export function MethodBadge({ method, className }: Readonly<MethodBadgeProps>) {
	return (
		<span className={clsx("shrink-0", "font-mono text-[11px] font-bold", METHOD_TONES[method], className)}>
			{method}
		</span>
	);
}
