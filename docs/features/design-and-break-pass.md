# Design revision and break-and-fix pass

Status: started 2026-12-27. Asked for by the owner: Codex workers on the CCGP account
revise the design properly; Claude workers (never on the AMN account) try to break every feature and fix
what they find. The lead reviews both and runs the whole test suite between waves.

Each feature gets both passes, in different waves, so a folder never has two workers at once.

## Design direction

**Changed by the owner on 2026-12-28. This comes before everything below it.** The bulk pass flattened
screens into plain lists and made them worse.

- Keep each screen's own items (tiles, cards, icon and colour) and enhance them. Don't replace them with
  one bordered list.
- One screen at a time: change it, show it in the running dev app, and wait for the owner's word before
  the next. No design swarms.
- Tools is the first: its tiles are back, wider, with a larger icon, readable text and a visible pin.

This is the settled version. Where `ui-detail-pass.md` says something different, this wins.

1. **Minimal is not empty.** The owner rejected a busy version and then a stripped one. Remove
   repetition and decoration; keep the structure that holds related facts together.
2. **The approved look** is the Home widget panel (`src/features/home/desktop/widgets/DesktopWidgets.tsx`):
   one quiet surface, `rounded-xl border border-border bg-soft/50`, hairline dividers, no shadow, no
   backdrop blur, no card inside a card. Floating layers (dialogs, menus, tooltips, toasts) may keep
   one restrained shadow, because they sit above the page.
3. **Radius scale**: `rounded-xl` for surfaces, `rounded-md` or `rounded-lg` for controls,
   `rounded-full` only for avatars, dots, switches, count badges and the existing segmented tabs.
   Neighbouring controls share one height.
4. **Type**: use `src/shared/typography`. Nothing under 11px except a number inside a badge. Normal
   case; no spaced capitals. One clear title and one main action per area. Hierarchy comes from size,
   weight and spacing before borders and colour.
5. **Alignment**: a list is one column of rows whose facts line up: name first, facts in columns,
   actions at the right edge. Say each fact once. Long names truncate with the full text in the title.
6. **Accent** means selected, primary or live, one signal per state. Warning and error are for real
   problems. Zero and "none" are muted. Colour is never the only signal.
7. **Icons identify** a kind of thing, a state, or a familiar action. Not the same icon on every row,
   none that only repeats the word beside it, none boxed for decoration.
8. **States**: loading, empty, error, pending, success and disabled all say what is going on and give
   the next step. Left-aligned in the same surface, not a large centred block. Never false success.
9. **Copy**: sentence case, active verbs, the same word for the same thing through a flow.
10. **Quality floor**: light and dark, 1180px windows and narrow panes, Khmer line height, visible
    keyboard focus, `prefers-reduced-motion`, 44px targets on touch, never `transition: all`.

Refine these, don't start them again: Home, Chat, the Environment ports section, the Workspace panes
and the Workspace project list. The owner has seen and steered them.

A count of raw `<button>` or of an odd class is a lead, not a target. A raw button that is a list
row or a tab is fine. A restyled raw control where `src/shared/ui` has one is not.

## Rules for everyone

- Read `AGENTS.md` at the root and in your area, and the `docs/features/` documents about your
  feature, including their "must not change" lists.
- Edit only what you own in the table below. For anything else, report the exact change needed and
  carry on.
- The tree holds a lot of uncommitted work. Read each file as it is now and patch it. Never commit,
  stash, reset, restore, check out, clean or delete someone else's file.
- The lead owns `src/i18n`, `src/styles.css`, `src/app`, `src/routes`, `src/platform/database.ts`,
  `package.json` and `docs/`. New words go in a `labels.ts` in your scope, in English, Chinese and
  Khmer, like `src/features/agents/components/monitor/monitor-labels.ts`.
- No new dependency. Native features only through `src/platform`. Small patches, no rewrites, no
  comments that restate code. Reuse `src/shared/ui` before writing any control.
- Don't start the app, `chain dev`, a dev server or a build. `chain dev` opens the owner's real data.
- Don't use the `app_*` tools: the running Lazify is an older installed build, so it proves nothing.
- Finish with `npm run typecheck` and only the test files for your scope. The lead runs the whole
  suite. Errors in someone else's scope are not yours to fix.
- Code Atlas is switched off for launch and is not part of this pass.

## Rules for design workers (Codex)

- Change looks, layout, hierarchy, states and copy. Don't change data flow, handlers, validation,
  confirmations, permissions, shortcuts, `data-tour`, `data-agent-*`, test ids, accessible names or
  existing translation keys.
