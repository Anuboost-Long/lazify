import { conversationId, type ConversationKey, type TranscriptReader } from "@/shared/lib/agents/chat/contract";
import { openTranscript, transcriptFile } from "@/shared/lib/agents/transcript";

export interface Transcript {
	reader: TranscriptReader;
	refresh(): Promise<boolean>;
}

const open = new Map<string, Transcript>();

/** Shared by the open port and the send queue, so a file is read once. Null until the agent has written it. */
export async function transcriptOf(key: ConversationKey, projectPath: string): Promise<Transcript | null> {
	const id = conversationId(key);
	const existing = open.get(id);
	if (existing) return existing;

	const file = await transcriptFile(key, projectPath).catch(() => null);
	if (file === null) return null;

	const raced = open.get(id);
	if (raced) return raced;

	const reader = openTranscript(key.agentId, file);
	let pending: Promise<boolean> | null = null;
	const transcript = {
		reader,
		refresh: () =>
			(pending ??= reader
				.refresh()
				.catch(() => false)
				.finally(() => {
					pending = null;
				})),
	};
	open.set(id, transcript);
	return transcript;
}
