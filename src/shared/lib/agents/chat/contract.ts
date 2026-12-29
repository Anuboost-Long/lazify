/** Shared by the chat UI and the code that talks to agents. Plan: docs/features/agent-chat-mode.md */

export interface ConversationKey {
	agentId: string;
	accountId: string;
	sessionId: string;
}

export const conversationId = (key: ConversationKey) => `${key.agentId}:${key.accountId}:${key.sessionId}`;

export type Driver = "terminal" | "structured";

export type SessionState =
	| "starting"
	| "idle"
	| "working"
	| "waiting"
	| "stopping"
	| "failed"
	| "disconnected"
	| "signed-out"
	| "limited"
	| "history-only";

/** A control is shown only when its flag is set. */
export interface Capabilities {
	send: boolean;
	streaming: boolean;
	respond: boolean;
	stop: boolean;
	models: boolean;
	effort: boolean;
	permissionModes: boolean;
	images: boolean;
	resume: boolean;
	openInMonitor: boolean;
}

export type Delivery = "queued" | "sending" | "accepted" | "rejected" | "unknown";
export type ToolStatus = "running" | "waiting" | "done" | "declined" | "stopped" | "failed" | "unknown";
export type ToolKind = "command" | "read" | "search" | "web" | "mcp" | "subagent" | "other";

export interface ToolCall {
	kind: ToolKind;
	/** The agent's own tool name, e.g. "Bash" or "mcp__linear__search". */
	name: string;
	/** One line for the closed row: the command, the path, the query. */
	target: string;
	input?: string;
	exitCode?: number;
	durationMs?: number;
}

export interface FileChange {
	path: string;
	kind: "added" | "modified" | "deleted" | "renamed";
	added: number;
	removed: number;
	/** Unified diff. Missing when the transcript doesn't record one. */
	diff?: string;
	truncated?: boolean;
}

export interface PlanStep {
	text: string;
	status: "pending" | "active" | "done" | "skipped";
}

export interface ApprovalChoice {
	id: string;
	kind: "once" | "wider" | "deny";
	/** What a wider choice covers, e.g. "Saved to this project's settings". */
	scopeLabel?: string;
}

export interface Question {
	id: string;
	text: string;
	multiple: boolean;
	allowOther: boolean;
	options: { id: string; label: string; description?: string }[];
}

export type AgentRequest = {
	id: string;
	raisedAt: number;
	/** The tool call or subagent that asked. */
	parentId?: string;
} & (
	| {
			kind: "approval";
			title: string;
			detail: string;
			folder: string;
			reason?: string;
			preview?: FileChange[];
			/** False when the preview leaves something out, so allowing must be blocked. */
			previewComplete: boolean;
			choices: ApprovalChoice[];
	  }
	| { kind: "question"; questions: Question[] }
	| { kind: "plan"; plan: string }
	/** The agent is waiting in its terminal and only the terminal can answer. */
	| { kind: "terminal" }
);

export type Resolution = "answered" | "declined" | "cancelled" | "expired" | "answered-elsewhere";

export type RequestAnswer =
	| { kind: "approval"; choiceId: string; reason?: string }
	| { kind: "question"; answers: Record<string, { optionIds: string[]; other?: string }> }
	| { kind: "plan"; approved: boolean; feedback?: string };

export type ChatItem = {
	id: string;
	turnId: string;
	/** Epoch ms, when known. */
	at?: number;
	/** The subagent tool call this belongs under. */
	parentId?: string;
	truncated?: boolean;
} & (
	| {
			kind: "message";
			role: "user" | "assistant";
			text: string;
			delivery?: Delivery;
			attachments?: string[];
			streaming?: boolean;
	  }
	| { kind: "reasoning"; text?: string }
	| { kind: "tool"; tool: ToolCall; status: ToolStatus; output?: string }
	| { kind: "file-change"; files: FileChange[]; status: ToolStatus }
	| { kind: "plan"; steps: PlanStep[] }
	| { kind: "request"; request: AgentRequest; resolution?: Resolution }
	| { kind: "marker"; marker: "compacted" | "interrupted" | "model-changed" | "error"; text?: string }
	| { kind: "unsupported"; label: string }
);

export interface QueuedMessage {
	id: string;
	text: string;
}

/** Why a message can't be sent right now, so the composer can say it. */
export type SendHold = "terminal-prompt" | "terminal-draft" | "session-unknown" | "not-running";

