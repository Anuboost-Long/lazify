import type { ReactNode } from "react";

import { OverlineText } from "@/shared/typography";

interface SectionLabelProps {
	children: ReactNode;
	action?: ReactNode;
}

export function SectionLabel({ children, action }: Readonly<SectionLabelProps>) {
	if (!action)
		return (
			<OverlineText tone="muted" className="mb-4">
				{children}
			</OverlineText>
		);
	return (
		<div className="mb-4 flex items-center justify-between">
			<OverlineText tone="muted">{children}</OverlineText>
			{action}
		</div>
	);
}
