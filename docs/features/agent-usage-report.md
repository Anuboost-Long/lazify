# Agent usage report

## Corrected accounting

The report keeps usage separate by provider and profile even after a CLI
cleans up old transcripts. All token statistics, recent charts, derived
blocks and budget calculations use corrected transcript counts only. Live
provider quotas have their own source. Usage is an estimate of local activity,
not an invoice.

The old implementation counted each Claude assistant line and retained the
largest total seen on each day. A streamed response could contribute its
input and cache reads several times. A smaller corrected scan could never
win against a previously inflated day. Version 4 replaces that calculation
and leaves the old files intact.

- `usage/transcripts.ts` resumes at a byte offset. It retries an incomplete
  final JSON record on append without saving transcript text. An observed
  file shrink or same-size rewrite with a new timestamp triggers a rescan.
- `usage/claude-messages.ts` stores the latest complete usage by message ID
  within each file, including downward corrections. Across files within
  one profile, current copies win, then latest timestamp and file mtime.
  The final event determines the UTC day, hour and session cutoff. Records
  without IDs count individually. Two profiles may have identical message IDs.
- `usage/scan.ts` checks Claude parser version 2 and Codex parser version 2.
  The first scan reparses readable files. Later scans reuse compatible
  cursors. Codex keeps its cumulative token deltas and last-turn fallback.
- Corrected files that disappear still contribute daily and all-time counts.
  They supply no active limit, session or block. The corrected file grows
  with history. Conflicting Codex copies, ID-less records or changing
  the signed-in person in one home cannot be reconciled reliably.
- `agent-usage.ts` serializes activity and manual refreshes so they cannot
  apply the same tail in parallel. `usage/summarize.ts` computes the report.
  Work includes input, output and cache writes. Cache reads are separate.

## Legacy history

The read-only archive in `usage/day-store.ts` supplies `LegacyUsage.tsx` in
the Usage overview. An old date never enters corrected totals, limits or
charts. For each profile and date, prefer a profile-keyed day, then version
3 per-file records under that exact transcript root, then Claude's per-home
stats report. Keep provider-wide readings under **Account unknown**.
Flag overlap with corrected data or, for unassigned rows, scoped readings.
Recovery may be partial. Display full values without estimating a remainder
or adding them together. The archive is shared across profiles. Legacy
numbers may be inflated. Unsupported formats and nonmatching paths remain
on disk and are not imported.

There is no reliable date of first profile use in the account schema.
Neither an earliest surviving session nor a file modification timestamp
proves when profiles became possible. No old dates are automatically
restored into Default. Rollback can use the original files as they were.
Keep the version 4 file separately for corrected history after the upgrade.

### Codex limit freshness

Named profiles can show limits from their own token_count events. On each
refresh, recheck the latest snapshot's resets even if the file is unchanged.
Keep a valid weekly window after a session reset, then fall back to the
profile's budget or no limit once all windows expire. The panel now requests all providers on open and puts open tabs first.
Activity refreshes still request just the affected provider.

### Persistence and consumers after the upgrade

The app data folder comes from `src/platform/folders.ts` through Chain.
`src/shared/lib/db/schema.ts` defines five migration steps for prompts,
context, tasks, runs, events and diagnostics. `src/platform/database.ts`
adds step six for the Electron import log. None stores usage or budgets.
The usage flow is independent of SQL.

| File | Shape and consumer |
| --- | --- |
| agent-accounts.json | accounts-store.ts reads account IDs, labels and active ID. agentHomes resolves Default and configured homes. Activity and session readers also use these homes. Usage never chooses ownership from the active ID. |
| agent-usage-corrected-v4.json | New version 4 store keyed by provider:accountId and file path. Includes cursor metadata, daily/hourly counts, Claude message IDs with final counts and timestamps, Codex cumulative cursor and reported windows. |
| agent-usage-corrected-v4-recovery.json | Separate v4 history when the primary is incompatible or unreadable, also retained if the primary disappears or is empty. |
| agent-usage-cache.json | Legacy version 3 file slices, read-only. |
| agent-usage-days.json | Legacy unversioned provider or account daily high-water totals, read-only. |
| agent-token-budgets.json | Flat key → token count, optionally suffixed with #5h. agent-limits-store.ts reads and edits one key at a time. |
| CLI-owned files | usage/transcripts.ts reads JSONL, day-store.ts reads Claude stats-cache.json. The existing API readers supply Default live limits. None is rewritten by the upgrade. |