- Before editing, look at your screens as a whole and write down the few things that hurt them most.
  Fix those first, on the most used screen first. Don't sweep classes.
- Keep terminal, editor and split-pane sizing as it is.
- Don't edit tests. If one fails because of an intended visual change, report its name and why.
- The `src/shared/ui` worker may change how a component looks, never its props, exports or behaviour:
  every other worker depends on them. It may add an optional prop.
- Check layouts at the widths the pane really gets: a 1180px window leaves about 870px beside the
  sidebar, a 900px one about 590px. Rows must not stack while there is room for one line, a toolbar
  must not leave one control alone on a second line, and a placeholder must not be cut off.
- Before removing an illustration, a shape or a signal, search the feature's documents and tests for it.
  If one describes or pins it, it stays.
- Don't write a description that repeats its label, and don't show one sentence twice on a screen.
- Report per screen: the problem, what changed, what needs a change outside your scope, tests
  affected, and what you could not check.

## Rules for break-and-fix workers (Claude)

- Try to break the feature, not to confirm it works. Cover: empty, huge, malformed and non-Latin
  input; paths with spaces, quotes, `$`, `..` and unicode; double clicks and repeated submits;
  closing or switching while something runs; out-of-order and late answers; every call rejecting,
  throwing or never answering; missing files, tools and permissions; stale or corrupt saved state;
  unmounting mid-request; listeners and timers left behind; two projects or accounts at once.
- For each bug: write a test that fails, fix the cause with the smallest patch, see the test pass.
  A bug you can't reproduce goes in the report as a suspicion, not into the code.
- Check a suspected bug against the documents first. Behaviour they describe as intended is not a bug.
- Mocks, fixtures and temporary folders only. Never end a real process, uninstall or install
  anything, run git on the owner's repositories, touch real accounts, tokens or transcripts, or read
  or write the real app data. Test destructive paths by checking what would be sent to a mock.
- Never loosen or delete an existing test to make a change pass, and never run `vitest -u`: golden
  fixtures are recorded from Electron.
- What Autopilot, the filter or the approvals allow is the owner's policy. Fix code that doesn't do
  what its document says; for a change to the policy itself, report a proposal.
- Keep the look as it is, unless a missing error or pending state is the bug.
- Report per bug: how to trigger it, its effect, the cause, the fix, and the test. Then suspicions,
  proposals, what you tried that held up, and what you could not test.

## Ownership

Tests are part of a break-and-fix scope. Design workers own no tests.

### Wave 1

| Design (Codex) | Also owns |
|---|---|
| `src/shared/ui` | `src/shared/typography` |
| `src/features/api-studio` | |
| `src/features/settings` | |
| `src/features/environment` | |
| `src/features/templates` | |
| `src/features/prompts` | |

| Break and fix (Claude) | Also owns |
|---|---|
| `src/features/agents/lib` | in `tests/features/agents`: `app-control*`, `app-tools*`, `assistant-*` except `assistant-pill*`, `lead-notices*`, `swarm-*`, `voice-*`, `spoken-*`, `speakable-*` |
| `src/features/agents/components` | `src/features/agents/hooks`, `src/features/agents/pages`, the rest of `tests/features/agents` |
| `src/features/agent-chat` | `src/platform/agent-chat`, `src/platform/unsent-text.ts`, `src/shared/lib/agents/chat`, `src/shared/lib/agents/transcript`, and their tests |
| `src/platform` | `tests/platform`; not `agent-chat/`, `unsent-text.ts` or `database.ts` |
| `src/shared/lib` | `tests/shared/lib`; not `agents/chat` or `agents/transcript` |
| `src/features/workspace` | `tests/features/workspace` |

### Wave 2

Design: `agents/components`, `agent-chat`, `workspace`, `browser`, `tasks`, `init`.
Break and fix: `api-studio`, `settings`, `environment`, `templates`, `prompts`, `src/shared` (`ui`,
`hooks`, `terminal`, `providers`).

### Wave 3

Design: `home`, `dmg`, `env`, `tools`, `migration`, `legal`.
Break and fix: `browser`, `tasks`, `init`, `home` after its design worker is done, then `dmg`, `env`,
`tools` and `migration`.

## Known starting points

- Fixed in wave 1. After an agent answers with an error, such as an ended plan, the chat queue still sends the next
  message (`agent-chat-mode.md`, Known limits).
