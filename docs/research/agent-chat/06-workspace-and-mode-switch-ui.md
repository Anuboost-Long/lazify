# Agents workspace and mode switch

Research draft for the feature lead. No runtime changes. Lazify supplies the visual language. Codex workers own presentation and interaction, Claude workers own functionality. External products are optional prior art. No external product behaviour is assumed here.

## Verified locally

Paths starting with pages, components or hooks are relative to src/features/agents.

- docs/features/agents-views.md:3–26 retires Tabs and its shortcut, normalizes legacy monitorMode to true, preserves wall geometry and workspace selection, and specifies a Monitor tour. Lines 37–51 describe a thin strip, accent edge, compact Add panel and non-destructive layout changes. The document does not establish why Tabs was retired.
- pages/AgentsPage.tsx:70–87 hardcodes Monitor, scopes changes to the target project and maintains activity unread separately. Lines 125–146 handle run reveal. Lines 332–375 show attention toast, PageActions, SwarmAccess, tour replay, setup and hidden AgentWorkspace. components/AgentWorkspace.tsx:123–187 still renders picker, tab bar and rail content. Its explicit guard at 170–179 warns that even a hidden stack can take the shared terminal renderer.
- components/AgentMonitorGrid.tsx:233–265 renders selectable visible panels and an empty state. Lines 334–357 confirm closing a project’s panels and launch swarms. components/monitor/MonitorNavigation.tsx:31–40,74–75,104–128,157–168 expose project close and task/workspace controls, distinguishing ungrouped panels from leaders. Preserve actual navigation even where the views doc describes only All activity and operations.
- components/project-picker/AgentProjectPicker.tsx:94–98,142–191 selects by path and confirms using tab counts. AgentWorkspace.tsx:124–139 passes order, branch, sync, running and waiting information. Tab counts cannot establish how many conversations or live workers will be affected.
- components/AgentMonitorRail.tsx:42–119 includes Changes, Git, Files, Env, Tasks, Activity and Usage. components/AgentRailPanels.tsx:60–109,125–175 supports modal/rail hosts, script debugging, project tools and a separately visible preview. A script terminal is insufficient evidence of an interactive chat transport.
- src/styles.css:13–36,139–150,250–292 supplies semantic colours, body/mono type, Khmer leading and theme overrides. src/shared/ui/SegmentedTabs.tsx:8–28 accepts translation keys and compact sizing. src/shared/ui/split/SplitPane.tsx:5–30 supports persisted clamped panes.
- docs/features/keyboard-shortcuts.md:10–18 still lists the old switch. src/shared/lib/shortcuts.ts:4–20 still reserves switch-agent-view. A literal search of src found only that registry entry. This does not demonstrate an active handler.
- src/features/agents/AGENTS.md:5–24,28–45 requires account-aware launch, restart and history, swarm routing and Codex launch constraints. Keep those decisions behind the existing services.

- components/monitor/MonitorNavigation.tsx:44–68 uses horizontally scrolling pressed buttons and adds paths for same-name projects. components/project-picker/ProjectCardCollapsed.tsx:30–54 and ProjectCardExpanded.tsx:31–50 show compact attention indicators, running details and a reduced-motion bell treatment.
- src/shared/ui/SegmentedTabs.tsx:44–84 renders pressed buttons and truncates labels. src/shared/ui/split/SplitPane.tsx:124–158 already handles arrows, Home and End. docs/features/keyboard-shortcuts.md:26–32 reserves fixed combinations including Mod+F, Mod+Shift+F and Mod+Enter and rejects duplicates.

## Recommended shell

Put a compact [Monitor | Chat] in Agents PageActions beside a persistent Needs you count, Swarm and mode-specific Help. At constrained widths move secondary actions into More and put the switch on its own line. Keep the app sidebar independent. Show setup alone before sync. Default existing and new installations to Monitor, then remember explicit mode in a new preference. Leave wall persistence, Monitor tour flag and filters intact. Wait for preferences to hydrate before starting a visible Monitor tour. End the tour on mode exit. Never play Monitor steps over Chat.

Chat has one readable thread, one composer and structured requests, tool progress and diff links. Monitor retains the terminal wall and its controls. A second terminal tab layout would duplicate selection and compete for renderer ownership. A full-page chat per wall tile would multiply composers and shrink review space. A global replacement of Monitor would strand terminal-only runs. Avoid all three. Extract useful project actions and any still-used dialogs from AgentWorkspace, audit mounted effects, then remove the hidden branch and obsolete tab wiring after parity checks. Never unhide it as Chat or mount two terminal stacks. Keep the host that owns live runs above mode changes, with one visible renderer per run. Verify detach/reattach and resize before retiring the old branch.

