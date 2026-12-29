import { useEffect, useRef, useState } from "react";

import type {
	ChatHost,
	ConversationKey,
	ConversationPort,
	ConversationSummary,
} from "@/shared/lib/agents/chat/contract";

import { Conversation } from "./conversation/Conversation";

const DRAFT_SAVE_MS = 400;

interface Draft {
	id: string;
	text: string;
}

function useDraft(host: ChatHost, { id, previousId }: ConversationSummary) {
	const [draft, setDraft] = useState<Draft | null>(null);
	const latest = useRef<Draft | null>(null);
	const unsaved = useRef<ReturnType<typeof setTimeout> | null>(null);

	function save() {
		if (!unsaved.current || !latest.current) return;
		clearTimeout(unsaved.current);
		unsaved.current = null;
		void host.saveDraft(latest.current.id, latest.current.text);
	}

	function change(text: string) {
		latest.current = { id, text };
		setDraft(latest.current);
		if (unsaved.current) clearTimeout(unsaved.current);
		unsaved.current = setTimeout(save, DRAFT_SAVE_MS);
	}

	useEffect(() => {
		if (previousId && latest.current?.id === previousId) {
			change(latest.current.text);
			return save;
		}

		let stale = false;
		void host.readDraft(id).then((text) => {
			if (stale || latest.current?.id === id) return;
			latest.current = { id, text };
			setDraft(latest.current);
		});
		return () => {
			stale = true;
			save();
		};
	}, [host, id]);

	return { text: draft?.id === id ? draft.text : "", change };
}

interface OpenConversationProps {
	host: ChatHost;
	conversation: ConversationSummary;
	onOpenInMonitor: () => void;
	onOpenFile: (path: string) => void;
	onResume: () => void;
	onPickTranscript: (key: ConversationKey) => void;
}

export function OpenConversation({ host, conversation, ...actions }: Readonly<OpenConversationProps>) {
	const [port, setPort] = useState<ConversationPort | null>(null);
	const draft = useDraft(host, conversation);
	const { id, key, runId, status } = conversation;

	useEffect(() => {
		const opened = host.openConversation(conversation);
		setPort(opened);
		return () => opened.close();
	}, [host, id, runId]);

	useEffect(() => {
		if (key && (status === "unread" || status === "failed")) void host.markSeen(key);
	}, [host, id, status]);

	if (!port) return null;

	return (
		<Conversation
			{...actions}
			conversation={conversation}
			port={port}
			draft={draft.text}
			onDraftChange={draft.change}
		/>
	);
}
