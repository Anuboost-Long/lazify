import type { ReactNode } from "react";

import { CardTitle, SmallText } from "@/shared/typography";

interface SectionLabelProps {
	children: ReactNode;
	action?: ReactNode;
	description?: string;
}

export function SectionLabel({ children, action, description }: Readonly<SectionLabelProps>) {
	return (
		<div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
			<div className="min-w-0 flex-[1_1_14rem] wrap-anywhere">
				<CardTitle as="h2">{children}</CardTitle>
				{description && <SmallText className="mt-0.5 leading-5">{description}</SmallText>}
			</div>
			{action}
		</div>
	);
}
