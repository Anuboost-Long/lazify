# 06 — Old-versus-new parity matrix

The release gate. The rows and rules are the roadmap's "Old-versus-new rebuild
comparison checklist"; read the exact behaviour to compare there. Fill in
**Old evidence** and **New evidence** with links (fixture IDs, test runs,
recordings in `evidence/`).

Which tests back each row: `07-test-matrix.md`. What's left before a row
can pass, release-wide: `10-release-readiness.md`.

Results: `Not started` · `Different by design (approved)` · `Pass` · `Blocker`.
An untested OS is `Not tested`, never `Pass`.

| Area | Old evidence | New evidence | macOS | Windows | Linux | Result |
| --- | --- | --- | --- | --- | --- | --- |
| Launch and recovery | | | | | | Not started |
| Navigation/settings | | | | | | Not started |
| Projects | Fixtures recorded at `c9abefc` | Stack detection ([ticket 002](tickets/002-stack-detection.md)) and the file tree, file reads and pickers ([ticket 009](tickets/009-projects.md), Electron's fixture matches). Stack detection: 19 of 28 golden cases match; 9 are Different by design (approved 2026-10-09: React stacks no longer detected as Next.js). Verified on six real projects through `desktop.folders` | Partial | Not tested | Not tested | Not started |
| Workspace files | `tests/main/project-asset-reader.test.ts`, `projects/project-search.test.ts` | [Ticket 009](tickets/009-projects.md): Electron's tests pass on the copy; search and previews verified in the app. Screens not ported | Partial | Not tested | Not tested | Not started |
| Git | Fixture recorded at `c9abefc` on real repositories | [Ticket 007](tickets/007-git.md): 30 of 30 golden results, including shadow repos; verified in the app. [Ticket 023](tickets/023-git-screens-and-history.md): Electron's pull and status-visual tests pass on the copy; the Git pane's stage, unstage, discard (with confirmation and cancel), commit, push error and branch switch, and Home's Git summary, checked in the app. Tree change marks and the agent diff modal not yet seen | Partial | Not tested | Not tested | Not started |
| Scripts and terminal | `src/main/pty-runner.ts`; environment fixture at `c9abefc` | Sessions ([ticket 004](tickets/004-terminal-sessions.md), survives a real reload) and scripts ([ticket 005](tickets/005-scripts.md), two real Vite servers); the ported Scripts pane runs, reattaches after a reload and stops ([ticket 018](tickets/018-scripts-pane.md)). Port check Different by design (stricter). Agent badges wait on ticket 008 | Partial | Not tested | Not tested | Not started |
| Agents | `tests/main/agents/agent-functionality.test.ts` | [Ticket 008](tickets/008-agents.md): Electron's agent tests pass on the copy; launch, attention and reattach verified in the app. [Ticket 019](tickets/019-agent-handoff.md): autopilot wired and tested; past sessions (5 of 5 golden) and usage (4 of 4 golden) match Electron and show in the app; a reattached agent terminal repaints after a reload | Partial | Not tested | Not tested | Not started |
| Agent monitor | | [Ticket 032](tickets/032-agents-workbench-monitor.md): two real concurrent sessions checked live on the Monitor Wall — isolated output, correct two-panel rendering, both reattaching after a reload with no gap or duplication, a stop on one leaving the other untouched. No code changed. Rename and tidy-layout, and the quiet/routine ranking heuristics, not exercised live | Partial | Not tested | Not tested | Not started |
| Prompt Builder | Fixture recorded at `c9abefc` | Prompt assembly: [ticket 001](tickets/001-prompt-assembly.md), 16 of 16 golden cases. Storage: [ticket 019](tickets/019-agent-handoff.md), Electron's 52 tests pass on Chain storage | Partial | Not tested | Not tested | Not started |
| Tasks | `tests/main/tasks.test.ts` | [Ticket 016](tickets/016-shell-settings-home.md): Electron's tests pass on Chain storage (21 of 21, prompt building in [ticket 019](tickets/019-agent-handoff.md)); shown on Home; a task handed to a real agent in the app. [Ticket 023](tickets/023-git-screens-and-history.md): after the run ends and a reload, the exact prompt and each move's source are kept | Partial | Not tested | Not tested | Not started |
| Starter projects | Fixture recorded at `c9abefc`; `tests/main/{starter-catalog,starter-descriptor,starter-name-token,starter-provisioner,prepared-projects}.test.ts` | [Ticket 025](tickets/025-project-creation.md): 21 of 21 golden `createProject` results from Electron (both tiers and every failure); Electron's 25 tests pass on the copy; a real Next.js starter and a real `npm create vite` project created in the app. Node check Different by design (ticket 005). The Init screens themselves not yet clicked through | Partial | Not tested | Not tested | Not started |
| Imported templates | Fixture recorded at `c9abefc`; `tests/main/tree-reconciler.test.ts` | [Ticket 026](tickets/026-imported-templates.md): 17 of 17 golden results from Electron (save, list, get, update, delete, legacy snapshots, create from a template, every failure); Electron's 4 reconciler tests pass on the copy; a real repo saved, opened, renamed, created from and deleted in the app, matching Electron's result on the same input. Templates screens not yet clicked through | Partial | Not tested | Not tested | Not started |
| Dependencies | Fixtures recorded at `c9abefc` and on 2026-10-10 | Version matching: [ticket 003](tickets/003-package-version-matching.md), 10 of 10 golden. List, add, remove, install, outdated, audit, search and fix: [ticket 022](tickets/022-packages.md), 19 of 19 golden from Electron; every member run against the real npm in the app | Partial | Not tested | Not tested | Not started |
| Environment files | `tests/main/projects/env-files.test.ts` | [Ticket 021](tickets/021-env-files.md): Electron's 24 tests pass on the copy; every edit verified on disk in the app. Panel with a real file waits on a person at the picker | Partial | Not tested | Not tested | Not started |
| Developer environment | `tests/main/environment/{tools,update-checks,login-shell}.test.ts`, `tests/main/{editor-catalog,open-in-editor}.test.ts` | [Ticket 027](tickets/027-developer-environment.md): Electron's 34 tests pass on the copy; every member run in the app (tool scan, nvm switch reaching a later spawn, Stop with Lazify's own processes protected, editors). Probes don't add Electron's fixed fallback folders (noted). Deliberate difference: the AI tools can be checked for updates, and Claude updates with `claude update` ([details](../features/environment-page.md)). Environment screens not yet clicked through | Partial | Not tested | Not tested | Not started |
| Formatting and code quality | Fixture recorded at `c9abefc`; `tests/main/formatting/organize-imports.test.ts`, three formatting renderer tests | Formatting: [ticket 024](tickets/024-formatting.md), 29 of 29 golden from Electron with the bundled formatter under `node`; Electron's 33 tests pass on the copy; settings, preview, a project and the automatic pass checked in the app. Needs Node (approved 2026-10-11). Deliberate difference from Electron (2026-12-19): a plugin named in a project's Prettier config is resolved from the config's own folder, so the project's files are formatted with it; Electron's golden recorded them skipped (the same bug). Two golden entries of "JS config with a plugin" (write, files) were edited by hand to the output of the project's own Prettier, checked on a copy of that scenario and on Admin_Portal's `prettier-plugin-tailwindcss` config. Go to definition and code themes: [ticket 028](tickets/028-go-to-definition-and-code-themes.md), 2 of 2 golden from Electron, run on a real repo in the app. Extensions: [ticket 029](tickets/029-extensions.md), 10 of 10 golden from Electron; both engines installed from Open VSX in the app. Linting: [ticket 030](tickets/030-linting.md), 2 of 2 golden from Electron; Electron's six tests pass; both engines and the agent bridge checked in the app | Partial | Not tested | Not tested | Not started |
| Browser and PiP | Fixture recorded at `c9abefc` (popup and preview policy); Electron's 7 browser renderer tests | [Ticket 042](tickets/042-browser.md): 40 of 40 golden policy cases; Electron's 7 tests pass on the copy; pages, errors, popups held or opened as tabs, the redirect guard and media PiP from a cross-origin frame checked in the app. [Ticket 043](tickets/043-lazy-shield.md): Lazy Shield blocking, hiding and its toggle checked on a test page; no blocked counter, and filters with no WebKit rule form left out (Different by design, listed in the ticket, need approval). [Ticket 045](tickets/045-page-window.md): the floating page window opened, re-pointed and closed in the app (re-pointing across surfaces opens a new window, and a reload closes it: Different by design, in the ticket); the preview and a real ad-heavy site wait on a person | Partial | Not tested | Not tested | Not started |
| API Studio scanning | | [Ticket 034](tickets/034-api-studio-route-inventory.md): route inventory/scanners, 95 characterisation cases; a real OpenAPI project, a real monorepo and a real "nothing found" project scanned in the app. Route Picker screen not yet clicked through | Partial | Not tested | Not tested | Not started |
| API Studio requests | | [Ticket 035](tickets/035-api-studio-environments.md) (environments/secrets, D-7 decided: plaintext JSON), [036](tickets/036-api-studio-request-execution.md) (sending, chain-sdk request 19 for loopback TLS trust) and [037](tickets/037-api-studio-scripts.md) (scripts, sandboxed in a Web Worker, no `node:vm` in the webview): 88 characterisation cases combined; a real self-signed HTTPS server, a real pre/post-request script pair and a real genuinely-interrupted infinite loop checked in the app. Request/Response and Scripts screens not yet clicked through | Partial | Not tested | Not tested | Not started |
| API Studio collections/docs | | [Ticket 038](tickets/038-api-studio-collections.md), [039](tickets/039-api-studio-response-exports.md) (collections, response files, Postman export) and [040](tickets/040-api-studio-docs.md) (docs — first use of `desktop.pdf`/`desktop.files` in this app): 73 characterisation cases combined; a real hand-built collection, a real PDF export (confirmed 3 pages) and a real agent-draft watch/import cycle checked in the app. Native-picker members and the screens themselves not yet clicked through | Partial | Not tested | Not tested | Not started |
| DMG compiler | **None in Electron** | [Ticket 033](tickets/033-dmg-compiler.md): 30 tests pass; a full build in the app gave a real `.dmg` with the app, `Applications`, the volume icon and the Finder layout. Dropping an app arrives through `folders.onDrop` ([ticket 041](tickets/041-system-leftovers.md)); not yet dragged by a person | Partial | N/A | N/A | Not started |
| Updates/diagnostics | `tests/main/logger.test.ts`, `tests/main/crash-handlers.test.ts` | Diagnostics: [ticket 031](tickets/031-diagnostics.md), Electron's logger cases pass on the copy; a real uncaught error and a real unhandled rejection verified separately in the app (fatal vs. logged-only). Native crash reporter, OS-signal cleanup and renderer-crash watching don't carry over to a single-webview app (see ticket). Updates: [ticket 044](tickets/044-updates.md), Electron's updater cases pass on `desktop.updates` (request 22); a real update between two builds waits on the owner's feed and key | Partial | Not tested | Not tested | Not started |
| Legal and marketing | | | | | | Not started |
| Localization/accessibility | | | | | | Not started |
| Packaging/platforms | | | | | | Not started |

