import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";

import { formatSize } from "../utils/format-size";
import { StatusTile } from "./StatusTile";

interface AppStatusTilesProps {
	sizeBytes: number;
}

/**
 * About the image that will come out, not the app that went in.
 *
 * The header already identifies the app three ways over, and what the user
 * cannot see anywhere else is what they are about to produce.
 */
export function AppStatusTiles({ sizeBytes }: Readonly<AppStatusTilesProps>) {
	const { t } = useTranslation();

	return (
		<div className="mt-4 grid grid-cols-3 gap-3 border-t border-border pt-3">
			<StatusTile label={translation.DmgCompiler.TileSize} value={formatSize(sizeBytes)} />
			<StatusTile label={translation.DmgCompiler.TileFormat} value="UDZO · HFS+" />
			<StatusTile
				label={translation.DmgCompiler.TileLayout}
				value={t(translation.DmgCompiler.LayoutValue)}
				mono={false}
			/>
		</div>
	);
}
