# Agent chat mode

Status: the owner asked to start building on 2026-12-25. **Build 1 is built and connected; sending
was tried with a live Claude session only**; see "What Build 1 has" and, at the end, "Build 1" for the briefs. Phases
3 to 5 are not started.

## What Build 1 has

- The Monitor | Chat switch sits in the Agents header and on ⌘⇧M. The choice is remembered
  (`lazify.agents-view`); Monitor is the default. Opening a run from a notice or from Activity goes
  to Monitor.
- `src/features/agent-chat/components/ChatMode.tsx` connects the sidebar, the conversation and the
  New chat screen to `chatHost` (`src/platform/agent-chat/`). `OpenConversation.tsx` owns one
  conversation's port and its draft, saved 400 ms after typing stops and when it closes.
- A message is typed only when the terminal is known to hold the conversation shown, is idle, shows
  no menu and holds no typed text. Return is pressed only after the pasted text is seen in the
  composer. Otherwise the message waits and Chat says why.
- Swarm workers can be read, not typed into. Agents other than Claude and Codex are terminal only.

How Chat knows a turn is running: Claude writes `busy`, `waiting` or `idle` to its
`sessions/<pid>.json`, and Codex records the end of each turn in its transcript. Chat trusts those
first and falls back to `agentTurn`, which needs 5 to 20 quiet seconds to call a turn over and stays
on "waiting" after a menu is dismissed with Escape. Monitor and notices still use `agentTurn`.
A menu seen on screen blocks a send whatever those say.

Tried in the running app on 2026-12-25, through `chatHost` rather than by clicking:

- 167, 31 and 16 past conversations listed without duplicates; the first page took 463, 119 and
  40 ms. A Claude and a Codex transcript opened in 28 and 12 ms.
- A new Claude session on an added account answered its first message.
- A second message waited while text was typed in the terminal and went out once it was cleared.
- With a question menu open, a message and Stop typed nothing. After the menu was dismissed, queued
  messages went out in order, one per turn.

Not tried live: interrupting a running turn, sending during a long turn, a tool permission prompt,
and any send to Codex. Tests cover the first three against a simulated terminal. The Claude account
used for the trial stopped accepting requests partway.

Known limits:

- When the agent answers with an error, such as an ended plan, or is stopped, the queue pauses until the
  user sends or resumes.
- **Claude on the default account can be read but not sent to** until the app may read
  `~/.claude/sessions`. `<pid>.json` there names the session a Claude process holds now. The folder
  also holds `.key` files with session tokens, so the owner decides. Added accounts live in the
  app's own folder and don't need it.
- Recent Codex versions often edit through commands and record no file change, so those edits show
  as commands instead of diffs. A recorded change does show as a diff.
- Names given in Chat are not shown in Monitor yet.
- Signed out, limited and disconnected are never reported.
- If a send is cancelled between the paste and Return, the text stays in the terminal and the
  message goes back to the queue.

Fixed on the way (Phase 0): Restart resumes only the panel's own session, otherwise it starts
empty; a session's account is found by its transcript; handoff finds projects whose path has
characters other than letters and digits; long follow-ups to a session with a long history are
pasted correctly; listing remembers each session file's first prompt.

The Agents page gets two modes over the same agent work: **Monitor**, today's wall
of terminals, and **Chat**, a conversation with messages, tool activity, diffs,
approvals and a composer.

Codex workers build the UI. Claude workers build the functionality.

Research behind this plan, in `docs/research/agent-chat/`:

| Report | Covers |
|---|---|
| `01-claude-transport.md` | Driving Claude Code as a chat (tested with real turns) |
| `02-codex-transport.md` | Driving Codex as a chat (protocol and source only, no turn run) |
| `03-architecture.md` | Today's sessions, what depends on terminals, migration |
| `04-tooling-and-project-management.md` | Requirements with acceptance criteria (PC-, CA-, AQ-, CR-, TL-, NT-, FS- ids below) |
| `05-conversation-ui.md` | The conversation, its states and copy |
| `06-workspace-and-mode-switch-ui.md` | Mode switch, sidebar, inspector, inbox |

Where a report and this plan disagree, this plan wins. The settled conflicts are
listed under "Decisions made here".

## Look and feel (2026-12-26)

The owner: Chat "is too plain and a little feeling like an MVP". The goal is a finished, calm
product: clear hierarchy, identity and rhythm, not more boxes or colours. The Home widget panel is
the approved look (`rounded-xl border border-border bg-soft/50`, hairline dividers, one accent per
state). `AgentMark` (`src/features/agent-chat/components/AgentMark.tsx`) is the only agent icon.

**Sidebar**
1. A header row: "Conversations" and one New conversation icon button for the open project.
   Search sits under it. Needs you is a quiet row with a bell and a count at the right; it takes the
   warning colour only when the count is above zero. Archived is a quiet row at the bottom.
