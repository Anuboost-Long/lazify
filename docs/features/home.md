# Home

The desktop the app opens on: a clock, icons, optional widgets, and windows
(Tasks, Projects, Customize, live agents) opened from the icons. Ported from
Electron Lazify's renderer (ticket 015); this records what changed on Chain.

## Behaviour

- **Under the clock**, a line says what is waiting on the user: agents waiting
  for input (opens the watch-or-leave choice the Agents icon offers) and tasks
  in progress (opens the Tasks window). It says nothing when neither is true.
- **Plain by default**: no backdrop and no widgets until chosen in Customize.
  Widgets share one quiet panel of aligned cells, each a small icon and label
  over a value. Shortcuts are an icon and a label. The panel has no shadow or
  backdrop blur, which WebKit repaints badly over the cursor glow.
- **No projects on the screen itself**: Home is a place to rest. The Projects
  icon opens them, and the sidebar lists them.
- **Icons**: Tasks, Projects, Agents, New task, New workflow, Customize.
  Workspace and Settings were dropped: the sidebar and ⌘2 / ⌘, already go
  there. Agents stays — here it offers to watch a running agent in a window.
- The line is hidden in focus mode.
- Tasks are fetched on open and again whenever the window regains focus,
  since agents and the workbench change them too. A failed fetch raises the
  app's failure toast instead of showing an empty list.
- The date widget follows the ticking clock, so it turns over at midnight.
- The focus timer's length is set from the widget while it is idle: Set
  length opens a picker like a timer app's: hours and minutes wheels that
  snap to the middle row, and typed hours and minutes fields kept in step,
  from 1 minute to 23 h 59 m. Past an hour the countdown reads h:mm:ss. The
  length is remembered, and reset returns to it.

## Widget panel design

1. One panel for all widgets: `bg-soft` at about half opacity, 1px `border-border`, `rounded-xl`,
   overflow hidden, no shadow or backdrop blur. Hairline dividers between cells and rows. Width set
   by the widest row, centred.
2. Every cell reads the same way, left-aligned: a muted 14px icon and 12px label, then the value in
   `CardTitle` with tabular numbers, then an optional muted 12px detail. Same padding; values share
   one baseline across a row.
3. Icons, unboxed: date `journal-page`, tasks `check-circle`, agents `radar`, git `git-branch`, timer
   `history`.
4. Columns line up between rows. In a shorter row the git cell takes the spare columns, or the last
   cell if git isn't in it. Tidy with one widget, with all of them, and stacked in a narrow pane with
   no stray dividers.
5. Date: the localized weekday, with the date as detail, since the clock already shows the date.
   Tasks: open count with the total muted beside it, and one thin bar for the share done, also given
   in text; it is the panel's only accent at rest. Agents: zero is muted, waiting uses the accent.
   Git: project in the label line, branch as the value (truncated, full name in the title), changed
   files as detail. Timer: controls at the cell's right edge, vertically centred.
6. The note is the last row of the panel: same padding, a divider only when cells sit above it, and a
   visible focus state.
7. Clickable cells (agents, git) have a quiet hover and a visible focus ring.

## Source

- `src/features/home/pages/HomePage.tsx` — data and icons.
- `src/features/home/components/HomeAttention.tsx`.

## Acceptance

Covered in `tests/features/home/home-desktop.test.ts`: the line's silence and
its task count, the refetch on focus, the failure toast and the New workflow
icon.