export interface ChatSnapshot {
	state: SessionState;
	driver: Driver;
	capabilities: Capabilities;
	/** Oldest first. */
	items: readonly ChatItem[];
	hasEarlier: boolean;
	queue: readonly QueuedMessage[];
	queuePaused: boolean;
	hold: SendHold | null;
	/** Shown with "failed", "limited" and "disconnected". */
	problem?: string;
	/** Epoch ms, only when the agent reported it. */
	limitResetsAt?: number;
	model?: string;
}

/** One open conversation. The queue belongs to the host and outlives the port. The snapshot object changes identity only when something changed. */
export interface ConversationPort {
	snapshot(): ChatSnapshot;
	subscribe(listener: () => void): () => void;
	loadEarlier(): Promise<void>;
	/** Rejects when the session is unknown or has ended. Queued while the agent works. */
	send(text: string): Promise<Delivery>;
	editQueued(id: string, text: string): void;
	removeQueued(id: string): void;
	resumeQueue(): void;
	respond(requestId: string, answer: RequestAnswer): Promise<Resolution>;
	stop(): Promise<void>;
	/** Stops watching. Never ends the agent, and queued messages still go out. */
	close(): void;
}

export interface TranscriptReader {
	/** Oldest first. Empty until the first `refresh` resolves. */
	readonly items: readonly ChatItem[];
	readonly hasEarlier: boolean;
	/** True when the newest turn has finished. */
	readonly lastTurnEnded: boolean;
	/** The first call reads the newest turns, later calls only what was appended. True when something changed. */
	refresh(): Promise<boolean>;
	loadEarlier(): Promise<void>;
}

/** In order of precedence. */
export type ConversationStatus = "needs-you" | "failed" | "working" | "unread" | "idle";

export interface TranscriptCandidate extends ConversationKey {
	/** Its first prompt, so the user can recognise it. */
	title: string;
	updatedAt: number;
}

export interface ConversationSummary {
	/** `conversationId(key)` when the key is known, otherwise `run:<runId>`. */
	id: string;
	/** The `run:` id this row had before its key was known, so a selection can follow it. */
	previousId?: string;
	/** Null when a running session can't be matched to one transcript with certainty. */
	key: ConversationKey | null;
	/** With `key` null: the transcripts it may be, newest first, for the user to pick from. */
	candidates?: TranscriptCandidate[];
	projectPath: string;
	agentId: string;
	agentLabel: string;
	accountId: string;
	accountLabel: string;
	title: string;
	status: ConversationStatus;
	/** Set while a process is running it. */
	runId?: string;
	/** True for agents Chat can't read; the row opens Monitor. */
	terminalOnly: boolean;
	archived: boolean;
	updatedAt: number;
	swarm?: { workspaceId: string; name: string; role: "leader" | "worker" };
	/** The swarm a past worker ran in, read from its first prompt. Its panel is gone, so there is no `swarm`. */
	workerOf?: string;
}

export interface ConversationQuery {
	projectPath: string;
	search?: string;
	archived?: boolean;
	cursor?: string;
}

export interface ConversationPage {
	conversations: ConversationSummary[];
	/** Missing on the last page. */
	nextCursor?: string;
}

export interface NewConversation {
	projectPath: string;
	agentId: string;
	accountId?: string;
	firstMessage: string;
}

/** Everything the chat workspace needs. Implemented by `@/platform/agent-chat`. */
export interface ChatHost {
	listConversations(query: ConversationQuery): Promise<ConversationPage>;
	/** Fires when a list or a status may have changed. */
	onConversationsChanged(listener: () => void): () => void;
	openConversation(conversation: ConversationSummary): ConversationPort;
	/** Settles which transcript a running session holds. */
	pickTranscript(runId: string, key: ConversationKey): Promise<void>;
	startConversation(input: NewConversation): Promise<ConversationSummary>;
	/** Focuses the running session instead when there already is one. */
	resumeConversation(conversation: ConversationSummary): Promise<ConversationSummary>;
	renameConversation(key: ConversationKey, title: string): Promise<void>;
	setArchived(key: ConversationKey, archived: boolean): Promise<void>;
	markSeen(key: ConversationKey): Promise<void>;
	readDraft(id: string): Promise<string>;
	saveDraft(id: string, text: string): Promise<void>;
}
