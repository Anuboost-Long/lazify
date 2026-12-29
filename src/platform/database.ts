import { desktop } from "@chain/sdk";
import type { Migration, StorageApi } from "@chain/sdk";

import { MIGRATIONS } from "@/shared/lib/db/schema";

const ELECTRON_IMPORTS = `
  CREATE TABLE electron_imports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    backup_folder TEXT NOT NULL,
    source_schema_version INTEGER NOT NULL,
    imported_at TEXT NOT NULL,
    counts TEXT NOT NULL
  );
`;

const AGENT_CONVERSATIONS = `
  CREATE TABLE agent_conversations (
    agent_id TEXT NOT NULL,
    account_id TEXT NOT NULL,
    session_id TEXT NOT NULL,
    project_path TEXT NOT NULL,
    title TEXT NOT NULL DEFAULT '',
    archived INTEGER NOT NULL DEFAULT 0,
    seen_at INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (agent_id, account_id, session_id)
  );
  CREATE TABLE agent_conversation_drafts (
    id TEXT PRIMARY KEY,
    text TEXT NOT NULL DEFAULT '',
    queue TEXT NOT NULL DEFAULT '[]'
  );
`;

const AGENT_RUN_TRANSCRIPTS = `
  CREATE TABLE agent_run_transcripts (
    run_id TEXT PRIMARY KEY,
    agent_id TEXT NOT NULL,
    account_id TEXT NOT NULL,
    session_id TEXT NOT NULL
  );
`;

export const APP_MIGRATIONS: Migration[] = [
	...MIGRATIONS.map((sql, index) => ({ version: index + 1, name: `electron-step-${index + 1}`, sql })),
	{ version: 6, name: "electron-imports", sql: ELECTRON_IMPORTS },
	{ version: 7, name: "agent-conversations", sql: AGENT_CONVERSATIONS },
	{ version: 8, name: "agent-run-transcripts", sql: AGENT_RUN_TRANSCRIPTS },
];

let ready: Promise<StorageApi> | null = null;

export function database(): Promise<StorageApi> {
	ready ??= desktop.storage.migrate(APP_MIGRATIONS).then(() => desktop.storage);

	return ready;
}