The report goes from agent-usage.ts through platform/agents.ts, lazify.ts
and lazify-api.ts to use-agent-usage.ts. AgentsPage supplies open agent IDs.
The hook refreshes on open, activity, manual refresh and budget edits.
AgentUsagePanel and UsageRows render the report and route budget edits back
through setAgentBudget. Custom commands keep their existing budget keys.

Budget keys stay bare for Default and use provider:accountId for named
profiles. Budget settings do not establish usage ownership. Provider
selection, credentials, access permissions and SQL schema are unchanged.

The Electron importer follows the JSON_STORES list in electron-profile.ts
and import-files.ts. It imports valid budget JSON only into an absent target.
It does not transfer usage cache, days, account homes or credentials. The
separate Chain upgrade operates only on files already in Chain app data.
No new import, SQL schema change, permission or credential access is required.

Tests in tests/shared/lib/agents/usage/upgrade.test.ts use temporary app
folders and cold module reloads. They cover version 3 before profiles, mixed
homes, partially upgraded caches, overlapping dates, removed files, refreshed
transcripts, damaged JSON, unknown formats and Electron budget import.

### Statistics and limit corrections

Show session, today, seven days, all time, work and cache reads independently
of meter availability. Make expanded history accessible even without recent
chart bars. Count matching Codex copies once within an account. Count cumulative
deltas after a baseline, including events without last_token_usage. Ignore unrelated named limit pools. Prefer
reported windows over local estimates and never invent a reset or full
allowance after expiry. Show the reading time, expire windows in the open
panel, and keep budget estimates separate. Verify with isolated transcripts
and rendered modal tests without changing existing day or migration keys.

### Profile selector

AgentUsagePanel in the Usage rail and modal should show one account at a
time. Resolve the initial choice from listAgentAccounts when present in the
report. Only a user action in the Usage panel changes the local selection.
Keep it through manual and activity refreshes, fall back to Default when the
selected profile disappears and close details when switching. Group by stable
account ID, including the implicit Default. Only show providers with usage,
a reported window or an existing budget. Show an empty state if none qualify.
The selector must never write the launch preference. No schema, permission,
scanner or shared control changes. Cover both layouts and refresh paths in
tests/features/agents/usage-profiles.test.tsx.

Implemented in use-usage-profile.ts and AgentUsagePanel.tsx. The selector
uses the translated Account label and appears when the report contains
multiple profiles. Switching is local to the open panel. Refresh continues
to scan all profiles and activity still updates one provider. If the account
directory cannot be read, the menu uses report IDs. The limit sources,
history storage and migration rules are unchanged.

### Regression coverage

The Claude fixtures cover interleaved IDs, duplicates, final values lower
than interim readings, UTC boundaries, split numbers and UTF-8, overlapping
refreshes, parser invalidation, deletion, reload and copied messages.
One synthetic file has 31,588 lines and 13,864 IDs to exercise chunking.
Another fixture has three older Claude days and 64 older Codex days with
no proof of ownership. Neither uses a production profile. Profile selector
tests cover scoped and unknown archive rows and provider-specific refresh.

### Rewrite and overlap acceptance criteria

A rewrite must preserve previously observed stable IDs that disappear, while
a surviving ID can be corrected downwards. A removed message contributes
only to historical counts. Reconciliation must be scoped to one provider
and account and work across copies, appends, reloads and concurrent refreshes.
The read-only archive must keep full legacy context for overlapping dates,
including unassigned provider totals, without adding those amounts to
corrected counts or claiming a numeric remainder. Verify with synthetic
files only. No changes to accounts, launch behaviour or access.


Version 4 adds optional rewrite metadata without changing legacy files.
The scanner verifies a SHA-256 digest of all prior chunks before resuming
a growing transcript. This costs linear reads on file changes. Unchanged
size and mtime still skip the file. There is no retention cap.

### Independent review follow-up

Codex parser 2 records token events and optional session_meta.payload.id
within each account. Identical observations with the same rollout ID
contribute once across files. Different IDs stay separate. Without IDs,
matching timestamps, counts and occurrence order are only a heuristic.
The estimate warning covers these matches, anonymous Claude lines, older
aggregate history and unresolved replacements. Limits still come from live
files and existing provider readers. An opening or reset balance without
last_token_usage anchors later deltas and adds no turn by itself.

