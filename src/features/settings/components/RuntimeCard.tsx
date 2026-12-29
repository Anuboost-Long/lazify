import { useTranslation } from "react-i18next";

import { MonoText } from "@/shared/typography";

import { SettingRow } from "./SettingRow";

interface RuntimeCardProps {
	label: string;
	value: string;
}

export function RuntimeCard({ label, value }: Readonly<RuntimeCardProps>) {
	const { t } = useTranslation();

	return (
		<SettingRow label={t(label)}>
			<MonoText className="wrap-anywhere">{value}</MonoText>
		</SettingRow>
	);
}
