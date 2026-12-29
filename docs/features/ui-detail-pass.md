# UI detail pass

Status: first round built 2026-12-26; see "What shipped". Asked for by the owner: more detail in the app's UI, icons in the
places where they help, and less overuse of icons or of any one design method, because repetition
makes the app boring to look at. UI by Codex workers on the Infinity account, review by the lead.

**Direction since the owner saw the first round: plain and minimal.** Where this conflicts with
anything below, this wins.

- Home is a place to rest, not a dashboard.
- A list is one column of rows whose facts line up, never two ragged columns with a gap.
- Say each fact once ("Next.js", not "React Next · Next.js"). Drop what the screen doesn't need.
- No card inside a card, boxed icon or large centred empty state.
- **Minimal is not empty.** The owner rejected a version with every surface, divider and icon removed:
  loose text with nothing holding it together. Group related facts on one quiet surface, share one
  alignment, keep the icon that identifies a thing, and allow one touch of accent. Remove
  repetition and decoration, not structure.
- Plain is not careless: keep every action, and get alignment, spacing and hierarchy exact.

## Direction

1. **Detail.** Show useful facts the screen already has and hides, truncates or buries: counts,
   times, branch, version, what a state means, what an action will affect. Never invent data, add a
   new request or fill space with decoration.
2. **Icons.**
   - Keep or add one where it identifies a kind of thing (file type, agent, framework), a state, or
     a familiar action in a dense toolbar.
   - Remove one that only repeats the word beside it, sits on every row of a list with the same
     picture, or decorates a heading.
   - Replace one whose picture doesn't match its meaning. One meaning has one icon across a screen.
   - A row of unlabelled icons is hard to learn. Label the main actions and leave only familiar or
     secondary ones as icons with a tooltip.
3. **Variety with a reason.** Don't give every element the same card, pill, border, tint or
   uppercase label. Choose the form by content: a list is rows with dividers, facts are a compact
   aligned group, a main object gets a stronger header, a status gets one signal. Nothing sits in a
   card inside a card.
4. **Hierarchy.** One clear title and one main action per area. Use size, weight, spacing and
   alignment before borders and colour. Accent colour means selected, primary or live.
5. **Readable.** No text below 11px, except a number inside a badge. Labels never wrap or spill out
   of their control. Long names truncate with the full text available.
6. **Empty, loading and error states** say what is going on and offer the next step.

## Must not change

- What anything does: data flow, handlers, confirmations, validation, permissions, shortcuts,
  `data-tour`, `data-agent-*` and test ids.
- Accessible names, existing translation keys, and every "must not change" list in `docs/features/`.
- Sizing or layout that terminals, editors and split panes depend on.
- Existing uncommitted work in the tree. Read a file as it is now and patch it. Never commit, stash,
  reset, restore or check out files.

## Rules

- Read `AGENTS.md` at the root and in your area,
  `~/Work/agent-memory/skills/{ui-design,ui-ux-design,ui-copy,react-craft,sonar}/SKILL.md`, and the
  documents in `docs/features/` about your screens.
- Edit only inside your scope. If `src/shared/ui`, `src/app`, `src/i18n`, `src/styles.css`, a page
  owned by the lead or a test needs a change, report exactly what and carry on with the rest.
- Use the controls in `src/shared/ui`, `src/shared/typography` and the theme tokens. No restyled raw
  button, input or select where a shared one exists. No new dependency. Native features only through
  the existing `src/platform` functions, which wrap `@chain/sdk`.
- Small patches, no rewrites, no comments that restate code. New words go in a `labels.ts` in your
  scope, in English, Chinese and Khmer, like
  `src/features/agents/components/monitor/monitor-labels.ts`.
- Light and dark, a 1180px window and narrow panes, Khmer line height, visible keyboard focus and
  reduced motion all work. Colour is never the only signal.
