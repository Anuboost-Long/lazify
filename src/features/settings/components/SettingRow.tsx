import { createContext, useId, type ReactNode } from "react";

import { BodyText, SmallText } from "@/shared/typography";

import { SETTINGS_ROW } from "./settings-layout";

export const SettingLabelId = createContext<string | undefined>(undefined);

interface SettingRowProps {
	label: string;
	description?: string;
	children: ReactNode;
}

export function SettingRow({ label, description, children }: Readonly<SettingRowProps>) {
	const labelId = useId();

	return (
		<div className={SETTINGS_ROW}>
			<div className="min-w-0 flex-[1_1_12rem] wrap-anywhere">
				<BodyText id={labelId} className="font-semibold">
					{label}
				</BodyText>
				{description && <SmallText className="mt-0.5 leading-5">{description}</SmallText>}
			</div>
			<div className="min-w-0 max-w-full @xl:max-w-3/5">
				<SettingLabelId.Provider value={labelId}>{children}</SettingLabelId.Provider>
			</div>
		</div>
	);
}
