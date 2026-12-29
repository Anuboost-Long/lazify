import type { ReactNode } from "react";

import { Tooltip } from "@/shared/ui/Tooltip";

export const strongButton = "bg-accent! text-white! hover:bg-accentHover!";

export function Action({
	label,
	children,
	onClick,
	disabled,
	className,
}: Readonly<{
	label: string;
	children: ReactNode;
	onClick: () => void;
	disabled?: boolean;
	className: string;
}>) {
	return (
		<Tooltip content={label}>
			<button
				type="button"
				aria-label={label}
				disabled={disabled}
				onClick={onClick}
				className={
					"grid size-8 shrink-0 place-items-center rounded-full disabled:opacity-40 disabled:cursor-not-allowed " +
					className
				}
			>
				<span className="sr-only">{label}</span>
				{children}
			</button>
		</Tooltip>
	);
}
