import { buildingCamera, buildingOf } from "./atlas-building";
import type { AtlasIndex } from "./atlas-graph";
import { positionOf, type Vec3, type WorldLayout } from "./atlas-layout";
import { virtualItemOf } from "./blueprint-model";

/** `span` is how many world units the camera fits across the shorter side of the view. */
export type CameraCommand =
	{ nonce: number; kind: "fly"; target: Vec3; span: number } | { nonce: number; kind: "zoom"; factor: number };

export interface AtlasView {
	/** The folder whose blueprint is open: a district, or a folder inside one. Null on the world. */
	sceneId: string | null;
	selectedId: string | null;
	journeyId: string | null;
	step: number;
	/** The selected file is open as a blueprint of what's in it. Only ever true while `selectedId` is a file. */
	studio: boolean;
	/** The virtual group this folder was entered from, so Back returns there rather than to the folder's own parent. */
	via: string | null;
	camera: CameraCommand;
}

/** Where the world camera was when the user went inside, so leaving puts it back. */
export interface WorldViewpoint {
	x: number;
	z: number;
	span: number;
}

export type AtlasAction =
	| { type: "select"; id: string | null }
	| { type: "open"; id: string }
	| { type: "back"; world?: WorldViewpoint }
	| { type: "up"; world?: WorldViewpoint }
	| { type: "world" }
	| { type: "journey"; id: string }
	| { type: "step"; to: number }
	| { type: "zoom"; factor: number };

export const SPANS = { journey: 20, studio: 24 } as const;

/** How much of the board a blueprint fits across: its core and the ring of artifacts around it. */
export const BLUEPRINT_SPAN = 40;

export interface AtlasOptions {
	/** The blueprint-first presentation: every scope is framed the same way, as one board. */
	blueprint?: boolean;
}

export function worldCamera(layout: WorldLayout, nonce = 0, blueprint = false): CameraCommand {
	return { nonce, kind: "fly", target: [0, 0, 0], span: blueprint ? BLUEPRINT_SPAN : layout.bounds * 2 };
}

export function initialView(layout: WorldLayout, blueprint = false): AtlasView {
	return {
		sceneId: null,
		selectedId: null,
		journeyId: null,
		step: 0,
		studio: false,
		via: null,
		camera: worldCamera(layout, 0, blueprint),
	};
}