### Layout sketches

Proposed thresholds measure available Agents content after app chrome and zoom. Collapse sooner if translated controls need more space. Brackets denote buttons. Asterisk denotes selection.

~~~text
Wide, 1160+ px, tools open
Agents            [Monitor|Chat*]                 [Needs you 2] [Swarm] [?]
Projects       [+ Sync] | Lazify / Fix sync   Codex · Work   | Changes  Files  [...]
[Search conversations]  | [Running]                 [Tools] | Lazify / main     [x]
v Lazify   !1    [+][…] |-----------------------------------| Project changes
  ^ Fix sync*   Running | You   Check the retry path        |  M sync.ts  +8 -3
  v Release       !1    | Agent Reading sync.ts             |  > Selected hunk
    Lead          Busy  |   > Read file      Done           |  - retry()
    UI            !1    |   > Edit sync.ts   [Review]       |  + retry(limit)
  • Tests         Done  |                           [Latest]| [Open file]
> Website  !1 •3 [+][…] | [Context: sync.ts   x]            |
[Archived]              | [Message Fix sync…] [Stop]        |

Medium, 760–1159 px
[Threads] [Monitor|Chat*]       [Needs you 2] [Tools] […]
Lazify / Release / UI          Waiting for approval
[Search…]   [+] | Request to edit styles.css       [Review]
v Lazify        | > Tool details
  Release / UI* | [Message UI…]                     [Send]
Open Tools replaces the list with its trigger and docks a panel
only when 440 px of thread remains. Otherwise use a dialog.

Narrow, below 760 px
[Threads]    [Needs you 2]  […]
[Monitor | Chat*]       [Tools]
Lazify / Release / UI       […]
Waiting for approval
-------------------------------
> Tool details
Edit styles.css?       [Review]
                       [Latest]
[Message UI…                 ]
[+]                     [Send]

Monitor, same header at every width
[Monitor*|Chat] [Needs you 2] […]
[Projects…] [Tasks…] [Layout…]
| Run A*    | Run B    | Tools |
| terminal  | terminal |       |
| [+ Add panel]                |
Narrow uses existing responsive wall and scrolling control strips.

Overlay contents, full width on narrow
[Back] Threads          [+ Sync]    [Back] Needs you 2      [All projects]
[Search…] [Unread] [Needs you]      [Approvals 1] [Questions 1]
v Lazify !1           [+] […]       Lazify / Release / UI · Work
  v Release !1                     Edit styles.css · 2 min  [Review]
    UI   Approval                   Website / Tests · Default
[Archived]                          Choose test target       [Open]

[Back] Tools · Lazify    […]        [Back] Review · Lazify / UI
[Changes] [Files] [More]            Codex · Work · request details
M styles.css         [Diff]         [Inspect diff] [Deny] [Allow once]
~~~

Wide starts with a 248 px list, flexible thread and optional 360 px inspector. Clamp list to 208–320 and inspector to available width, keeping at least 480 for the thread. Medium starts with a 216 px list. Closing tools restores previous list visibility. Narrow opens one modal surface at a time, drilling into review with Back. Preserve the originating list offset, focus, selection and unsent text through resize. Keep composer above the software keyboard, independently scroll long content, and confine horizontal scrolling to code/diffs. Preserve a reading anchor while streaming. Follow only at the bottom, otherwise offer Latest with new count.

## Selection and state transitions

Use a durable conversation key including project identity, provider, account and thread ID. Run ID is a temporary association. Give unsent conversations unique local IDs and atomically transfer drafts on successful creation. Keep mode, current project, current thread per project, wall target/filter, and inspector choice per mode/project distinct. Store drafts, attachment references, caret and scroll by conversation above both views for the app session. Clear only the acknowledged submission revision. Never send on switch. Do not persist sensitive text across relaunch without a storage decision.

