import { translation } from "@/i18n/translation";

import type { BlockKind } from "../../lib/atlas-graph";

const T = translation.CodeAtlas;

export const BLOCK_LABELS: Record<BlockKind, string> = {
	auth: T.BlockAuth,
	validate: T.BlockValidate,
	guard: T.BlockGuard,
	load: T.BlockLoad,
	build: T.BlockBuild,
	save: T.BlockSave,
	call_out: T.BlockCallOut,
	notify: T.BlockNotify,
	navigate: T.BlockNavigate,
	update_state: T.BlockUpdateState,
	store_local: T.BlockStoreLocal,
	answer: T.BlockAnswer,
};

/** One colour per job, so a stack of blocks reads the same on every node. */
export const BLOCK_TONES: Record<BlockKind, string> = {
	auth: "#fbbf24",
	validate: "#22d3ee",
	guard: "#f87171",
	load: "#60a5fa",
	build: "#a78bfa",
	save: "#fb7185",
	call_out: "#fb923c",
	notify: "#f472b6",
	navigate: "#2dd4bf",
	update_state: "#e879f9",
	store_local: "#a3e635",
	answer: "#4ade80",
};