2. Projects are light section headings (chevron, name, count or status, plus on hover or focus), not
   filled bars. The open project's name is `text-text`, others muted.
3. Conversations are grouped by Today, Yesterday, Previous 7 days and Older, with small muted
   headings. Running ones come first under Running.
4. A row has an `AgentMark` at the left, the title, and under it the account and time. A status shows
   only when it says something: working, needs you, failed, unread. No empty circle for idle. The
   more button takes no space until hover or focus. Selected is a soft fill, no left bar.
5. Past swarm workers (`workerOf`) fold into one row per swarm: name, "4 workers" and the newest
   time. It is closed by default, and opens while searching or when it holds the selected row.
   Live swarms keep their group, open, lead first.

**New conversation and landing** (Chat with nothing selected shows this)
6. The heading asks what to work on in the project, with one muted line under it. Then the message
   box, then three suggestions as plain rows with an icon that fill the message without sending:
   explain the project, review recent changes, find and fix a bug.
7. The message box is one surface: text area, then a toolbar with project, agent and account as
   compact borderless pickers at the left and a round accent send button with an up arrow at the
   right. The pickers open Lazify's own list (`SelectInput`), never the system's menu. A hint under it: Return to send, Shift Return for a new line.

**Conversation**
8. The header has the `AgentMark`, the title (semibold) and one muted line: project, account, model.
   State is a small badge beside the title when it is working, waiting, failed or limited. Actions
   at the right: find, and Open in Monitor as an icon button with a tooltip.
9. The user's messages are right-aligned soft bubbles. A reply starts with the `AgentMark`, agent
   name and time on one line, then its content aligned under the name, so turns are easy to scan.
   More space between turns (24px) than inside one (8px). A day divider shows when the date changes.
10. Work steps form one timeline in the reply: a thin line at the left, a small icon per kind, a short
    label, the target in mono, and the duration at the right. Grouped steps read "Ran 4 commands,
    edited 2 files" and open to the list. Running steps have a quiet moving indicator. Failed ones
    are red and open. Opening a step gives one panel, not a box inside a box.
11. File changes look like files: file icon, name, muted folder, +added and −removed at the right.
12. Replies read well: 14px text with 1.65 line height, at most about 72 characters wide, headings
    in three steps, spaced lists, quotes, and horizontal rules. Code blocks have a header with the
    language and copy, and use the app's highlighter (`useHighlightedLines`). Tables sit in one
    bordered, rounded, scrollable surface with a tinted head.
13. While the agent works, the last line of the reply shows a moving mark with "Working…".
14. Approvals and questions are the one place that stands out: a warning-tinted edge, a clear title,
    the command in mono, choices as proper buttons with Allow once as the strong one, and options as
    full-width selectable rows. The safety rules below don't change.
15. The message box matches the landing one: agent and account at the left as plain text, send as a
    round accent button, and Stop in the same place while the agent works. When the message will wait,
    the button says Queue. Queued messages are a slim list attached to the top of the box.
16. Read-only history is a bar where the message box would be: what it is, and Resume as the accent
    button. "Jump to latest" floats above the message box as a round arrow button.

Both parts: light and dark, English, Chinese and Khmer, keyboard and visible focus, reduced motion,
labels on every icon button, 11px minimum text. A long conversation must stay fast: keep
`contentVisibility`, the memo on `Item` and the scroll handling as they are.

**Shipped 2026-12-26.** Built by Codex and reviewed with the sample data in `fixtures.ts`: landing,
long conversation, working, approval, question, paused queue and history; dark and light; English,
Chinese and Khmer; 520 to 1200 px wide. `workerOfPrompt` in `swarm-plan.ts` names past workers from
their first prompt, so a change to `workerInstruction` must keep it working (a test covers this).
Suggestions are off once the user has typed their own message. Not checked: live streaming, a real
approval, and keyboard use by hand.

## What the user gets

- A **Monitor | Chat** switch at the top of Agents. Monitor is the default and the
  choice is remembered. Switching never starts, stops or types into a session.
- In Chat: projects and their conversations on the left, one conversation in the
  middle, and an optional side panel for Changes, Files, Preview, Terminal, Tasks
  and the other existing tools.
- Past and running conversations per project, across accounts and both agents.
  Resume, rename, archive, search.
- **Needs you**: one list of approvals, questions and failures from every project,
  reachable in both modes.
- Agents without a structured protocol (Gemini, Copilot, Cursor, custom commands),
  sign-in and scripts stay in the terminal. Chat lists them as "Terminal only" and
  opens them in Monitor.

## How it works

### One conversation, one process at a time

Each live session has a **driver**:

- `terminal`: today's PTY running the agent's own interface.
- `structured`: the agent's JSON protocol. For Claude, one long-lived
  `claude -p` stream-json process per conversation. For Codex, one
  `codex app-server` per account, holding many threads.