Compatible v4 files with old cursors are rescanned when available. Old
Codex days without underlying events can only be retained as estimates.
Missing days survive truncation. A replacement takes precedence on its
own dates. Overlapping observations without a safe identity can leave
gaps and the latest unresolved daily snapshot stays outside totals.
Stable Claude message IDs still support individual downward corrections.
The ledger grows with paths, observations, retired records and copies.

An incompatible or unreadable primary ledger stays intact. The recovery
ledger is independent and never summed with the primary. Once a readable primary
with history is available on restart it takes priority, leaving recovery data
separate. If neither ledger is usable or saving fails, the UI warns of
volatile history. There is no automatic merge or destructive repair.
Synthetic coverage lives in usage-risks.test.ts, upgrade.test.ts and
the rendered usage panel and profile tests.

### Corrected-ledger transition checks

The scanner sets `baselineIndexComplete` after parsing a Codex file from
the beginning. A parser-2 slice with older aggregate days and no such marker
gets a full read when the file is available, even with an unchanged cursor
or a partial baseline index. Confirmed opening balances stay outside totals.
Disjoint days survive. Without a readable source, old aggregates remain
estimates. Before retiring Claude observations the scanner drops older
anonymous entries already superseded on the same day in that file.

The cache checks Codex event collections and cached quota windows before
selecting a ledger. Synthetic tests in tests/shared/lib/agents/usage/usage-risks.test.ts
cover damaged collections, recovery writes and retries, primary restoration,
and named-profile quota expiry with unchanged file metadata and budget fallback.

### Refresh consistency, recovery and read costs

Each changed file is scanned into a candidate slice. A short read, I/O
failure or change in size or modification time across the scan leaves the
committed cursor and historical observations intact. The report flags that
account as uncertain, omits that file from live windows and session figures,
and continues with the other files and accounts. A subsequent refresh retries.
A continuously changing file may lag until a stable scan completes. This
check does not provide an atomic filesystem snapshot.

On cold load, an absent or empty primary defers to a valid recovery ledger
with history. Empty account maps and unused zero-byte cursors alone do not
establish history. Archived observations still count after truncation.
Recovery stays flagged and writes continue there. The two stores are never
added together or automatically copied over each other.

On growth the old and new SHA-256 checksums share a pass over the observed
file. Every previous byte is verified, including the last partial block.
The parser reads the tail separately, including any pending fragment.
For a 24,200,000-byte synthetic prefix and a 113-byte append, the fixture
measured 24,200,226 bytes returned by the read API, down from 48,400,226.
This measures requested data, not native disk traffic or wall-clock time.
Verification remains linear in file size, using 1 MiB chunks and a small
digest per chunk. A cold scan or rewrite also parses the entire file.

The metadata fast path skips a compatible cursor when both size and mtime
match. A same-length edit preserving mtime can remain invisible until a
later observable change forces verification. Even a later append checks
the whole prefix. Sampling only the tail would miss early edits. Avoiding
that cost reliably would require a trustworthy source of change information
or immutable ranges from the platform.

## Per-model limits and tokens (2026-12-19)

Some Claude plans report no 5-hour window and instead a second weekly limit
that covers one model (seen on a Max 20x "Ultra" account: `limits` holds
`weekly_all` and a `weekly_scoped` entry for Fable). `claude-usage-api.ts`
reads every `weekly_scoped` entry with a model name into `scopedWeekly`;
`summarize` adds each as a weekly window carrying `scope`, and the panel
names it ("Limit left · 7d · Fable"). The 5-hour row stays absent when the
account reports none.

Tokens are also split by model family ("claude-fable-5-2" is "Fable").
Each Claude turn now keeps its model in the ledger (`ClaudeMessage.model`,
Claude parser version 3), `claudeAccount` returns `modelDaily`, and the panel
lists today, 7 days and all time per family. Limits:

- The parser bump re-reads every Claude transcript still on disk once.
  Version 2 slices of transcripts that are gone stay in the totals but have no
  model, so a family's all-time figure covers only turns whose model is known
  and can be lower than the account total. Turns with no `claude-` model id
  are in the total only.
- Not seen in the app: the Fable bar and the model rows on a live reading.
  The `limits` shape was taken from the copy Claude Code saves in
  `.claude.json`; the live answer is assumed to match it.
