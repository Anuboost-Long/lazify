import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { getTechIconName, type TechIconKey } from "@/shared/lib/icon-map";
import { BodyText } from "@/shared/typography";

import DevIcon from "./icons/DevIcon";

const primaryStack: Array<{ key: TechIconKey; label: string }> = [
	{ key: "electron", label: "Electron" },
	{ key: "react", label: "React" },
	{ key: "typescript", label: "TypeScript" },
	{ key: "node", label: "Node.js" },
	{ key: "vite", label: "Vite" },
	{ key: "tailwind", label: "Tailwind" },
];

export function TechStackStrip() {
	const { t } = useTranslation();

	return (
		<section className="rounded-xl border border-border bg-soft/50 px-4">
			<BodyText className="border-b border-border py-3 font-semibold">
				{t(translation.TechStackStrip.CoreStack)}
			</BodyText>
			<div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-3 py-3">
				{primaryStack.map((item) => (
					<div key={item.key} className="flex min-w-0 items-center gap-2">
						<DevIcon name={getTechIconName(item.key)} className="text-xl" title={item.label} />
						<BodyText className="truncate" title={item.label}>
							{item.label}
						</BodyText>
					</div>
				))}
			</div>
		</section>
	);
}