- Start with the most used screens in the scope and finish them before moving on.
- Finish with `npm run typecheck` and only the test files covering your scope. Don't run the whole
  suite, a dev server or a build. Errors in another scope are not yours to fix.

The final report lists, per screen: what changed and why, icons added, removed and replaced, changes
needed outside the scope, failing tests with the reason, and what wasn't checked.

## Scopes

| Worker | Scope |
|---|---|
| Agents | `src/features/agents/components` |
| Workspace | `src/features/workspace` |
| API Studio | `src/features/api-studio` |
| Home | `src/features/home` |
| Settings | `src/features/settings` |

The lead owns `src/shared/ui`, `src/app`, `src/i18n`, `src/styles.css`, `AgentsPage.tsx` and
`tests/`. Not in this round: Environment and Chat, which were just redesigned, and Code Atlas,
which is switched off.

## Workspace panes: balance

The plain pass on `src/features/workspace` went too far. The Home widget panel
(`src/features/home/desktop/widgets/DesktopWidgets.tsx`) is the approved look; bring the panes to it.

1. **One quiet panel per list**: `rounded-xl border border-border bg-soft/50`, overflow hidden,
   hairline dividers between rows. No shadow, backdrop blur, or panel inside a panel. `PaneHeader` tops
   every panel: count or status on the left, actions on the right. It has a title only where nothing
   around it names the pane; the workbench's side panel already does.
2. **Rows line up**: name first, then facts in columns, then actions at the right edge. Same padding
   and row height across panes. Left-aligned; long names truncate with the full text in the title.
3. **Icons identify**: one muted 14px icon beside a pane title or a group of a different kind. Not
   the same icon on every row.
4. **Status is a small badge** where it must be found while scanning: audit severity, health score,
   an outdated major version, a running script or session, Git's staged and changed marks. Soft tint
   plus text, normal case, 12px. One badge per row. Plain facts stay plain text.
5. **One accent per state**: accent for live, selected or primary; warning and error only for real
   problems. Zero and "none" are muted.
6. **Empty and loading states**: a title, one short line and the next action if there is one,
   left-aligned inside the same panel. No large centred block, no boxed icon.
7. **Tabs with counts** use one line under the whole tab, never a text underline.

Keep as approved: the project list on the Workspace page, in one column. It may take the same panel.
Leave terminal, editor and split-pane sizing alone.

Git's changed files are the exception to 1, 2 and 4: a dense 36px list without dividers. The file
name gets the space first, the folder takes what is left, and the row's actions take none until
hover or focus. The status is a coloured letter at the right edge. In the sidebar the pane has no
border of its own.

## What shipped (2026-12-26)

- **Home:** first given more detail, then made plain again at the user's request; `home.md` describes
  what it is now.
- **Agents:** the main monitor tools have labels, empty slots say what can go there, workers show
  their role, waiting activity shows its question.
- **Workspace:** (later rebalanced, see above) the "activity" icon no longer stands for branches, Git and Node versions. Branches,
  versions and changes are aligned lists with counts.
- **API Studio:** no text under 11px, no uppercase labels, clearer scan errors. Request methods keep
  one colour each.
- **Settings:** grouped rows replace boxes, more settings explain themselves, and every switch and
  theme picker in a row takes that row's name (`SettingLabelId`).
- **Shared:** `LabelButton` is 12px, normal case and never wraps, everywhere in the app.
- **Also fixed:** "Allow without asking" now needs approval when an agent clicks it, a blank browser
  tab says "New tab", Collapse all has a name, and one missing Chinese and Khmer string was added.

Seen in the real window: Home, API Studio without routes, Chat's conversation list and the workspace
editor. Also rendered: Home and Settings in the light theme, and an empty Monitor.
Not seen: Khmer, narrow panes, keyboard use by hand, Monitor with live panels, API Studio with routes,
and the workspace's Git, script, package and session panes. `takeScreenshot` cuts or wraps labels that
fit in the real window; use `chain inspect --screenshot` to confirm a layout fault.