- `assistant-guardrails-report.md`, section 4: only gap 4.1 is fixed.
- Fixed in this source in wave 1; the installed build still has it. Seen live on 2026-12-27: starting Claude workers under an account that hasn't
  trusted the project ends all of them. Claude's "Trust this folder?" was on screen with "No, exit"
  selected, and the session then exited, probably because Lazify typed the instruction and Return
  into it. In this source, `swarm_start` still doesn't call `claudeFolderTrust` and `swarm-input.ts`
  only holds back for Codex's screen. A launch should be refused, or wait for the user, before
  anything is typed: with "Yes" selected, the same Return would grant trust. (Agents logic.)
- Open. Seen live on 2026-12-27, in the installed build: when six Claude workers started together, three
  had the whole task in their prompt but it was never submitted, and `swarm_status` still said "running".
  A short `swarm_message` submitted it. Suspected, not reproduced: `swarm-input.ts` sends Return 200 ms
  after the paste without checking that it was taken, which may be too soon for a long task on a busy
  start. This source has the same delay.
- The first UI pass never reached Environment (except its ports), Templates, Prompts, DMG, Env, Init
  or the shared components, which still have capitals at 10px and large radii.

## Results

Filled in by the lead after each wave.

### Wave 1, design (2026-12-27)

All six Codex workers reported done, and none edited outside its folders. The lead checked every diff
for changed handlers, props, exports and accessible names (Templates and Environment were read in
full), then viewed the main screens with sample data in a browser. Typecheck is clean and the full
suite passes: 357 files, 3,015 tests, 9 skipped.

Fixed by the lead after viewing the screens:

- Template import: the save bar is one aligned row. The count floated, control heights differed, the
  name placeholder was cut off, and the reason for a disabled Save was shown three times.
- Environment: tool rows stay on one line in a 590px pane; they stacked into three.
- Node versions: plain selectable rows instead of a one-tab pill for each version.
- Settings: the accent swatches fit one line, the theme folder sentence is no longer repeated when no
  path is known, and four Formatting descriptions that repeated their labels are gone.

Seen: Environment with its install and Node dialogs, Templates list, import and editor, Prompt presets,
context and entry dialog, API Studio empty and with a request open, and every Settings tab except
Keyboard. Light theme or Khmer was seen on some of these, not all.

Not seen: Settings Keyboard, the task prompt composer, API Studio responses, scripts, environments and
documentation builder, loading and error states, touch sizes, and anything in the real app window.

Open: `src/shared/ui/ImportedTemplateCard.tsx` is no longer used by anything. Not deleted; owner's call.

### Wave 2, design (2026-12-27)

All six Codex workers reported done, and none edited outside its folders. The lead read the diffs for
all six, then viewed the main screens with sample data. Typecheck is clean and the full suite passes:
358 files, 3,021 tests, 9 skipped.

Fixed or put back by the lead:

- Assistant pill: its round shape is back; a test pins it. The larger touch targets stayed.
- Empty Live Monitor: the signal-map illustration is back; `agents-views.md` describes it.
- Tasks: the two footer buttons were squashed to half height in the narrow rail.
- Shared text (`src/shared/typography`), a bug older than this pass: a tone such as `error` or `accent`
  was added beside the default grey, and grey won, so about 15 error and success messages showed in
  grey. The tone now replaces the colour. Test: `tests/shared/typography/typography.test.tsx`.

Seen: Live Monitor with sessions and empty; Chat working, waiting for approval, waiting for an answer
and empty; Tasks rail, wide list and editor; Workspace list and an open project; Browser start page;
New project source and setup. Workspace was also seen in the light theme at 900px.

Not seen: agent picker, swarm launch and access dialogs, activity, files, preview, usage and debug
panels, Chat's other states, Browser history, menus and error pages, project creation progress, Git and
scan dialogs, Khmer on these screens, touch sizes, and anything in the real app window.

Known: the task count reads "1 requirements"; the plural was already wrong.

### Wave 3, design (2026-12-27)

All six Codex workers reported done, and none edited outside its folder. The lead read all six diffs
and viewed each screen with sample data. Final check of all three waves: typecheck clean, 359 test
files, 3,023 tests passed, 9 skipped.

Fixed by the lead:

- Env files: the worker framed the pane inside a pane that already has borders; the inner frame is gone.
- Dropdown buttons (swarm launch, account picker, branch switcher, script picker) showed a "collapse"
  icon; they now show a down chevron. The swarm launch close button matches the other dialogs.
- Chat: "Usage limit reached" appeared three times. The composer now shows only the reset time; the
  header badge and the agent's own error line still say it. Screen readers get the full sentence.
