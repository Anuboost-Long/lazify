import { lazy, Suspense, useState } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";

import type { ScreenGroup, ScreenFoundation } from "../../lib/lens-model";
import { groupKeyOf, groupTitle, screenNeighbours, screensStage, type SceneItem } from "../../lib/screens-scene";

const T = translation.CodeAtlas;

const ScreensScene = lazy(async () => ({ default: (await import("./ScreensScene")).ScreensScene }));

interface ScreensBoardProps {
	groups: ScreenGroup[];
	/** The screen picked in the lists or on the board; its foundation is what the board opens on. */
	foundation: ScreenFoundation | null;
	coreLabel: string;
	onSelect: (id: string | null) => void;
	onOpenSource: (path: string, line: number) => void;
}

/** Which level of the Screens board is open, and how to step back out of it. */
export function ScreensBoard({ groups, foundation, coreLabel, onSelect, onOpenSource }: Readonly<ScreensBoardProps>) {
	const { t } = useTranslation();
	const [openKey, setOpenKey] = useState<string | null>(null);
	const scope = foundation?.screen.id ?? openKey ?? "";
	const [paging, setPaging] = useState({ scope: "", page: 0 });
	const stage = screensStage(groups, openKey, foundation, paging.scope === scope ? paging.page : 0);
	const neighbours = foundation ? screenNeighbours(groups, foundation.screen.id) : null;
	const shownKey = foundation ? groupKeyOf(groups, foundation.screen.id) : openKey;
	const shownGroup = groups.find((group) => group.key === shownKey);

	const back = () => {
		if (foundation) {
			setOpenKey(shownKey);
			onSelect(null);
		} else setOpenKey(null);
	};
	const turnPage = (by: number) => setPaging({ scope, page: stage.page.index + by });
	const pick = (item: SceneItem) => {
		if (item.kind === "group") setOpenKey(item.id);
		else onSelect(item.id);
	};
	let backLabel: string | null = null;
	if (foundation) backLabel = shownGroup ? groupTitle(shownGroup) : t(T.LensScreens);
	else if (openKey) backLabel = t(T.LensScreens);

	return (
		<Suspense fallback={null}>
			<ScreensScene
				stage={stage}
				coreLabel={stage.stage === "screens" ? groupTitle(stage.group) : coreLabel}
				backLabel={backLabel}
				onBack={back}
				onPage={turnPage}
				stepper={
					neighbours && {
						position: neighbours.position,
						total: neighbours.total,
						onPrevious: () => onSelect(neighbours.prev),
						onNext: () => onSelect(neighbours.next),
					}
				}
				onPick={pick}
				onOpenSource={onOpenSource}
			/>
		</Suspense>
	);
}