Two processes on one conversation is never allowed. With Claude, a second writer
silently loses messages (tested). Codex refuses the second writer. Switching
driver waits for the turn to finish, ends the first process, waits for its exit,
then resumes under the same account. For Claude this round trip kept the whole
history (tested). For Codex it is expected from the source and still untested.

A conversation is identified by agent + account + session id, never by `runId`,
which changes on every restart.

### What each driver can do in Chat

| | Terminal session | Structured session |
|---|---|---|
| History | Yes, from the agent's own transcript file | Yes |
| Replies | Whole messages as they are saved | Word by word |
| Send | Typed into the terminal, held while a prompt is showing or a half-typed line exists | Confirmed by the agent |
| Approvals and questions | "Answer in Monitor" | Answered in Chat |
| Stop | Escape key, not confirmed | Confirmed |
| Model, effort, permission mode | In the terminal | In the composer |
| Per-turn changes | From edits recorded in the transcript | From the turn's own events |
| Shown in Monitor | Terminal, as today | A compact panel in the same wall slot |

A Codex session started in a terminal has no certain link to its transcript
(request 33). Lazify matches by start time, which can swap two sessions started
close together. When there is more than one candidate, Chat says it can't tell and
lets the user pick. It never guesses silently.

### Where things are kept

| What | Where |
|---|---|
| Messages | The agent's own transcript. Lazify never copies, edits or deletes it |
| Title, archived, last seen, draft, queue, origin, parent | SQLite, new migration version 7 in `src/platform/database.ts` (6 is the latest) |
| Live sessions and parsed events | One module store in `src/platform/agent-chat/` |
| Wall layout | `lazify-monitor-wall`, unchanged |
| Mode | App setting, new key |

## Shared contract

Claude workers own `src/shared/lib/agents/chat/contract.ts`. Codex workers build
against fixtures typed by it, in `src/shared/lib/agents/chat/fixtures/`, also owned
by Claude. Neither side starts Phase 2 until it is reviewed. A change to it after
that is agreed by the lead first.

It covers more than the event list in report 03, because the UI needs more:

```ts
interface ConversationKey { agentId: string; accountId: string; sessionId: string }
type Driver = "terminal" | "structured";
type SessionState =
	| "starting" | "idle" | "working" | "waiting" | "stopping"
	| "failed" | "disconnected" | "signed-out" | "limited" | "history-only";

/** Optional controls are shown only when their flag is set. */
interface Capabilities {
	streaming: boolean; approvals: boolean; questions: boolean; confirmedStop: boolean;
	models: boolean; effort: boolean; permissionModes: boolean; images: boolean;
	resume: boolean; moveToTerminal: boolean;
}

interface ItemBase { id: string; turnId: string; parentId?: string; truncated?: boolean }
type ChatItem = ItemBase & (
	| { kind: "message"; role: "user" | "assistant"; text: string; delivery?: Delivery }
	| { kind: "reasoning"; text?: string }
	| { kind: "tool"; tool: ToolCall; status: ToolStatus; output?: string }
	| { kind: "file-change"; files: FileChange[]; status: ToolStatus }
	| { kind: "plan"; steps: PlanStep[] }
	| { kind: "request"; request: AgentRequest; resolution?: Resolution }
	| { kind: "marker"; marker: "compacted" | "interrupted" | "model-changed" | "resumed"; text?: string }
	| { kind: "unsupported"; label: string }
);
type Delivery = "queued" | "sending" | "accepted" | "rejected" | "unknown";
type ToolStatus = "running" | "waiting" | "done" | "declined" | "stopped" | "failed" | "unknown";

type AgentRequest = {
	id: string; conversation: ConversationKey; runId: string; raisedAt: number; parentId?: string;
} & (
	| { kind: "approval"; title: string; detail: string; folder: string; reason?: string;
		preview?: FileChange[]; previewComplete: boolean; choices: ApprovalChoice[] }
	| { kind: "question"; questions: Question[] }
	| { kind: "plan"; plan: string }
);
/** `scopeLabel` says exactly what a wider choice covers, e.g. "saved to this project's settings". */
interface ApprovalChoice { id: string; kind: "once" | "wider" | "deny"; scopeLabel?: string }
interface Question {
	id: string; text: string; multiple: boolean; allowOther: boolean;
	options: { id: string; label: string; description?: string }[];
}
type Resolution = "answered" | "declined" | "cancelled" | "expired" | "answered-elsewhere";

interface ConversationPort {
	snapshot(): { state: SessionState; capabilities: Capabilities; items: ChatItem[]; queue: QueuedMessage[]; seq: number };
	/** Reports a gap instead of skipping it. */
	subscribe(afterSeq: number, listener: (update: ChatUpdate) => void): () => void;
	loadEarlier(before: string): Promise<{ items: ChatItem[]; done: boolean }>;
	send(message: OutgoingMessage): Promise<Delivery>;
	respond(requestId: string, answer: RequestAnswer): Promise<Resolution>;
	stop(): Promise<void>;
	applySettings(change: Partial<TurnSettings>): Promise<{ applies: "now" | "next-turn" | "new-chat" }>;
}
```