| Event or state | Response |
|---|---|
| Loading / no projects / sync failure | Hold a stable shell while restoring. Show existing sync setup when empty. Retain usable projects on error and offer Retry. |
| Project selected / empty / removed | Restore its last valid thread or show New conversation and history. With no selection disable scoped tools. Removed projects get a recovery view with copy draft and resync. Never silently redirect input. |
| Monitor to Chat | Resolve exact target run first, expand its parent and reveal it. If no target use last thread for selected project. Terminal-only target gets an explicit unsupported view with Return to Monitor and Start separate chat. |
| Chat to Monitor | Reveal exact mapped panel and containing project/task, preserving geometry. If no panel, show project wall with a “No live panel for this conversation” return link. Keep Chat selection until explicit panel selection. No implicit launch, resume or binding to first panel. |
| Background events / direct links | Badges update without stealing focus. Explicit Open run reveals its owning surface. Return restores previous context. Ignore late loads for old keys. A closed run leaves its transcript and draft available. |
| New / starting / failed start | Project + opens provider and account choice with visible path and branch. Create draft first. Prevent duplicate starts. On failure preserve text, retry or offer account setup through existing flow. |
| Ready / sending / streaming / stopping | Show destination and send availability. While active allow drafting, show Stop for this run and expose Queue only if supported. Pending stop disables duplicates until acknowledged. Never equate closing a pane with stopping. |
| Waiting / blocked / offline | Show question or approval inline and in inbox. Explain disabled send, retain draft, offer reconnect. During uncertain delivery reconcile before retry. Keep last known content visibly stale. |
| Completed / cancelled / failed / history-only | Show outcome and readable history. Offer supported resume under original account or explicit new chat. Surface failure reason and retry scope. Missing transcript gets Retry and Monitor if live. |
| Reload / inconsistent mapping | Restore validated preference and selections after hydration. Ambiguous matches show a chooser with account and path. Do not infer ownership from titles. |

## Projects, conversations and operations

- Keep synced projects in user order, including empty ones. Show branch and full path on disclosure, disambiguate identical names with parent folders. Project name selects, chevron expands, + creates there, More includes branch controls, move up/down, pin project and Close all live sessions. Pinned projects lead in stable order. Preserve existing branch safety checks.
- Within each project list pinned conversations first, then recent activity descending with stable ID tie-break. Freeze row movement during keyboard navigation. Each row has title, provider/account detail, status icon and text, unread marker and reachable More. Use distinct Draft, Starting, Running, Waiting, Stopping, Done, Stopped, Failed, Offline and Terminal only labels. Needs you takes visual priority over running, unread is independent. Aggregate unique affected threads on collapsed ancestors. Inbox counts requests, explicitly labelled.
- Mark read through the latest visible message only when focused and at the end. Neither selecting a project nor marking read resolves a request. Keep Activity unread separate. Offer Mark unread. Search locally over loaded titles, project/path, provider, account label and worker names. Show scope, match count, breadcrumbs, Clear and no-match recovery. Include archived only by explicit filter. Filters intersect. Restore expansion after search. Keep selected thread visible in the main pane even if filtered out.
- Archive hides finished threads from recents and preserves history, pins and drafts. Offer Undo and Restore. Disable archive for active or waiting runs with explanation. Reappearing live activity restores visibility. Close all is distinct from archive. Confirm exact project/path, affected live sessions including hidden workers, pending requests and exclusions. Revalidate membership before acting, reconfirm changes, cancel by default, report partial failures per run and retry only failures. Preserve history and drafts. Exclude unrelated scripts and other projects. If safe coordinated stop is unavailable, disable with reason.
- Group each swarm by operation within project, lead first then workers in plan order with role, provider, status and individual unread. Selecting parent opens objective, progress, blockers and member links. Selecting a member opens only its conversation, read-only if direct input unsupported. No implicit broadcast. Show worker pins as shortcuts to canonical rows, deduplicate counts. Cross-project operations show local members plus labelled links to other projects. Keep completed members discoverable. Reveal in Monitor selects operation and exact member. Removing an empty Monitor workspace must not delete history.
- Needs you is reachable in both modes even when zero. Default to all projects, oldest unresolved first, with project, approvals and questions filters. Include manual terminal attention as Open terminal only. Review in place with project path, account, operation, worker, exact action, target, diff and provider-supported choices. No bulk approval or default affirmative focus. Open conversation is a separate navigation action. Dismissing leaves pending. Disable while submitting, reconcile resolved elsewhere, expired, disconnected and failed responses against authoritative state. Never auto-approve on reopen. Restore focus to next item or empty heading, then trigger on close.

## Tools and ownership

