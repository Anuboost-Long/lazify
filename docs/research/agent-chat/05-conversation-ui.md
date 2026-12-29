# Agents / Chat conversation draft

Research only. Codex workers own presentation. Claude workers own functionality for both providers. The designs below are proposals, including all event names and availability assumptions.

## Verified inputs

- Lazify already routes tab selection, waiting indicators and file opening through the workspace. A hidden terminal stack can compete for the Monitor renderer (src/features/agents/components/AgentWorkspace.tsx:147–179). The monitor launch form uses a soft surface, divided header and bordered rounded controls (src/features/agents/components/monitor/SwarmLaunchModal.tsx:130–175).
- src/styles.css:8–36,201–250 defines theme, accent, semantic colors and typography. The reduced motion rule at 418–424 concerns mic bars. Chat needs its own motion handling.
- docs/features/agent-accounts.md:13–28 and src/features/agents/AGENTS.md:12–45 bind restart and resume to the owner and place sign-in in the agent terminal. Live Codex usage is Default-only (same instructions, line 61). The assistant's special approval behavior at lines 77–83 is specific to that flow.
- AGENTS.md:7–12 requires Chain for native access. Shared component evidence appears below.
- Prior art only. [Claude Code interactive mode](https://code.claude.com/docs/en/interactive-mode#queue-messages-while-claude-works) supports typing ahead during work. Adopt explicit queue feedback and make dispatch timing visible. [Codex app introduction](https://openai.com/index/introducing-the-codex-app/) provides a comparison for project conversations. Keep Lazify's project and session navigation instead of adding a second project list. Neither product establishes Lazify runtime capabilities or visual requirements.

## Recommended surface

Use one selected session in the existing workspace. Monitor remains the wall. Switching views preserves the run, selected project, draft, queue, reading position and pending requests. Never mount another terminal to feed Chat. Show project, session, provider and account even when reached by deep link. Switching projects restores that project's selection. New chat inherits the selected project and asks for an available agent and account. Never carry context across projects implicitly.

Wide pane, illustrative data, brackets denote actions.

~~~
[Monitor | Chat*]  Lazify / Fix retries    Claude Code · Work    [Find] [More]
-----------------------------------------------------------------------------
  You · 10:21                                                  [Copy message]
  | Fix retry handling and test it.   [retry.ts]

  Claude Code · 10:21
  > Reasoning summary
  v Plan · 1 of 3 complete
    [x] Locate loop    [>] Bound retries    [ ] Run tests
  > Searched for retry · 6 matches
  v Edited src/retry.ts   +1 -1                     [Open file] [Copy patch]
    @@ -18 +18 @@
    18    - while (true) {
       18 + while (attempts++ < limit) {
  +------------------------------------------------------------------------+
  | Allow this command?   Lazify / packages/core · Work                     |
  | npm test -- retry                                                      |
  | Runs the retry tests.                         [Decline] [Allow once]   |
  +------------------------------------------------------------------------+
-----------------------------------------------------------------------------
  Waiting for approval                                    [Review] [Stop]
  1 queued · Check cancellation                           [Edit] [Remove]
  +------------------------------------------------------------------------+
  | [retry.ts x]   Ask a follow-up                                         |
  | [+] [Model] [Effort] [Work] [Permissions]                      [Queue] |
  +------------------------------------------------------------------------+
~~~

Narrow pane, 320 CSS px. Toolbar wraps before labels collide.

~~~
[Monitor | Chat*]       [Find]
Lazify / Fix retries     [More]
Claude Code · Work
-------------------------------
You                    [Copy]
| Fix retry handling.

Claude Code
> Plan · 1 of 3 complete
> Edited src/retry.ts
  +1 -1
v Running npm test -- retry
  2 tests passed
  [Copy output] [Show more]

       [2 new updates]
-------------------------------
Working                 [Stop]
[1 queued]    [Ask before edits]
+-----------------------------+
| Ask a follow-up             |
| [+] [Settings]      [Queue] |
+-----------------------------+
~~~

Use a min-height-zero scrolling center between intrinsic header and footer. Align both speakers on one left edge within a centered 840px column, 24px gutters down to 12px below 600px pane width. Use bg-bg, text-text, text-muted metadata, font-body 14/22 and font-mono 13/20. User text gets a bg-soft inset and accent rule. Agent prose sits directly on the canvas. Reserve rounded-lg border-border panels for decisions, composer and expanded technical content. Use bg-accentSoft and text-accent for selection, focus-visible accent outline with offset, text-success/warning/error plus icon and words for outcomes. Check contrast in both themes and every accent. Let copy actions remain reachable without hover.

Below 600px consolidate settings in a labeled dialog with current permissions visible outside. Queue becomes a count opening the same list. At low heights collapse metadata and limit input growth to 25% of pane height, leaving the active request scrollable. No page-wide horizontal scrolling. Wrap paths, allow local horizontal code/table scrolling with keyboard access. No fixed-height text rows.

## Transcript and English strings

Use an ordered list of turns with named articles, speaker, local time and optional model details. Preserve chronological block order within turns, including assistant text before and after tools. User messages preserve whitespace, file references and attachment names. Show “Sending…”, “Sent”, “Delivery unknown” or “Couldn’t send” from acknowledgements. Offer “Check status” for uncertainty and “Edit and retry” for confirmed rejection. Keep local IDs stable across acknowledgement.

Render agent Markdown with safe links, lists, tables and fenced code. Disable raw HTML, remote embeds and command links. Offer “Copy code” and language label. Stream deltas into the current block at most once per frame, freeze completed blocks and keep unfinished fences literal until parseable. No simulated typing. Show “Working…” during silent intervals. Only show provider-published “Reasoning summary” when present, collapsed to a label and optional duration. Expand to public summary text. Never infer hidden thoughts or expose private traces.

Tool rows have a disclosure button, outcome, short target, optional elapsed time and independent copy/open actions. Enter or Space toggles aria-expanded. Preserve expansion through updates. Consecutive successful reads/searches may fold into “Explored {count} items” with individual rows beneath. Keep writes, failures and decisions visible. Parallel tools retain start order and update by ID. States are “Queued”, “Running”, “Waiting for approval”, “Completed”, “Declined”, “Stopped”, “Failed” and “Status unknown”. Auto-open a concise failure reason once, respecting manual collapse.

| Kind | Closed example | Expanded details and actions |
|---|---|---|
| Command | Running npm test / Ran npm test · exit 1 | Full safe command, working directory, stdout and stderr labels, exit status, duration, “Copy command”, “Copy output”, “Show earlier output”, “Follow output”. Tail independently only while at bottom. |
| File edit | Proposed edit / Edited retry.ts · +4 −2 | Full relative path, create/delete/rename or modification, patch and outcome. Distinguish proposed, applied, rejected and failed. |
| Search/read | Searched for retry · 6 matches / Read retry.ts | Query, scope, filters, file and line snippets, “Open at line”, “No matches”, “Show more”. |
| Web | Searched the web / Read example.org | Query, destination, returned excerpts, source titles, “Open link” with visible host. Show “No sources returned” when empty. |
| MCP | Called {server} / {tool} | Server identity, sanitized arguments and result as selectable formatted text, resource labels and error. No executable output. |
| Subagent | {name} · Running · 2 tasks | Delegated prompt, scope, progress, last public response, result, “Open session” and return link. Surface child decisions with owner. Avoid recursive transcript nesting. |

Unknown tools fall back to “Tool activity” and safe text. Label incomplete data “Output truncated” or “Details unavailable”. Never synthesize success from missing output.

Default inline diff is unified with hunk headers, line numbers, +/- and accessible “Added”/“Removed” labels. Offer “Side by side” above 760px when both columns fit, “Unified”, “Show unchanged lines”, “Copy patch”, “Open file” and “View full diff”. Group by file, expand first changed file on request. Load large patches by complete hunks with explicit ranges and “Load next hunk”. Provide plain patch view for malformed or oversize hunks. Binary changes show metadata and “Binary file”. Label historical patches “As recorded” and distinguish current workspace links. An incomplete approval preview must link to the complete change before allowing review to finish.

“Plan” shows latest revision, active step and “{done} of {total} complete”. Expand to ordered steps, optional rationale and “Previous versions”. “Tasks” uses read-only check indicators with Pending, In progress, Blocked, Done or Skipped, blocker detail and owner. Do not count skipped as done. Keep stable task IDs. Plan acceptance uses a real request only. End with final answer then “Completed in {duration} · {files} files changed · {tests} tests passed”, omitting unknown fields. “Review changes” opens recorded patches. “Turn details” shows model, account, timings, usage and failures where reported. Count distinct files and reported test results only. Preserve partial work under interrupted and failed summaries.

## Decisions

Inline card stays at the requesting block. Persistent footer says “Waiting for approval” or “Answer needed” with “Review” and request count. Review jumps to the oldest pending heading. Never duplicate actionable controls. Show project, account, originating agent, exact operation, scope, reason, consequences and full reviewable arguments or patch before actions. Use “Allow this command?”, “Allow changes to {file}?” or “Allow {server} to run {tool}?”. Offer “Decline” and “Allow once”. Show “Allow for this session” only with precise provider scope and explicit confirmation. No default approval, global Enter, countdown acceptance or inferred permission. If essential details are missing, offer “Review in Monitor” only when actionable there and block inline allow.

Questions show provider text, “Question {n} of {total}”, labeled radios or checkboxes, choice descriptions, “Other” text when supported, or multiline answer. “Back”, “Next”, “Submit answer”, optional “Skip”. Validate “Choose at least one option” or “Enter an answer” inline and focus first invalid field. Keep partial answers per request. Composer submissions never answer questions.

On submission lock that request, show “Sending decision…” and await acknowledgement. Replace with immutable outcome, scope and time or recorded answer. On stale, expired, cancelled or externally answered requests show “No longer pending” and refresh. On failure “Couldn’t send decision” with “Check status”, then “Try again” only if still pending. Show subsequent requests individually.

## Composer and state rules

- Empty prompt “Ask {agent} about {project}”. Grow from one to eight lines. Enter sends, Shift+Enter inserts newline, Cmd/Ctrl+Enter also sends. Ignore shortcuts during IME composition and candidate confirmation. Disable blank sends unless attachment-only is supported. Preserve draft until accepted or queued.
- “Attach files” via picker, drop or paste. Preview name, type, size, optional image thumbnail, “Preparing…”, “Ready”, “File too large”, “Unsupported file”, “File unavailable”, “Retry” and “Remove”. Block submission with unresolved items. Show actual limits. Confirm external project scope. Revalidate changed files before dispatch.
- @ opens “Find project files” with relative paths, keyboard selection and removable reference chips. Explain whether content or a path will be shared. / at prompt start opens “Commands” with advertised names, descriptions and argument hints. Selection inserts for review. Never auto-execute. Both show “Searching…”, “No results” and retry. Up/Down navigates, Enter accepts, Escape dismisses, Tab exits. Keep textarea focus with accessible active option.
- “Model”, “Effort”, “Account”, “Permissions” show effective values and supported choices. Label changes “Next message” or “Requires a new chat”. Account locked after launch with “Start new chat with another account”. Confirm expanded permission scope. Preserve prior settings on rejection. Hide unsupported optional controls and explain locked values.
- Busy Send becomes “Queue” alongside a separate “Stop”. FIFO entries snapshot prompt, attachments and settings. “Queued · sends after this turn”, “Edit”, “Remove”, “Pause queue”, “Resume queue”. Edit in place with “Save” and “Cancel” preserving the main draft. Lock dispatching item. Dispatch one after confirmed success and validation. Pause on pending decisions, stop, failure, identity change or lost connection. Require explicit resume after disruption. If queue unavailable allow drafting only. Stop targets active turn once, shows “Stopping…” until confirmed. Never imply rollback.

| State | Visible copy and behavior |
|---|---|
| Empty | “Start a conversation in {project}” with “Explain this project” and “Review recent changes” inserting editable prompts. Focus composer for explicit new chat. |
| Loading | “Loading conversation…” with static placeholders, busy region, no send. History fetch failure offers “Retry loading”. |
| Ready | “Send” enabled for valid draft. Keep last summary visible. |
| Streaming | “Working…” plus current activity, queue and Stop. Partial text remains selectable. |
| Waiting | “Waiting for approval” / “Answer needed”. Review and Stop remain available. Hold queue. |
| Interrupted | “Stopped. Changes may remain.” Show partial output, “Review changes”, “Continue” only for supported continuation, otherwise “New message”. |
| Failed | “Turn failed” with safe reason, “Show details”, “Copy error”, “Retry turn” after warning about repeated side effects. No automatic rerun. |
| Rate-limited | “Usage limit reached” and localized “Try again {time}” only with authoritative reset. Keep draft, “Check again”. No automatic account switch or send. |
| Signed out | “Sign in to {account} in Monitor” with “Open Monitor” and “Check sign-in”. No credential input. |
| Disconnected | “Connection lost. Work may still be running.” Read cached text, draft locally, freeze decisions and dispatch, “Reconnect”. Reconcile before enabling actions. |
| Read-only history | “History only” with copy, find and “New chat”. Replace composer. “Resume” only when supported and owner verified. Historical requests are inert. |

Read-only dominates all mutation controls. Connectivity and identity gate live actions before turn state. Keep unresolved requests visible while blocked. A limit on sending need not disable valid Stop or decision actions. Never show live status for an unverified transcript.

## Reading and accessibility

- Restore per-session first visible block ID and pixel offset, expanded rows and follow preference. First live visit starts at latest. Follow within 48px of bottom unless scrolling upward, selecting, finding or reading an expanded row. Re-anchor after prepends, font changes, streaming reflow and composer resize. “Jump to latest” with unread block count resumes following. Never move keyboard focus on arrival.
- Page older turns via “Load earlier messages”. Window variable-height blocks with measured spacers and overscan. Keep focused, selected and pending content mounted. Offer paged reading without virtualization for assistive technology. Bound output previews, defer highlighting collapsed blocks and reconcile duplicate or missing events before appending.
- Cmd/Ctrl+F within conversation opens “Find in conversation”. Search authorized text across pages including collapsed tools and diffs. Show “Searching history…”, “{index} of {total}”, “No matches” or “Loaded messages only” when incomplete. Enter/Shift+Enter moves next/previous, loads target and expands ancestors. Escape closes and restores invoking focus. Coordinate with nested diff find so one shortcut has one owner.
- Copy selection normally. “Copy message” copies source Markdown or user text without chrome. “Copy turn” includes visible public prose and tool summaries. Explicit output and patch copies label partial ranges. Announce “Copied” only after confirmation or “Copy failed. Select the text to copy.” Never include hidden payloads.
- Focus order follows header, Find, skip links to pending request and composer, transcript actions, latest, status and Stop, queue, attachments, textarea, settings and Send. Provide “Previous turn” and “Next turn” heading navigation. Dialogs trap focus and return it. After decisions focus outcome if focus was inside. Escape closes the innermost overlay only. Keep visible focus clear of sticky regions.
- One polite atomic status region announces start, grouped activity transitions, pending count, delivery, completion and stop once. Use alert for blocking errors once. Transcript itself is not live. No token, timer or repeated history announcements. Reduced motion disables smooth scrolling, shimmer, spinner rotation and disclosure transitions.
- Translate all chrome, accessible names and statuses with complete i18n keys and locale plural rules for English, Chinese and Khmer. Preserve user text, commands and paths. Use locale dates, flexible line height, grapheme-safe clipping, language-aware wrapping and fallback fonts. Test Khmer marks, Chinese IME, long translations, 200% zoom and keyboard-only use in light and dark.

### Announcement examples and recovery focus

| Trigger | English announcement | Focus |
|---|---|---|
| Send accepted | “{agent} started working.” | Keep the composer ready for a follow-up. |
| Queue accepted | “Message queued. Position {position}.” | Keep focus in the composer. |
| Request received | “{agent} needs approval in {project}. Use Review to respond.” or “{agent} has a question.” | Leave the current task undisturbed. Review moves to the request heading. |
| Stop acknowledged | “Turn stopped. Queue paused.” | If Stop disappears while focused, move to the interrupted summary. Omit the queue sentence when empty. |
| Failure | “Turn failed. Review the error.” | Preserve draft focus. A user-initiated review focuses the error heading. |
| Reconnected | “Connected. Checking session status.” | Keep the reading anchor until reconciliation finishes. |
| Final answer | “{agent} finished. Jump to latest to read the answer.” | Omit the second sentence when already following. |

## Component handoff

Verified shared candidates under src/shared/ui. Proposed bindings below.

| Reuse and source | Props and limits |
|---|---|
| SegmentedTabs.tsx:8–28 | tabs with translation keys, active, onSelect, size compact for Monitor/Chat |
| IconButton.tsx:7–28 and Tooltip.tsx:16–28 | icon, title, aria-label, onClick, disabled. Hints are supplementary. |
| CopyButton.tsx:7–19,30–40 | value, label, copiedLabel. Current optimistic confirmation needs failure-aware handling before reuse for reliable copy. |
| form/SearchInput.tsx:9–22 | label, value, onValueChange, clearLabel for find |
| code/diff/DiffView.tsx:21–42,163–175,318 | diff, mode, fileName, showHunkHeaders, collapseUnchanged. Respect 3,000-row render cap and verify accessible line labels. |
| modal/BaseModal.tsx:8–19,67–92 | open, onClose, children, contentClassName for compact settings and review. Use a named dialog inside the modal, contain focus and restore it on close. Coordinate Escape with the shared handler. |

New Codex-owned presentation components and proposed props. Callbacks below consume Claude-owned actions where they affect runtime state.

~~~
ConversationPane(project, session, capabilities, state, onMode, onNew, onResume)
ConversationStatus(state, pending, onReview, onRecover, onStop)
TurnList(turns, cursor, anchor, unread, onEarlier, onAnchor, onLatest)
TurnArticle(turn, expandedIds, onToggle, onOpen, onCopy, onRetry)
MessageBody(speaker, blocks, delivery, streaming, onCopy, onLink)
ReasoningSummary(summary, duration, expanded, onToggle)
ToolRow(call, expanded, onToggle, onLoad, onOpen, onCopy)
ToolDetails(kind, payload, cursor, follow, onPage, onFollow, onNavigate)
PatchPreview(file, hunks, completeness, mode, onMode, onMore, onOpen)
ProgressList(kind, revision, steps, onHistory)
ApprovalCard(request, status, onInspect, onDecide, onRefresh)
QuestionCard(request, answers, errors, status, onChange, onSubmit, onSkip)
TurnSummary(metrics, outcome, changes, onReview, onDetails)
FailureNotice(error, actions, onAction, onCopy)
ConversationFind(query, results, coverage, onSearch, onMove, onClose)
Composer(draft, limits, busy, canSend, onChange, onSend, onQueue, onStop)
AttachmentList(items, onAdd, onRemove, onRetry)
SuggestionList(trigger, options, activeId, state, onSelect, onDismiss)
SessionSettings(values, choices, locks, onChange, onNewChat)
QueueList(items, paused, onEdit, onRemove, onPause, onResume)
ConversationAnnouncer(eventId, message, urgency)
~~~

## Claude functionality deliverables

| Surface | Data and events supplied by Claude workers | Actions supplied by Claude workers |
|---|---|---|
| Session | Project/root, provider, owner, run/session IDs, capability flags, effective settings, auth, rate and connection updates | List/select, start, resume as owner, open Monitor, refresh, reconnect, apply settings with effective boundary |
| Transcript | Paged snapshots, stable turn/block IDs, monotonic sequence, timestamps, public text deltas, block end, safe summary, turn outcome, usage, errors | Subscribe, replay from cursor, reconcile gaps, search across history, fetch around match |
| Tools | Typed start/progress/output/end, parent IDs, sanitized inputs/results, exit codes, source links, child session IDs, patch revisions, completeness, plan/task updates | Page output and hunks, resolve file/line, open authorized resource or child, retrieve full recorded diff |
| Decisions | Pending snapshot, request ID/version, scope, sender, allowed choices, expiry, answer schema, validation and resolution events | Validate, decide, answer, skip, check status. Reject stale or duplicate submissions across views. |
| Input | Provider command catalog, project file search, attachment limits and preparation events, settings options, draft and queue snapshots, delivery acknowledgements | Resolve references, prepare/revalidate attachments, save scoped draft, send with idempotency key, enqueue/edit/remove/pause/resume, stop and confirm |
| Recovery | Confirmed active turn, outstanding decisions, last accepted client IDs, retryability and safe diagnostics | Reconcile ambiguous sends, retry explicitly, continue when supported, report copy outcome through approved integration |

Claude owns authoritative state, authorization, redaction and dispatch across both views. Codex owns layout, local interaction, optimistic pending indicators, anchor measurement, validation hints, localization and announcements. Use fixtures for each state until contracts exist. Missing structured events mean history or Monitor fallback. Do not scrape terminal prompts into interactive approvals.

## Alternatives, checks and open decisions

Reject chat bubbles on both sides because code loses width. Reject always-expanded logs because results bury the next decision. Reject approval-only modals because background activity would interrupt typing. Reject silent queue replay because earlier work may have changed files. Avoid a separate chat process because it could diverge from Monitor ownership.

Before implementation sign-off, exercise a 10,000-turn fixture with delayed pages, concurrent tools, duplicate deltas, a patch over 3,000 lines, selection during streaming and a request resolved in Monitor. Verify no jump, duplicate dispatch, clipped decision or false success. Switch projects mid-draft, disconnect during Stop, reload with pending queue and test all state rows across locales and widths. These are proposed checks, not executed tests.

Open questions for the lead and Claude workers

1. Which provider versions support live attachment to existing runs, ordered replay, public summaries, Stop and resumable IDs? Which sessions must stay history-only?
2. Which permission scopes, expiry signals, child approvals and complete patch previews can be guaranteed per provider?
3. Can full-history search cover unloaded outputs, and what retention, redaction and attachment limits apply?
4. Should drafts and paused queues survive app restart? Default to memory per project/session/account until storage and recovery policy is agreed.
5. Can the shared copy and diff controls expose confirmed errors and accessible line descriptions, or should Chat supply local wrappers?