`ChatUpdate` carries item added, text appended, item changed, state, queue, usage,
context use, limit (with reset time when reported), and gap. The remaining named
types (`ToolCall`, `FileChange`, `PlanStep`, `QueuedMessage`, `OutgoingMessage`,
`RequestAnswer`, `TurnSettings`) are settled when the file is written.

Rules:

- An unknown or ended session **rejects** a send or an answer. Today a wrong run id
  drops the text without an error.
- A request has one answer. Monitor, Chat and the inbox use the same `respond`, and
  a late one gets `answered-elsewhere`.
- Anything the parser doesn't know becomes `unsupported` and stays visible. If it
  was a request, the conversation goes to Needs you.
- The end of a turn is not task or swarm completion. Those keep their marker lines.

## Safety rules

- **The assistant can't approve.** `risk.ts` treats a button labelled "Allow" as a
  harmless click today (checked). Request cards are left out of the assistant's
  snapshot altogether, the transcript is left out like terminals are, and request
  buttons are also marked `data-agent-risk="write"`. Tests cover all three.
- **Folder trust.** Structured Claude never shows its trust question and would run
  the project's hooks and MCP servers. Chat checks trust first and asks in Lazify.
- **Allow always says where it applies.** Some of Claude's wider choices write to the
  project's `.claude/settings.local.json`. No approve-all, no default button.
- **Never switch account or resend on its own** after a limit, error or sign-out.
- **Tokens and account data never reach logs.** Claude's `initialize` and
  `mcp_status` replies can contain them.
- Structured launch goes through the same preparation as `openAgentTerminal`
  (account, lint hook, lead wiring). It is extracted, not copied.

## Phases

Every phase ships on its own and leaves Monitor working. Every phase ends with
`npm run typecheck` and `CI=true npx vitest run tests/features/agents
tests/platform tests/shared/lib/agents`.

### Phase 0: fix what Chat would build on (Claude)

Existing bugs, found during the research and confirmed in the code:

| Bug | File |
|---|---|
| Restart resumes the newest conversation in the project, not the panel's own. The account passed to `listAgentSessions` is ignored, so it can be another account's | `hooks/restart-agent-session.ts`, `src/shared/lib/agents/agent-sessions.ts` |
| Claude account handoff builds the project folder name differently from the session list, so a path with a space or underscore isn't found | `src/shared/lib/agents/handoff/handoff.ts` |
| Resuming a session outside the newest 15 can't find its account and uses the active one | `src/platform/agents.ts` (`accountOfSession`) |

Done when each has a test that fails before the fix.

### Phase 1: contract and one way in

| Owner | Work | Files |
|---|---|---|
| Claude | The contract and fixtures for every state in report 05 | `src/shared/lib/agents/chat/` |
| Claude | Shared launch preparation. A `ConversationPort` over terminals. Move every caller that types into a run onto it (report 03, section 2.2 B) | `src/platform/agent-launch.ts`, `src/platform/agent-chat/`, and the callers |
| Codex | Presentation components against fixtures, not wired in: message list, tool rows, diffs, request cards, composer, queue | `src/features/agent-chat/components/conversation/` |

Done when existing tests pass unchanged, launch arguments and environment are
identical, and a send to an unknown run is reported instead of lost.

### Phase 2: Chat over terminal sessions (first release)

| Owner | Work | Files |
|---|---|---|
| Claude | Transcript readers for both agents: newest turns first, paged, tolerant of unknown records, following Claude's parent links rather than file order | `src/shared/lib/agents/transcript/` |
| Claude | Conversation records and migration 7, paged history without the 15-session cap, title search, archive, unread and needs-you state | `src/platform/agent-chat/`, `src/platform/database.ts` |
| Claude | Assistant safety rules above | `src/features/agents/lib/app-control/` |
| Codex | Mode switch and shell, sidebar, inbox, inspector around the existing rail, narrow layouts | `src/features/agent-chat/components/workspace/`, `src/features/agent-chat/pages/` |
| Codex | Remove the hidden `AgentWorkspace` once nothing depends on its effects | `src/features/agents/components/AgentWorkspace.tsx` and its tab-only children |
| Lead | `AgentsPage.tsx`, i18n files, shortcut label, docs | shared files, one editor at a time |

Done when:

- switching modes keeps every terminal, its scrollback and the wall layout;
- a 10 MB conversation opens on its newest turns;
- a send is held, with the reason shown, while the terminal shows a prompt or has
  unsent text;
- an uncertain Codex match shows the choice, not a guessed conversation;
- a renamed conversation keeps its name after an app restart, in both modes;
- the assistant's snapshot has no transcript text and no approval control.