## Cross-cutting gates

| Gate | Evidence | Result |
| --- | --- | --- |
| Data fidelity | | Not started |
| API/RPC compatibility (every member of `02-contract-manifest.md`) | | Not started |
| Process lifecycle | | Not started |
| Filesystem safety | | Not started |
| Security | | Not started |
| Offline/error handling | | Not started |
| Performance (thresholds still to be approved) | | Not started |
| OS matrix | | Not started |

## Intended differences already known (need approval)

- File reads become limited to granted project roots. Today they are not
  limited (`02-contract-manifest.md`, "Contract hazards").
- Settings → About shows "Diagnostics" and its description. Electron's
  language files never had those two strings, so Electron shows the raw
  keys (`settings.diagnostics`, `settings.diagnostics_desc`). Fixed here
  2026-10-17, in all three languages.
- Going back to the Workspace (or Tools) list makes the list the page's
  remembered place, so the next sidebar visit starts there. Electron only
  ever remembered the last project or tool, and kept reopening it after the
  user had left it for the list. Requested by the owner 2026-10-21
  (`src/shared/hooks/use-route-memory.ts`).
- Agent usage estimates are **Different by design** (requested 2026-12-17).
  Chain adds only an optional per-row `uncertain: true` warning to the
  report shape exercised by the Electron golden. The anonymous Claude
  messages and unidentified Codex rollout in these inputs require the
  warning. The custom agent must omit it. The
  [usage golden test](../../tests/shared/lib/agents/agent-usage.golden.test.ts)
  checks the exact set of flagged rows and values in every scenario, then
  compares every other field and the entire budget map to the original
  recorded Electron snapshots. The inputs and snapshots remain unchanged.
- Creating a project from an imported template refuses a folder that already
  exists and asks for another name (approved by the owner 2026-12-28).
  Electron merged `package.json` and replaced the folder's `app`,
  `components`, `lib` and similar folders. Its recorded result for that one
  case was removed from the
  [templates golden](../../tests/shared/lib/scaffolding/templates.golden.test.ts),
  which now checks the refusal and that the folder is untouched. Every other
  recorded case is unchanged.
- Building a DMG never replaces a file: the screen asks for another file name
  and the build refuses (approved by the owner 2026-12-28). Electron asked in
  its save dialog, which this app does not have, and replaced the file at the
  default place without asking.
- A template file that can't be read is left out of the list and named on
  screen (approved by the owner 2026-12-28). In Electron it failed the whole
  list, and saving a new template. That one recorded case was removed from the
  templates golden, which now checks the new behaviour.
- API Studio (fixes requested by the owner 2026-12-28): a Postman export hides
  secrets in typed bodies and saved answers, and includes the answers' bodies;
  a damaged store file is kept aside instead of being replaced. Electron
  exported what was typed, wrote empty bodies and replaced the file.