One active inspector at a time. Changes and Files stay prominent, More lists Preview, Terminal, Tasks and existing Git, Env, Activity, Usage and Debug where available. Label scope in header and close independently. Changes defaults to project baseline, with turn diff only when attributable. Files opens a path and line, with explicit Add to composer. Preview shows detected project URL and running state, start action if available, unavailable/error fallback and hide without stopping. Terminal offers a separate project shell where supported and Reveal agent in Monitor for agent PTYs. Tasks shows project tasks, with explicit links for associated operations. Never conflate task records with wall filters. For each tool handle loading, empty, stale, retry and permission denial. Clear old content immediately on scope change, guard late results, and confirm discarding dirty edits. Hide inactive preview input and stop hidden polling where safe.

| Codex UI component or reuse | Proposed inputs and callbacks |
|---|---|
| AgentsPage + PageActions + SegmentedTabs | tabs, active, onSelect, size compact. Reuse SwarmAccess, Tour, AgentNoProjectState and Toast. |
| Existing AgentMonitorGrid, MonitorProjects, MonitorTasks, AgentMonitorRail | Preserve existing props. Adapt target, active workspace, onSelectPanel and onCloseAll to shared selection and confirmation. |
| New AgentModeShell + SplitPane | mode, selection, availableWidth, onMode, onReveal, first, second, storageKey, minOtherSize, label |
| New ConversationSidebar and OperationGroup | projects, rows, selectedKey, counts, filters, expanded, onSearch, onSelect, onNew, onPin, onArchive, onRead, onCloseAll. Extract picker branch/sync/reorder actions without tab counters. |
| New ThreadHost boundary | threadKey, runId, capabilities, messages, draft, onDraft, onSend, onStop, onReview, onInspect, onRevealRun |
| New NeedsYouInbox and RequestReview | requests, scope, pendingIds, onFilter, onResolve, onOpen, onDismiss |
| New ChatInspector around AgentRailPanels | projectPath, threadKey, railTab, asModal, previewActive, onCloseRail, onOpenRun, onAttach, onRevealTerminal. Adapt existing script, changes and usage props. |
| Shared IconButton, Tooltip, ContextMenu, ConfirmModal, BaseModal, BaseBottomSheet | Named triggers, visible menu alternatives, scoped confirmations and focus return. Verify keyboard behaviour before reuse. |

### Claude functionality handoff

These are required contracts to agree, not claims of available APIs. Claude workers supply authoritative state and mutations. Codex workers render snapshots, own responsive layout, overlays, focus, transient drafts and filters, and exercise fixtures before integration.

| Area | Data and events Claude supplies | Actions Claude supplies |
|---|---|---|
| Identity and navigation | Synced projects, branch, account-labelled thread summaries, capability flags, run/panel/workspace mapping, restore-ready and removal events | Resolve/reveal target, sync, reorder, branch operations, persist validated preference and selection separately from wall |
| Index and history | Paged history, search coverage, stable IDs, timestamps, read cursors, pin/archive state, update and invalidation events | Load more, mark read/unread, pin, archive/restore, recover missing history |
| Conversation | Account-bound start result, local-to-durable ID mapping, ordered message/tool/diff events, delivery receipts, stop and reconnect state | Start, resume, send with deduplication, cancel, reconcile gaps, optionally queue |
| Operations | Membership, role/order, project ownership, progress, input rights, live close impact and changes | Launch/promote via existing guards, resolve member, scoped close with per-run results |
| Inbox | All-project pending snapshot, request ID/version, origin, exact payload, allowed decisions, expiry and resolution events | Refresh, answer or decide once against current version, reconcile races and route terminal-only requests |
| Inspector | Scoped changes and attribution, files, URL/process state, task links, PTY ownership and tool errors | Read/open/attach file, refresh diff, operate scripts, attach/detach shell, task actions and reveal agent |

Require snapshot plus ordered updates or equivalent reconciliation after reconnect. Deduplicate by durable IDs. Never derive approvals or structured chat from terminal colours or prompt text. Route native needs through src/platform and Chain SDK only. Missing capabilities require a separate SDK request by the feature owner.

## Keyboard, themes and language