**This release doesn't have**: word-by-word replies, approvals or questions answered
in Chat, confirmed delivery and stop, or model and permission controls. The UI
says where to do each one.

### Phase 3: full Chat for Claude (behind a setting)

| Owner | Work |
|---|---|
| Claude | Claude adapter (pure, tested on recorded output), transport, launch, folder trust, one-writer lock, driver switch, reload recovery |
| Codex | Turn on the request cards, streaming, model/effort/permission controls. Compact structured panel for the wall |

- Needs Chain request 44 before it leaves the setting. Until then the prototype may
  run over a raw terminal on macOS only.
- Minimum Claude version **2.1.358**, the one Lazify launches here. The core was
  re-tested on it with the same results: turns, streaming, allow, deny, questions,
  interrupt and the round trip through a terminal. Lazify checks the exact program it
  is about to start, because two versions are installed on this Mac. Older versions get
  the terminal.
- Not yet re-tested on 2.1.358, so part of this phase's checks: Stop during a tool or an
  open approval, plan mode, images, slash commands, MCP, model and effort changes,
  subagents, limits, and a killed process.
- 2.1.358 also lists open permission requests when a client initializes. That may help
  recover an approval after a reload. Untested.
- A stopped reply keeps its partial text, marked as stopped.
- Idle processes used about 267 MB each (one sample), so an idle conversation's
  process is closed after 10 minutes and resumed on the next message. Not while a
  background task or request is open.

Done when a reload in the middle of a turn and of an approval loses and repeats
nothing, approve and deny both work, Stop works while streaming, running a tool and
waiting, terminal → chat → terminal keeps the session id, and usage and the resume
list include the session.

### Phase 4: full Chat for Codex

Starts with a **signed-in test** (Claude worker, a non-default Codex account): one
turn with a command, a patch and an approval; resume; both directions of the
terminal switch; per-conversation MCP settings; what happens to an open approval
when the program stops. Then the adapter, with one server per account. A swarm lead
gets its own server so its token stays separate.

Bonus if the test confirms it: the server reports limits for every account, which
would replace reading Codex's token for the Default account only.

### Phase 5: everything that still reads the screen (Claude)

One at a time, keeping the terminal path: alerts and keep-awake, assistant tools and
notices, task completion, swarms, then autopilot. Until autopilot moves, Chat says it
doesn't answer for that conversation. Swarm leads and workers can be read in Chat
from Phase 2 but are driven from Monitor until this phase.

## Which requirement lands where

| Phase | Requirements from report 04 |
|---|---|
| 2 | PC-1 to PC-7, PC-11, PC-12, PC-14; CA-1, CA-2 (held in Lazify), CA-9, CA-13; CR-1 (edits the transcript records), CR-2; AQ-3 (terminal requests open Monitor), AQ-5 notice; SW-1, SW-4 (display); TL-1, TL-3; NT-1 to NT-3; the FS-1 rows that apply to terminals |
| 3 and 4 | CA-4, CA-5, CA-7, CA-8, CA-10, CA-12; AQ-1, AQ-2, AQ-4; CR-1 in full; TL-4; the rest of FS-1 |
| 5 | SW-5, TL-2 for structured sessions; AQ-5 autopilot; SW-2 and SW-3 |
| Later | PC-8 full-text search, PC-9 pin, PC-10 fork, CA-3 steer, CA-6 edit and resend, CA-11, CA-14, CR-3 undo a turn, CR-4 line comments, PW-2 worktrees, TL-5, TL-6, NT-4 |
| Not planned | Deleting transcripts, approve-all, accept or reject per hunk, automatic merge or best-of-N, automatic account rotation |

Worktrees should read the `.worktreeinclude` file that Claude, Codex and Conductor
already share, and never clean up one that has uncommitted work.

PW-1 (warn when another agent is working in the same folder) ships in Phase 2.

SW-5 matters earlier than its phase suggests: until it ships, the assistant's tools
must refuse a structured session with a clear message rather than read or type into it.

## Decisions made here

| Question | Decision | Why |
|---|---|---|
| "First release" in report 04 includes approvals; report 03's first Chat can't | Split as in the table above | Terminals can't offer approvals exactly, and parsing the screen for them is a guess |
| Who holds the queue | Lazify, labelled "sends after this turn" | Other tools mean different things by "queue". Claude folds a message sent mid-turn into the running turn, and runs queued ones after an interrupt |
| Are drafts and the queue kept across a restart | Yes, both. The queue comes back paused | Losing typed text is worse. Archive keeps them and clearing a draft removes it |
| Raw terminal as the pipe | Prototype only | Clean on macOS in tests, but mixes in errors, can cut a line, no Windows |
| Close all | Same as today's button: leads, workers, solos, scripts and stopped panels, not the hidden assistant | It already ships that way. Report 06 excluded scripts |
| Narrow layouts | Shell changes at 760 and 1160 px of Agents width; the conversation compacts below 600 px of its own width | The two UI reports measured different things, so both hold |
| Pins | Later | Search and archive cover it at first |
| Agent SDK for Claude | Not used, kept as the fallback | Same protocol underneath, plus Node and another layer of our own |
| Keyboard shortcut | Reuse the leftover ⌘⇧M entry for the switch | It is still registered and does nothing |

