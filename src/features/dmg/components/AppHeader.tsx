import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { BodyText, CaptionText, CardTitle, PillText } from "@/shared/typography";
import UiIcon from "@/shared/ui/icons/UiIcon";
import { LabelButton } from "@/shared/ui/LabelButton";

import type { AppBundleInfo } from "../hooks/use-dmg-compiler";

interface AppHeaderProps {
	app: AppBundleInfo | null;
	building: boolean;
	onChangeApp: () => void;
}

/**
 * Who is being packaged.
 *
 * Shows the app's *own* icon once one is picked. That is the point of the
 * screen: the only real mistake it can make is packaging the wrong bundle, and
 * a generic placeholder makes every app look like every other app.
 */
export function AppHeader({ app, building, onChangeApp }: Readonly<AppHeaderProps>) {
	const { t } = useTranslation();

	return (
		<header className="flex min-w-0 flex-[1_1_14rem] items-center gap-3">
			<span className="flex size-10 shrink-0 items-center justify-center text-muted">
				{app?.iconDataUrl ? (
					<img src={app.iconDataUrl} alt="" draggable={false} className="h-12 w-12 object-contain" />
				) : (
					<UiIcon name={app ? "package" : "hard-drive"} className="h-6 w-6" />
				)}
			</span>

			<div className="min-w-0 flex-1">
				<div className="flex items-center gap-2">
					<CardTitle title={app?.name} className="truncate">
						{app ? app.name : t(translation.DmgCompiler.Title)}
					</CardTitle>

					{app?.version ? (
						<PillText as="span" className="max-w-[40%] truncate text-muted!" title={app.version}>
							{app.version}
						</PillText>
					) : null}
				</div>

				{app ? (
					<CaptionText tone="muted" className="mt-1 block truncate" title={app.appPath}>
						{app.appPath}
					</CaptionText>
				) : (
					<BodyText tone="muted" className="mt-1.5 leading-relaxed">
						{t(translation.DmgCompiler.Description)}
					</BodyText>
				)}
			</div>

			{app ? (
				<LabelButton
					label={translation.DmgCompiler.ChangeApp}
					onClick={onChangeApp}
					disabled={building}
					className="shrink-0"
				/>
			) : null}
		</header>
	);
}
