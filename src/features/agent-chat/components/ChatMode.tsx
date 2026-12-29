import { useCallback, useRef, useState, type ReactNode } from "react";

import { chatHost } from "@/platform/agent-chat";
import { errorMessage } from "@/platform/error-message";
import type { AgentDescriptor } from "@/shared/lib/agents/agent-registry";
import type { ConversationSummary } from "@/shared/lib/agents/chat/contract";
import type { SyncedWorkspaceProject } from "@/shared/types/lazify";
import { Toast } from "@/shared/ui/toast/Toast";

import { useLabels } from "./labels";
import { OpenConversation } from "./OpenConversation";
import { ChatWorkspace, type ChatSelection } from "./workspace/ChatWorkspace";
import { NewConversation } from "./workspace/NewConversation";

interface ChatModeProps {
	projects: SyncedWorkspaceProject[];
	agents: AgentDescriptor[];
	selection: ChatSelection;
	onSelectionChange: (selection: ChatSelection) => void;
	rail: ReactNode;
	onOpenInMonitor: (conversation: ConversationSummary) => void;
	onOpenFile: (path: string) => void;
}

export function ChatMode({
	projects,
	agents,
	selection,
	onSelectionChange,
	rail,
	onOpenInMonitor,
	onOpenFile,
}: Readonly<ChatModeProps>) {
	const labels = useLabels();
	const [newChatPath, setNewChatPath] = useState<string | null>(null);
	const [problem, setProblem] = useState<string | null>(null);

	const moves = useRef(0);

	const select = useCallback(
		(next: ChatSelection) => {
			moves.current += 1;
			setNewChatPath(null);
			onSelectionChange(next);
		},
		[onSelectionChange],
	);

	const composePath = newChatPath ?? (selection.conversationId ? null : selection.projectPath);

	const attempt = (action: Promise<unknown>) => void action.catch((error) => setProblem(errorMessage(error)));

	const compose = (path: string) => {
		moves.current += 1;
		setNewChatPath(path);
	};

	/** Opens the conversation once it is ready, unless the user has gone elsewhere meanwhile. */
	const showWhenReady = async (opening: Promise<ConversationSummary>) => {
		const move = moves.current;
		const { projectPath, id } = await opening;
		if (move === moves.current) select({ projectPath, conversationId: id });
	};

	return (
		<>
			{problem && <Toast title={labels.failed} message={problem} onClose={() => setProblem(null)} />}
			<ChatWorkspace
				projects={projects}
				host={chatHost}
				selection={selection}
				onSelectionChange={select}
				rail={rail}
				onOpenInMonitor={onOpenInMonitor}
				onNewConversation={compose}
				newConversation={
					composePath ? (
						<NewConversation
							projects={projects}
							projectPath={composePath}
							agents={agents}
							onProjectChange={setNewChatPath}
							onStart={(input) => showWhenReady(chatHost.startConversation(input))}
							onCancel={selection.conversationId ? () => setNewChatPath(null) : undefined}
						/>
					) : undefined
				}
				renderConversation={(conversation) => (
					<OpenConversation
						host={chatHost}
						conversation={conversation}
						onOpenInMonitor={() => onOpenInMonitor(conversation)}
						onOpenFile={onOpenFile}
						onResume={() => attempt(showWhenReady(chatHost.resumeConversation(conversation)))}
						onPickTranscript={(key) => conversation.runId && attempt(chatHost.pickTranscript(conversation.runId, key))}
					/>
				)}
			/>
		</>
	);
}
