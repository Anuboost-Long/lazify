# Environment page fixes

Status: built 2026-12-25 by a Codex worker and reviewed by the lead. Tested in
`tests/features/environment/`. Seen rendered with sample data (dark, Khmer, phone width) before
the last small polish, not yet in the running app. Asked for by the owner as "fix the
environment page"; the list below is what the lead found by reading the code.

Scope: `src/features/environment/` and `tests/features/environment/`. The functions behind
`globalThis.lazify` stay as they are, except the AI tools' update check (item 8). New words go in a `labels.ts` in the feature folder, in
English, Chinese and Khmer, the way `src/features/agents/components/monitor/monitor-labels.ts`
does. Existing translation keys stay.

## What was wrong

1. `EnvironmentPage.openUpdate`: when the update check fails, the card spins forever and nothing
   is said. Two checks at once also clear each other's spinner and can open the wrong dialog.
2. `InstallToolModal`, `UpdateToolModal`, `UninstallToolModal`: when the action throws, the dialog
   stays on the spinner and can't be closed.
3. `InstallToolModal`: success closes the dialog at once, so its success screen and output never
   show. Check `UninstallToolModal` for the same.
4. `UpdateToolModal`: after a successful update, closing with the X leaves the old version on the
   card, because only Done refreshes it.
5. A check that could not be made (`CANNOT_CHECK` in `src/shared/lib/environment/tools/types.ts`)
   is shown as "already up to date". Say it couldn't be checked. If the returned value can't be
   told apart from a real "up to date", report that instead of guessing.
6. `NodeVersionModal`: a failed `nvmUse` or `nvmSetDefault` still closes the dialog as if it had
   worked, and a thrown one leaves it busy. Keep it open and show the output.
7. `PortReaperSection`: when the list can't be read, it says nothing is running. When ending a
   process throws, nothing is said.

8. Checking an AI tool always failed: none of them had an update check, in Electron either. Claude,
   Codex, Gemini and Copilot now ask npm for their latest release (`npmLatestUpdate` in
   `src/shared/lib/environment/tools/update-checks.ts`). Claude updates with `claude update`,
   because `npm install` would update a second copy when Claude came from its own installer.
   Cursor still can't be checked. Uninstalling Claude still only removes the npm copy.

## What was hard to use

- Card buttons are 10px uppercase text in small pills. Make them readable, with visible keyboard
  focus and a comfortable target; reuse the shared button components.
- Icon-only close buttons in the dialogs have no accessible name.
- Availability is shown several times on each card (rail, icon, pill). One clear signal is enough,
  and a missing optional tool is not a warning.
- The decorative divider and hover growth carry no information.
- A refresh keeps the current results on screen while it runs.
- The page must work at phone width and with reduced motion.

## Must not change

The scan, the commands shown before they run, the confirmation before uninstalling or ending a
process, Lazify's own processes staying locked, and the order of the groups.

## Ports: make it clear what is running

Asked for by the owner on 2026-12-25: "currently it is hard to understand what's going on, we can
use collapsible for grouping if have to". UI by a Codex worker, data by the lead.

What a real list looked like: 19 rows. Two said only `next-server (v16.5.3)` and `(v16.5.1)`, with
no project. Names came cut to nine letters (`ControlCe`, `com.docke`). `rapportd` took three rows
and `ControlCenter` two. macOS services sat between dev servers in port order.

`listListeningProcesses` now also returns `folder`: the folder the process runs in, or null
(always null on Windows). It reads the folder path only.

The section must answer, in this order: which of my projects is running, on which port, and can I
stop it.

1. One row per process (`pid`), showing all its ports. Stopping ends the whole process, so the
   confirmation names every port that goes with it.
2. Groups, in this order, each with a plain name and a count, empty ones hidden:
   - **Your projects**: dev servers and scripts, open by default. The title is the project's
     folder name, then what it is ("Next.js", "Vite", "Node.js", "Python"…), then the port.
   - **AI agents**: Claude, Codex and similar tools, collapsed.
   - **Apps and databases**: Docker, Figma, Postgres…, collapsed.
   - **Lazify**: its own locked processes, collapsed, with one line saying why they are locked.
   - **System**: macOS services and ports under 1024, collapsed. Replaces "Show system ports".
   Sorting must rest on the data (`isProtected`, `isManaged`, `folder`, `commandLine`, `port`). When
   it is unclear, use Apps and databases; never guess that something is the user's project.
3. Full readable names, taken from the command line (`Control Center`, not `ControlCe`).
4. The process id, full command, full folder and address are details, opened per row. "Only this
   computer" or "Anyone on your network" says what the address means.
5. A short summary at the top, such as "2 projects running".

### Rows to design and test with

