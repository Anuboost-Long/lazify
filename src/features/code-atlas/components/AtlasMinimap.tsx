import clsx from "clsx";
import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";

import { type Building } from "../lib/atlas-building";
import type { AtlasIndex } from "../lib/atlas-graph";
import { DISTRICT_SIZE, DISTRICT_STYLES, type WorldLayout } from "../lib/atlas-layout";
import { floorTitle } from "../lib/floor-title";
import type { CameraViewport } from "./world/CameraRig";

const T = translation.CodeAtlas;

export interface MinimapBuilding {
	sceneId: string;
	name: string;
	building: Building;
	activeFloorId: string | null;
	onSelect: (id: string) => void;
}

/** The open building as a stack of floors, the same silhouette as the tower, each floor one click away. */
function BuildingMap({ sceneId, name, building, activeFloorId, onSelect }: Readonly<MinimapBuilding>) {
	const { t } = useTranslation();
	const bar = (id: string, label: string, fraction: number, offset: number, active: boolean) => (
		<button
			key={id}
			type="button"
			aria-label={label}
			title={label}
			aria-pressed={active}
			onClick={() => onSelect(id)}
			style={
				{
					width: `${fraction * 100}%`,
					marginLeft: `${offset * 100}%`,
					"--tile": active ? "#a78bfa" : "#7d8ba6",
				} as CSSProperties
			}
			className={clsx(
				"min-h-px flex-1 rounded-xs border border-(--tile)/70 hover:bg-(--tile)/60",
				"focus-visible:outline-2 focus-visible:outline-white",
				active ? "bg-(--tile)/90" : "bg-(--tile)/25",
			)}
		/>
	);
	return (
		<>
			<p className="max-w-40 truncate pb-0.5 text-xs font-semibold text-slate-100">{name}</p>
			<p className="pb-2 text-[10px] text-slate-400">
				{t(T.FloorsCount, { count: building.floors.length })} · {t(T.FilesCount, { count: building.fileCount })}
			</p>
			<div className="flex h-32 w-40 flex-col-reverse gap-px">
				{bar(sceneId, name, 1, 0, activeFloorId === null)}
				{building.floors.map((floor) => bar(floor.id, floorTitle(floor, t), 1, 0, activeFloorId === floor.id))}
			</div>
		</>
	);
}

interface AtlasMinimapProps {
	index: AtlasIndex;
	layout: WorldLayout;
	viewport: CameraViewport | null;
	selectedDistrictId: string | null;
	onSelect: (districtId: string) => void;
	/** Set while a folder is open as a building: the map then shows that building instead of the platform. */
	building?: MinimapBuilding | null;
}

/**
 * The platform seen from straight above, turned 45° so "up" matches the
 * isometric camera's default heading.
 */
export function AtlasMinimap({
	index,
	layout,
	viewport,
	selectedDistrictId,
	onSelect,
	building,
}: Readonly<AtlasMinimapProps>) {
	const { t } = useTranslation();
	const extent = layout.bounds * 2;
	const percent = (value: number) => `${((value + layout.bounds) / extent) * 100}%`;
	const tile = `${(DISTRICT_SIZE / extent) * 100}%`;

	return (
		<div className="pointer-events-auto rounded-lg border border-white/10 bg-slate-950/80 p-3">
			<p className="pb-2 text-[10px] font-semibold uppercase tracking-wide text-slate-400">{t(T.Map)}</p>
			{building ? (
				<BuildingMap {...building} />
			) : (
				<>
					{/* A 96px square turned 45° spans 136px corner to corner; the frame reserves that. */}
					<div className="flex h-34 w-34 items-center justify-center">
						<div className="relative h-24 w-24 rotate-45 overflow-hidden border border-slate-600/60 bg-slate-900/70">
							{index.graph.districts.map((district) => {
								const center = layout.districts.get(district.nodeId);
								const name = index.node(district.nodeId)?.name ?? "";
								if (!center) return null;
								return (
									<button
										key={district.nodeId}
										type="button"
										aria-label={name}
										title={name}
										onClick={() => onSelect(district.nodeId)}
										style={
											{
												left: percent(center[0]),
												top: percent(center[2]),
												width: tile,
												height: tile,
												"--tile": DISTRICT_STYLES[district.role].color,
											} as CSSProperties
										}
										className={clsx(
											"absolute -translate-x-1/2 -translate-y-1/2 rounded-xs border border-(--tile) bg-(--tile)/30",
											"hover:bg-(--tile)/60 focus-visible:outline-2 focus-visible:outline-white",
											selectedDistrictId === district.nodeId && "bg-(--tile)/80",
										)}
									/>
								);
							})}
							{viewport ? (
								<span
									aria-hidden
									className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 border border-white/80"
									style={{
										left: percent(viewport.x),
										top: percent(viewport.z),
										width: `${Math.min(100, (viewport.span / extent) * 100)}%`,
										height: `${Math.min(100, (viewport.span / extent) * 100)}%`,
									}}
								/>
							) : null}
						</div>
					</div>
				</>
			)}
		</div>
	);
}