export function createAtlasReducer(index: AtlasIndex, layout: WorldLayout, { blueprint = false }: AtlasOptions = {}) {
	const fly = (view: AtlasView, target: Vec3, span: number): CameraCommand => ({
		nonce: view.camera.nonce + 1,
		kind: "fly",
		target,
		span,
	});

	const frameBuilding = (view: AtlasView, folderId: string): CameraCommand => {
		if (blueprint) return fly(view, [0, 0, 0], BLUEPRINT_SPAN);
		const { target, span } = buildingCamera(buildingOf(index, folderId));
		return fly(view, target, span);
	};

	/** Opens a folder as a building; `selectedId` is what stays selected there (the folder itself by default). */
	const enterFolder = (view: AtlasView, folderId: string, selectedId: string = folderId): AtlasView => {
		// A virtual group a blueprint showed (a collection, a range, "More groups") can be entered too.
		if (index.node(folderId)?.kind !== "directory" && !(blueprint && virtualItemOf(index, folderId))) return view;
		const enteredFromGroup = blueprint && virtualItemOf(index, view.sceneId)?.folderIds.includes(folderId);
		let via = view.via;
		if (enteredFromGroup) via = view.sceneId;
		else if (virtualItemOf(index, folderId)) via = null;
		return {
			...view,
			sceneId: folderId,
			selectedId,
			journeyId: null,
			studio: false,
			via,
			camera: frameBuilding(view, folderId),
		};
	};

	const goToStep = (view: AtlasView, journeyId: string, step: number): AtlasView => {
		const steps = index.journeySteps(journeyId);
		const target = steps[step];
		const sceneId = target && index.node(target.fileId)?.parentId;
		const position = sceneId && positionOf(index, layout, target.fileId, sceneId);
		if (!target || !sceneId || !position) return view;
		return {
			...view,
			journeyId,
			step,
			studio: false,
			sceneId,
			selectedId: target.fileId,
			camera: fly(view, position, SPANS.journey),
		};
	};

	const open = (view: AtlasView, id: string): AtlasView => {
		if (blueprint && virtualItemOf(index, id)) return enterFolder(view, id);
		const node = index.node(id);
		if (!node) return view;
		if (node.kind === "directory") return enterFolder(view, node.id);
		const file = index.fileOf(node.id);
		if (!file?.parentId) return view;
		// Opened from inside a virtual group: stay in it, so Back returns there rather than to the file's folder.
		if (blueprint && virtualItemOf(index, view.sceneId)?.fileIds.includes(file.id))
			return {
				...view,
				selectedId: file.id,
				journeyId: null,
				studio: true,
				camera: fly(view, [0, 0, 0], BLUEPRINT_SPAN),
			};
		const inFolder = enterFolder(view, file.parentId, file.id);
		return { ...inFolder, studio: true, camera: fly(view, [0, 0, 0], blueprint ? BLUEPRINT_SPAN : SPANS.studio) };
	};

	const leaveToWorld = (view: AtlasView, selectedId: string, world?: WorldViewpoint): AtlasView => ({
		...view,
		sceneId: null,
		selectedId,
		journeyId: null,
		step: 0,
		studio: false,
		via: null,
		camera: world
			? fly(view, [world.x, 0, world.z], world.span)
			: worldCamera(layout, view.camera.nonce + 1, blueprint),
	});

	/** Leaves the open folder in one step: out to the world from a district, otherwise up to the folder above. */
	const up = (view: AtlasView, world?: WorldViewpoint): AtlasView => {
		if (!view.sceneId) return view;
		if (view.via && virtualItemOf(index, view.via)?.folderIds.includes(view.sceneId))
			return enterFolder(view, view.via, view.sceneId);
		const group = blueprint ? virtualItemOf(index, view.sceneId) : undefined;
		if (group)
			return group.parentScopeId
				? enterFolder(view, group.parentScopeId, group.id)
				: leaveToWorld(view, group.id, world);
		const parent = index.node(view.sceneId)?.parentId;
		const isDistrict = index.graph.districts.some((district) => district.nodeId === view.sceneId);
		if (parent && !isDistrict) return enterFolder(view, parent, view.sceneId);
		return leaveToWorld(view, view.sceneId, world);
	};

	/** One step out: journey, then the selection in a blueprint, then up a folder, then out to the world. */
	const back = (view: AtlasView, world?: WorldViewpoint): AtlasView => {
		if (view.studio && view.sceneId) return { ...view, studio: false, camera: frameBuilding(view, view.sceneId) };
		if (view.journeyId) {
			const camera = view.sceneId ? frameBuilding(view, view.sceneId) : view.camera;
			return { ...view, journeyId: null, step: 0, camera };
		}
		if (!view.sceneId) return { ...view, selectedId: null };
		if (view.selectedId !== view.sceneId) return { ...view, selectedId: view.sceneId };
		return up(view, world);
	};

	return function reduce(view: AtlasView, action: AtlasAction): AtlasView {
		switch (action.type) {
			case "select":
				return {
					...view,
					selectedId: action.id,
					studio: view.studio && action.id !== null && index.node(action.id)?.kind === "file",
					camera:
						view.studio && index.node(action.id ?? "")?.kind !== "file" && view.sceneId
							? frameBuilding(view, view.sceneId)
							: view.camera,
				};

			case "open":
				return open(view, action.id);

			case "back":
				return back(view, action.world);

			case "up":
				return up(view, action.world);

			case "world":
				return { ...initialView(layout, blueprint), camera: worldCamera(layout, view.camera.nonce + 1, blueprint) };

			case "journey":
				return goToStep(view, action.id, 0);

			case "step":
				return view.journeyId ? goToStep(view, view.journeyId, action.to) : view;

			case "zoom":
				return { ...view, camera: { nonce: view.camera.nonce + 1, kind: "zoom", factor: action.factor } };
		}
	};
}