- Import: a file kept only in the backup on purpose (`api-studio-environments.json`) turned a good
  import into "Review import results". It is now a plain note. Test:
  `tests/features/migration/import-page.test.tsx`.
- Grid layout and Panel size dialogs: the caption had lost its padding. The first Add panel step no
  longer leaves an empty gap where the back button goes.

Checked for false claims: the import screen's counts and warnings come from the importer's own report,
and a failed import now says some items may already be copied. In the DMG builder, "Choose another app"
is always reachable once a build has ended.

The Tools list from this wave was undone on 2026-12-28; see Design direction.

Seen: Tools (also narrow, light, Khmer), Privacy Policy, Home (dark and light), import offer, error,
done and partial, DMG empty, built, built with a warning and failed, Env list, add form and narrow
panel, Home's Projects and Customize windows. Also seen from earlier waves: Chat failed,
limited, disconnected and terminal-wait, swarm launch and access, every Add panel step, Grid layout, Rename,
Files and empty Usage panels, Live Monitor in Khmer, Settings Keyboard, API Studio in Khmer.

Not seen: Env editing, DMG while building, the Mac-only notice, Home's widgets, the Panel size
dialog, Usage with data, the debug and preview panels, the other two legal pages, touch sizes, and anything in the real app window.

Known: the import screen mixes translated text with fixed English (titles, row names, buttons).

### Wave 1, break and fix

Run on Claude with the CCGP account, after the owner trusted the folder there. Every fix came with a test
that failed first. The lead read each diff and checked that no existing assertion was loosened.

| Scope | State | Bugs fixed |
|---|---|---|
| `src/platform` | Reviewed | 26 |
| `src/features/workspace` | Reviewed | 20 |
| `src/features/agents/lib` | Reviewed | 15 |
| `src/features/agent-chat`, `src/platform/agent-chat` | Reviewed | 22 |
| `src/shared/lib` | Reviewed | 46 |
| `src/features/agents/components`, `hooks`, `pages` | Reviewed | 36 |

The ones that could lose work or data:

- Discard, stage and unstage used paths from the repository root inside the project folder, and read `[id]`
  as a pattern. They could act on the wrong file. Discarding a rename now restores the old name.
- Switching to a branch that no longer exists could overwrite a file or folder of the same name.
- Commit messages, pending discards and tool results leaked from one project to the next.
- Agent accounts, custom agents, budgets and formatter settings could lose a change when two saves
  overlapped, and an unreadable accounts or agents file was replaced with an empty one.
- Env edits changed CRLF line endings, rewrote escapes and could edit inside a multi-line value.
- The import skipped Electron status events whose numbers Chain had already used.
- The Chat queue kept sending after an agent error or a stop.
- Keystrokes could reach a terminal out of order, and a script stopped while starting kept running unseen.
- Freeing a port could end a process Lazify itself runs under.
- A prompt sent to a new Claude session could answer the folder trust question. `swarm_start`,
  `agent_start` and `task_send` now refuse an untrusted folder, and typing waits while a question is shown.

Added by the lead: a `ChainError` is a plain object, so `instanceof Error` lost its reason and people saw
"[object Object]" or a generic sentence. Every screen that showed one now uses
`errorMessage` from `src/platform/error-message.ts`. The swarm server still answers agents with a generic
failure on purpose.

Also corrected by the lead: the monitor fix that keeps a side panel open when its panel closes had stopped
it from following the selected panel. It does both now, with a test for each.

Final check: typecheck clean, 395 test files, 3,343 passed, 9 skipped, `git diff --check` clean.

Not tested: real Claude or Codex sessions, macOS permission prompts, microphone and speech, real updates,
Windows. The check for a question on screen uses made-up screens, so one worded differently could be missed.

### Wave 2, break and fix

Run on Claude with the CCGP account. Reviewed by the lead like wave 1.

| Scope | State | Bugs fixed |
|---|---|---|
| `src/features/environment` | Reviewed | 10 |
| `src/features/prompts` | Reviewed | 17 |
| `src/features/templates` | Reviewed | 10 |
| `src/features/settings` | Reviewed | 22 |
| `src/features/api-studio` | Reviewed | 30 |
| `src/shared` (`ui`, `hooks`, `terminal`, `providers`, `typography`) | Reviewed | 49 |

Fixed by the lead in `src/shared/lib`, from what the workers reported:

- Creating a project from a template with `../` in a file or folder name wrote outside the project. It is
  now refused before anything is written.