| Port | `command` | `commandLine` | `folder` | Belongs in |
|---|---|---|---|---|
| 3000 | node | `next-server (v16.5.3)` | `~/Work/Get AI Working` | Your projects |
| 3457 | node | `next-server (v16.5.1)` | `~/Work/Admin_Portal` | Your projects |
| 5000, 7000 (one pid) | ControlCe | `/System/Library/CoreServices/ControlCenter.app/Contents/MacOS/ControlCenter` | null | System |
| 5432 | com.docke | `/Applications/Docker.app/Contents/MacOS/com.docker.backend` | `~/Library/Containers/com.docker.docker/Data` | Apps and databases |
| 44950, 44960 (one pid) | figma_age | `~/Library/Application Support/Figma/FigmaAgent.app/Contents/MacOS/figma_agent` | null | Apps and databases |
| 49399, 64033, 64034 (one pid) | rapportd | `/usr/libexec/rapportd` | null | System |
| 54869 | claude | `~/.local/bin/claude --resume …` | `~/Work/lazify-chain` | AI agents |
| 57321, `isManaged` | claude | `~/.local/bin/claude --session-id …` | `~/Work/make_ai_work` | AI agents |
| 56864, 57312 (one pid), `isProtected` | lazify | `…/target/debug/lazify` | `…/.chain/native` | Lazify, locked |
| 57845, not protected | lazify | `/Applications/Lazify.app/Contents/MacOS/lazify` | null | Lazify, but not locked: another copy of the app |
| 65328 | agent-ser | `/Applications/Dia.app/Contents/Resources/…/agent-server` | `~/Library/Application Support/Dia/…` | Apps and databases |

Paths arrive in full; `~` is only short for the home folder here. On Windows every folder is
null, so a dev server without one still needs a sensible title.

### Rules for the ports section

- Lazify's theme tokens, `src/shared/ui` and `src/shared/typography`; no restyled raw control
  where a shared one exists. One flat surface per group with dividers, no card inside a card.
- Groups open and close with real buttons (`aria-expanded`) or `details`, with visible focus, and
  keep their state when the list refreshes. Stop has a text label on project rows.
- New words in `labels.ts` in English, Chinese and Khmer; existing translation keys stay.
- Phone width, light, dark and reduced motion all work.
- Keep: loading, empty, list error (list stays visible, Stop disabled), stop error, confirmation
  before stopping, one `killListeningProcess(pid)` per process. If the list can't be read, never
  say nothing is running.

### Second round, after seeing the first version rendered

The first version (one row per process, five groups, project names) works. Still to fix:

1. Ports float after the name at a different place on every row and look grey. Give them their own
   aligned column in the accent color with tabular numbers; on phone width, under the name.
2. Two "Claude" rows look the same. For AI agents, show the folder's name as quiet text after the
   agent's name: "Claude  lazify-chain".
3. Closed groups say nothing about what is inside. While closed, list the names in quiet text on
   the header line, truncated, no repeats: "Docker, Figma Agent, Dia".
4. Label the row details: Process ID, Command, Folder, Reachable from.
5. Closed groups have a doubled bottom border, from `divide-y` on `details`. Remove it.
6. A red Stop on every row is too loud. Keep it for Your projects; elsewhere use the default
   `LabelButton` look. Every Stop has an accessible name with the row's name: "Stop Docker".
7. The section lost its explanation. Bring back `translation.PortReaper.Description`.
8. Recognise more dev servers as projects when `folder` is a normal project folder: uvicorn,
   gunicorn, flask, Django's `manage.py`, rails or puma, `php artisan serve` and `php -S`,
   `dotnet run`, nodemon, tsx, ts-node, nest, astro, nuxt, webpack, expo or metro. Unclear still
   means Apps and databases.
9. The browser's own triangles clash with the app. Use a chevron from `UiIcon` that turns when
   open, without motion when reduced motion is on.

Shipped 2026-12-25: both rounds, by Codex workers. The accessible name on Stop uses
`accessibleName` on the shared `LabelButton`.

## Easier to understand (2026-12-28)

Asked for by the owner: "the environment ui is hard to comprehend". The sections, their order, the
dialogs, the confirmations and the ports groups stay. What changed:

- The page says it has two parts: **Tools on this computer** and **Running now**, each with one
  sentence on what it is for. The two buttons no longer share a name: "Scan tools again" and
  "Refresh".
- Each tool is a card instead of a wide row: logo, name, what it is for (`tool-about.ts`), then
  its version beside its action. Uninstall is the bin icon in the corner and still asks first.
- Installed tools come first in a section. A missing one has a faded logo, "Not installed" and the
  only accented button, Install. It is not a warning.
- "Check" is "Check for updates"; "Installed 2/5" is "2 of 5 installed".
- A port is explained. A project shows the address you would open, "localhost:3000", and where its
  folder is, so two projects of the same name can be told apart; other programs show "Port 5432".
  The address sits beside Stop. A row's details are labels beside values, folder first. With none
  running: "None of your projects are running."
- Bun's and Rust's logos keep the text color, because their own vanish in light or dark mode.
- New words are in `labels.ts`, `tool-about.ts` and `components/ports/labels.ts`, in three languages.

Logos use the app's `DevIcon` font, which loads from the internet; offline the box is empty.