## Working as swarms

- UI goes to Codex workers on the Infinity or CCGP account, functionality to Claude
  workers, never on AMN (owner, 2026-12-27). The Default Codex account is never used.
- At most two swarms run at once, one per side. The research swarms are released
  first.
- Scopes are the file columns above. `AgentsPage.tsx`, the i18n files and shared
  docs belong to the lead.
- Each side gets a checking worker that doesn't edit the others' files.
- Phase 0 and 1 touch files with uncommitted work in the tree, so that work is
  committed first.

## Risks

- **Claude's terms.** Claude's legal page lets an end user sign in to the unmodified
  Claude Code with their own subscription, including where a platform hosts it. It
  also says third-party developers may not offer Claude.ai login or route requests
  through subscription plans on their users' behalf, and that running Claude Code in
  a product requires the Commercial Terms. Whether a separate chat window over the
  user's own install is fine isn't spelled out. Low concern for the owner's own use.
  Ask Anthropic before giving Chat to others. Today `claude -p` draws on the
  subscription; a planned change was paused, not cancelled. (Both pages read
  2026-12-25. This is a reading, not legal advice.)
- **Today's usage reader** already reads Claude's sign-in token to show limits, which
  sits uneasily with the same page's rule on session tokens. Claude's own protocol
  can report the same numbers, so Phase 3 should try to replace it.
- **Protocols change.** Codex marks its server experimental, and part of Claude's is
  undocumented. Each lives in one adapter with recorded fixtures and a minimum
  version, and falls back to the terminal.
- **Chat over a terminal can show the wrong conversation** if the session was
  switched inside the terminal. It is flagged when the file stops matching activity.
- **A shared Codex server fails together.** Its conversations are on disk and are
  resumed after a restart.
- **A session can still be opened outside Lazify** at the same time. Lazify can warn
  when the transcript gains records it didn't write, but can't prevent it.

## Questions for the owner

1. Ship the terminal-based Chat first (Phase 2), or wait for full Chat?
   *Recommended: ship it first.*
2. Is Chat for your own use, or will others get it? *This decides whether Anthropic
   has to be asked before Phase 3.*
3. May the Codex test use a little of Infinity's or CCGP's limit?
4. Fix the Phase 0 bugs now? *Recommended: yes, they affect Restart and handoff today.*
5. Should new conversations started in Chat be structured by default once Phase 3 is
   stable? *Recommended: yes, with the terminal one click away.*
6. Which systems must Chat support? *Assumed: macOS first.*

## Capabilities

- `docs/chain-sdk-requests/44-piped-programs-that-outlive-a-reload.md`: needed for
  Phases 3 and 4. Drafted, not sent.
- Request 33 (Codex conversation id): still open for terminal sessions. Chats started
  in Chat get the id from the protocol. Its text predates the start-time matching in
  `codexSessionIdsFor` and needs an update.

## Build 1: Chat over terminal sessions

The contract is written: `src/shared/lib/agents/chat/contract.ts`, sample data in
`fixtures.ts` beside it. It replaces the sketch above. Migrations 7 and 8 are in
`src/platform/database.ts` and already applied on the owner's machine: a later change needs a
new version, never an edit. The lead owns all three, plus `AgentsPage.tsx`, i18n files,
`src/features/agents/lib/app-control/`, and the Phase 0 bugs. If the contract is wrong or
missing something, say so in the final report and work around it; don't edit it.

Moving every existing caller that types into a terminal onto one send path (Phase 1) waits
until just before Phase 3. Nothing in this build needs it.

Rules for every part: never commit, stash, reset or reformat unrelated files. Tests live under
`tests/` mirroring `src/`; each part's test folder is named below and is part of its scope. Type
errors in another part's folder are expected while it is being built: fix only your own. The
lead owns `agent-sessions.ts`, `handoff.ts` and `src/platform/agents.ts`; read them, don't edit
them. No new dependency. No explanatory
comments; names carry the meaning. Finish with `npm run typecheck` and the part's own tests.

### A. Transcripts (Claude) - `src/shared/lib/agents/transcript/`

Tests: `tests/shared/lib/agents/transcript/`. Turn both agents' JSONL files into `ChatItem[]`.
No React.

- `index.ts` holds a stub of the two exports. Keep the signatures; `TranscriptReader` is in the
  contract. A file replaced or shortened since the last refresh is read again from scratch.
- Files come from `agentHomes`; read with `readFileSlice` in `src/platform/folders.ts`, from the
  end backwards. Opening a 10 MB file must not read all of it.