- A port open both locally and to the network could show as "Only this computer".
- An older tool scan put back "Not installed" after an install had finished.
- A `package.json` whose `packageManager` isn't text made saving a template fail.

For wave 3 (Tasks), found by reading only: Copy in `TaskDetailPane.tsx` and `TaskRunHistory.tsx` says
nothing when it fails, and unsaved edits in `TaskDetailPane.tsx` may be lost when the status changes.

Decided 2026-12-28: a damaged template file no longer hides the list. The rest are shown, and the
Templates and new project screens name the file (`DamagedTemplatesNotice.tsx`). It stays where it is,
and a new template never takes its file name. The list is read again when the user comes back to the window.

Final check of wave 2: types clean, 3,575 tests passed, 9 skipped.

### No native dropdowns

Decided by the owner on 2026-12-28: Lazify never uses the system's `<select>` menu. Every dropdown is
`SelectInput` (`src/shared/ui/form/SelectInput.tsx`), which takes `value`, `options` and `onChange(value)`.
It opens the app's own list, works from the keyboard, and takes Escape before the dialog around it.
The assistant reads and chooses from it through `select-handles.ts`. All 14 dropdowns were moved to it.

### Wave 3, break and fix (2026-12-28)

Six Claude workers on CCGP. Every change was read against a copy taken before the wave; no
assertions were removed.

| Area | Bugs fixed |
|---|---|
| Browser | 20 |
| Tasks | 23 |
| Init and Migration | 13 |
| Home | 23 |
| DMG | 17 |
| Env and Tools | 17 |

Handed over and fixed in shared code:

- DMG: the default place, beside the app, was refused because that folder was never picked; a
  finished image there was also reported as failed. A background or icon that has gone is now said.
- Env files: a value in backticks keeps them; a line with text after its closing quote is left
  alone; a folder that can't be read is an error, not "no env files".
- Texts kept in `labels.ts` were English after a restart in Khmer or Chinese.
- Opening project setup during a creation marked it idle; packages picked for one stack were sent
  to the next; a removed project stayed active; an unreadable template list was reported as a
  failed delete; a damaged sync date showed as "NaN/NaN/NaN".
- Home showed "Saved" beside "Task not saved" when a save failed.
- LazyShield said "off" when its rules could not be removed, and could not be turned off again.
- A prompt that could not be copied from the prompt builder said nothing.
- A template that fails halfway no longer leaves a folder that blocks the next try.

Decided 2026-12-28: creating from an imported template refuses a folder that already exists. The setup
form says so under the project name and waits for another one, for stacks too.

Decided 2026-12-28: building a DMG never replaces a file. The DMG screen asks for another file name
when the destination already has one (`use-dmg-name.ts`), and the build refuses too, also for a file
that appears while it runs.

API Studio, fixed 2026-12-28 (found by the wave 2 worker; every case fails on the old code in
`stores-breakage.test.ts`, `text-breakage.test.ts` and `export-custom-collection.test.ts`):

- A damaged collections, requests, environments, secrets, allowed-hosts or docs file is moved to
  `<name>.damaged-<time>.json` in the same folder, and a new one is started. The user is told the
  next time that data is opened. A file that can't be opened is not written over: the save fails and says so (`stored-file.ts`). A
  file from a newer version counts as damaged. Its saved response bodies are kept too.
- Reads and saves of one store run one at a time, the expired-response cleanup included.
- Moving requests from the project to this computer writes the new place before deleting the old.
- Postman export hides typed and received secrets by the rules the docs export uses, and carries
  the bodies of saved answers. `{{variable}}` links and UUIDs stay, unless the
  field's name says secret. The rules now also catch numeric PINs and
  passwords, values with spaces in cut-off JSON, `Bearer` headers in text, and XML.
- A 204 after a 200 shows no body.
- `created_at and updated_at` stays plain; code and link addresses are never read as italics.
- Variables with Khmer or Chinese names, or spaces, are filled in and suggested.
- `item#1` is sent as typed.

Also fixed: a browser tab's first load shows its spinner and Stop; the prompt preview says when the
project context couldn't be read.

Old responses: unsaved ones are deleted five minutes after they arrive (asked for 2026-12-28). The
cleanup runs when the app opens and every minute after (`startResponseCleanup`), so one can stay up
to a minute longer. Typed requests and saved examples stay. A response still on screen stays until
the user leaves it; the screen never saves an expired one back. Damage a save or the cleanup comes
across is told to the user the next time that data is opened.