- Reuse the existing remappable Mod+Shift+M entry only after both modes ship. Update its translated label, settings help, shortcut doc and retirement tests together. Bind once on Agents via useShortcut. Mod is Command on macOS and Ctrl elsewhere. Keep Mod+3 for Agents, Mod+backslash for app sidebar, Mod+N for workflow and Mod+P for file navigation. Leave registry navigation, assistant and zoom chords intact. No extra global defaults.
- Tab and Shift+Tab traverse landmarks and actions. Provide skip links to thread and composer. Enter/Space activates buttons. Keep the two native pressed buttons in Tab order inside a labelled group. Give translated labels a full row before truncation. In sidebar use native disclosure buttons and a roving row list with Up/Down, Home/End, Left collapse or parent, Right expand or first child, Enter open, Shift+F10 menu. Expose visible buttons for every action. Search Escape clears then returns to list. Escape closes only the top overlay. Trap modal focus and restore trigger. Arrow keys resize focused separators, Home and End select bounds. Offer Reset widths in More.
- Keep focus on mode trigger after switching, announce destination. Explicit row open focuses thread heading. Composer Enter sends only when ready and outside IME composition, Shift+Enter inserts newline. No shell interception inside PTY, preview, editors, composing input or modal decisions. Do not stream tokens into live regions. Announce status transitions and request counts politely.
- Use bg-bg, bg-soft, border-border, text-text and text-muted with a single accent edge, focus-visible outline-accent and icon plus text for warning/error/success. Check contrast across accents in dark/light and forced colours. Use static progress text under reduced motion, no sliding drawers, pulsing dots or smooth autoscroll.
- Translate all labels, aria names, tooltips, counts and confirmations with complete i18next messages for English, Chinese and Khmer. Use locale dates, plural rules and locale-aware search. Preserve original paths and user content. Allow wrapping, Khmer leading 1.75, no forced uppercase or fixed text heights. Test IME, long paths, zoom to 200%, and narrow touch targets of at least 44 px.

## Incremental delivery and checks

1. Ship shared selection and renderer ownership extraction behind unchanged Monitor. Test late restore, project filters, tour and terminal continuity. Remove hidden workspace only after auditing dialogs and effects.
2. Ship a read-only Chat history pilot behind an opt-in flag with explicit unsupported states, switch and return. Test exact run round trips, no new processes and legacy preference migration. Keep shortcut gated.
3. Ship project navigation, search, pins, unread and archive with durable metadata. Check duplicate names across accounts, empty and failed loads, hidden selections and restore.
4. Ship all-project inbox and inline review against real request events. Test duplicate decisions, expiry, offline recovery and terminal fallback before enabling interactive providers.
5. Enable new conversations, streaming, tools, stop and resume one provider at a time. Verify unsent drafts during mode changes, late acknowledgements, IME and disconnects.
6. Ship Changes and Files, then Preview, Terminal and Tasks independently as capabilities pass scope and focus tests. Verify project switches never expose stale tools.
7. Ship swarm grouping, member reveal and guarded Close all. Test filtered workers, concurrent joins and partial failure.
8. Enable general availability and remappable switch after testing all three widths, both themes, reduced motion, keyboard-only and all three languages. Update docs and tests with the lead. Rollback hides Chat while retaining Monitor layout and history.

## Acceptance walkthroughs for the shell

Use fixture projects with identical names and different paths, a solo terminal, two accounts, a swarm and a saved thread without a panel. These are proposed checks, not executed UI tests.

| Exercise | Expected result |
|---|---|
| Start with old monitorMode false, resize a panel, select a worker, switch twice during output | Monitor opens first. Same worker, dimensions and task return. One renderer owns input. No extra run or tour. |
| Type in thread A, inspect changes, follow an approval in project B, then Back | B shows its own scope. A retains draft, caret, reading position and inspector. Late B events cannot replace A’s content. |
| Select a saved thread, switch to an empty wall, then return | No automatic resume. Add panel remains usable. Return restores that thread until a user selects another target. |
| Open the same request inline and from Needs you, then resolve elsewhere | Both views update once. Count falls once. A stale Allow cannot apply to the next request. |
| Filter to one worker and close the project while membership changes | Impact lists hidden members, requires renewed confirmation and reports partial failures. Other project remains untouched. |
| Narrow a docked diff while focus is inside it, then dismiss | The same diff opens in a dialog, focus stays inside, Escape restores Tools. Returning wide restores the prior split. |
| Navigate by keyboard at 200% zoom in Khmer, compose Chinese text, then switch theme with reduced motion | Labels and marks remain legible. IME confirmation sends nothing. Status stays understandable without animation or colour. |

## Open decisions for the lead

- Which providers can map an existing PTY to a durable structured thread, and which support direct worker messages, resume or only history?
- What stable identity survives project moves, worktrees and account removal? Should pins and read cursors follow across devices?
- May drafts survive restart, and what retention and attachment rules apply?
- Can a project close safely interrupt part of a cross-project swarm? What happens to outstanding requests when its lead stops?
- Which request types can be resolved outside the originating session, and what is the authoritative expiry signal?
- Is full-history search required beyond loaded metadata? Which tool can attribute a change to one turn when workers share a checkout?