- Claude: group content blocks by `message.id`, pair `tool_use` with its result by id, use
  `toolUseResult` for diffs (`structuredPatch`, or old and new strings), follow `parentUuid` from
  the newest leaf so an abandoned branch doesn't interleave, nest sidechain records under their
  tool call, and skip `isMeta`, synthetic and attachment records and injected boilerplate.
- Codex: `response_item` and `event_msg` records, without showing a message twice when both
  carry it, and without injected instructions.
- Cap one item's text at 64 KB and set `truncated`. An unknown record that looks like content
  becomes `unsupported`; housekeeping records are dropped. A half-written last line waits for
  the next refresh. A bad line never throws.
- Test with synthetic records only. Never copy a real transcript into the repo.

### B. Sessions and storage (Claude) - `src/platform/agent-chat/`

Tests: `tests/platform/agent-chat/`. `index.ts` exports `chatHost: ChatHost`. It may import A's exports above and existing platform
functions.

- List: running sessions (`listSessions`, `ptySessionTags`, `codexSessionIdsFor`) merged with
  history across accounts, no duplicates, paged without the 15-session cap, title search across
  pages. Title order: the saved title, the panel's title in the wall layout, the first prompt.
- A Codex run whose session could be more than one file has `key: null` and `candidates`. A
  user's pick is stored in `agent_run_transcripts`, checked again at load, and removed when the
  run is gone.
- When a run's key becomes known its row id changes: set `previousId` and move the saved draft
  and the queue to the new id.
- `agentTurn(runId)` and `onAgentBusy` in `src/platform/agents.ts` say whether a run is waiting,
  working or idle. Attention events alone miss prompts Autopilot is considering.
- `/clear` or a resume typed inside the terminal may move the run to a new session file while the
  tag keeps the old id. Find out from the code and from existing files' records. If the tie can't
  be trusted, `hold` is `session-unknown` and nothing is sent.
