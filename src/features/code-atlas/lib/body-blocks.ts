import type { BlockKind, BodyBlock, Confidence } from "./atlas-graph";

export const MAX_BLOCKS = 8;

/** What one statement does, before neighbours doing the same are merged. */
export interface Found {
	kind: BlockKind;
	confidence: Confidence;
	subject?: string;
}

/** Adds a statement's job to the blocks so far: the same job as the last block extends it. */
export function addFound(blocks: BodyBlock[], found: Found, startLine: number, endLine: number) {
	const last = blocks.at(-1);
	if (last?.kind === found.kind) {
		last.endLine = endLine;
		last.subject ??= found.subject;
		if (found.confidence === "verified") last.confidence = "verified";
		return;
	}
	blocks.push({
		kind: found.kind,
		startLine,
		endLine,
		confidence: found.confidence,
		...(found.subject ? { subject: found.subject } : {}),
	});
}