- Status in the contract's precedence, from attention events, session state and `seen_at`.
- The port reads A, refreshing when the file changes (`watchFolder`, or a slow poll while open if
  watching isn't possible there). When the terminal is waiting, the last item is a `terminal`
  request and `hold` is `terminal-prompt`.
- Send uses `sendWorkerInput(..., false, valid)`. Check `hasUnsentText` only before calling it: the
  paste itself counts as unsent text, and `valid` runs again just before Return, so checking it
  there would leave every message pasted but not sent. `valid` covers a waiting terminal, an
  ended run and a cancelled send, so a message can never answer a permission menu. Test this
  through the real `ptyWrite` tracking and assert that Return is written. While the agent
  works, messages queue here, one per turn, and pause after a stop, failure or request. The queue belongs to the host, not the port:
  it keeps sending after `close()`, is saved in `agent_conversation_drafts.queue`, and comes back
  paused after a reload. A sent
  message shows as `sending` until the transcript has it, then `accepted`; `unknown` after 20 s.
- Stop writes Escape only while the run is working, because Escape answers a permission menu, and
  pauses the queue. `respond` rejects for terminal sessions.
- The first message of a new conversation must not be typed into a folder-trust or sign-in screen.
  Hold it until the agent is ready for input, and test that case.
- Resume and start use `openAgentTerminal` with the owning account. A second resume returns the
  running one. Leaders and workers can be read but not sent to or resumed: `send: false`.
- Closing a port never ends a process.

### C. Conversation screen (Codex) - `src/features/agent-chat/components/conversation/`

Tests: `tests/features/agent-chat/conversation/`. Report 05 is the design. `Conversation.tsx` exports
`Conversation({ conversation, port, draft, onDraftChange, onOpenInMonitor, onOpenFile, onResume, onPickTranscript })`,
all `Readonly`.

- Messages, reasoning, tool rows, diffs (reuse `src/shared/ui/code/diff/DiffView.tsx`), plan,
  markers, request cards, queue, composer, every state in `sampleSnapshots`.
- Read the port with `useSyncExternalStore`. Show a control only when its capability is set.
  Request cards must work from fixtures, although terminal sessions only use the `terminal` kind.
- Markdown without raw HTML, remote images or a new dependency: paragraphs, headings, lists,
  tables, links, inline and fenced code. Links open through the app's existing external-link path.
- Newest at the bottom; follow only when already there; "Jump to latest"; keep the reading
  position when earlier turns load. A thousand items must stay smooth.
- The scrolling transcript carries `data-agent-terminal`. Every request button carries
  `data-agent-risk="write"`, and the card sits inside the transcript.
- Return sends, Shift+Return adds a line, IME composition never sends.
- Compact below 600px of its own width.

### D. Workspace (Codex) - `src/features/agent-chat/components/workspace/`

Tests: `tests/features/agent-chat/workspace/`. Report 06 is the design. When a row arrives whose
`previousId` is the selected id, move the selection to it. `ChatWorkspace.tsx` exports
`ChatWorkspace({ projects, host, selection, onSelectionChange, rail, renderConversation, onOpenInMonitor, onNewConversation })`,
and `ModeSwitch.tsx` exports `ModeSwitch({ mode, onModeChange, needsYou })` using
`SegmentedTabs`. `selection` is `{ projectPath: string; conversationId: string | null }`.
`renderConversation(conversation)` is a render prop, so this part never imports C.

- Sidebar: projects in the user's order with their conversations, status, search, archived
  filter, load more, rename, archive with undo, new conversation, swarm groups with the lead
  first, "Terminal only" rows that call `onOpenInMonitor`.
- Needs you: a list across projects of conversations whose status is `needs-you` or `failed`.
- Shell widths 760 and 1160px of its own width; below 760 the sidebar is a dialog. Reuse
  `SplitPane`, `ConfirmModal`, `SearchInput`, `ContextMenu`, `IconButton`.
- Not in this build: pins, side-panel redesign (use the `rail` node passed in), removing
  `AgentWorkspace`.

C and D keep their strings in one `labels.ts` per folder, in English, Chinese and Khmer, the way
`src/features/agents/components/monitor/monitor-labels.ts` does.

### Second pass on C and D (Codex)

The first versions work and are reviewed; patch them, don't rewrite them. The owner wants Chat to
feel like the ChatGPT or Claude apps, in Lazify's own style. Same scopes, test folders and rules.

**C, conversation.** One "copy" icon may be added to `src/shared/ui/icons/UiIcon.tsx`, following
that file's pattern.

1. User messages: a soft rounded bubble on the right, at most about 75% wide, no name header.
   Time and delivery small below; never show "Sent". Agent replies: plain full-width text, with
   the name only where a turn starts.
2. Copy uses the new copy icon, not the download one. Under a message, show it on hover and
   keyboard focus, and always on touch.
3. Consecutive reasoning, tool and file-change items of one turn collapse into one row that sums
   them up ("Ran 1 command, read 1 file, edited 1 file") and opens to the list. Running and
   failed steps stay visible outside it.
4. In the list: an icon by tool kind and plain words (Searched, Read, Ran, Edited, "Used linear:
   get issue"), never raw names such as `mcp__linear__get_issue`. No green "Completed"; words only
   for running, waiting, failed, declined and stopped. "4.2 s", not "4200 ms". The app's chevron,
   not the browser's triangle.
5. Composer: one rounded box, larger text area on top, and a row below with the status at the
   left and Stop and Send at the right. Don't show "Ready". In an empty conversation, place it
   with the heading near the middle, with the placeholder "Ask anything about <project>".
6. `candidates` is now `TranscriptCandidate[]` with a title and time. Show each as a selectable row
   with title, relative time and account, never a session id. Hide the composer meanwhile and
   say why.
7. Edit and Remove on queued messages work while a request is pending.
8. Buttons in this pane in normal case, not spaced capitals.

**D, workspace.**

1. "Loading" shows only for a project with no rows yet. Coalesce bursts of change events (about
   300 ms).
2. "Needs you" reads only the first page of each project; the host lists running ones first.
3. Rows are two lines: title with a fixed-size status icon at the end, then agent, account and a
   short relative time. Use the status icons of
   `src/features/agents/components/monitor/MonitorFilters.tsx`, not typed "!" and bullets, in rows,
   project headers and swarm groups. Status in words only for Needs you, Failed and Terminal only;
   the full status stays in the accessible name. A real chevron icon for swarm groups.
4. The Needs you button shows its count while closed, from the rows already loaded.
5. "Conversations", not "Threads", everywhere, in all three languages.
6. The more button is clearly visible on hover, focus and the selected row.
7. `aria-pressed` on the Needs you and Archived toggles.
8. `readonly` for the array input of `useConversations`. Test 1, 2 and 4.

### New conversation screen (Codex, workspace scope)

- `ChatWorkspace` gets an optional `newConversation?: ReactNode`. While set, it fills the main pane
  instead of the selected conversation, and no sidebar row is marked current.
- `NewConversation.tsx` in the same folder exports `NewConversation({ projects, projectPath, agents,
  onProjectChange, onStart, onCancel })`. `agents` is `AgentDescriptor[]`; `onStart(input:
  NewConversation)` (the contract type) returns a promise.
- It looks like the empty conversation: a heading, then one large rounded message box near the
  middle. Under the text: project, agent and account pickers as small selects, and Start at the
  right. Only Claude and Codex are offered; an agent that isn't installed is shown disabled with
  the reason. The account list comes from the same place as
  `src/features/agents/components/agent-picker/AccountChoice.tsx`; reuse that component if it
  fits. Remember the last agent used.
- Return starts, Shift+Return adds a line, IME composition never starts. While starting, show it
  and block a second start. When it fails, keep the text and say why.
- Text typed here survives switching project, agent or account.
