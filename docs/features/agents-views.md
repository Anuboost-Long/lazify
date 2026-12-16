# Agents and Live Monitor

Live Monitor is the only agent workspace. The former Tabs view, view switch
and ⌘⇧M view shortcut are retired. Before a project is synced the Agents page
offers project setup. Once a project is available it opens the monitor directly.

## Workspaces and saved layouts

- **All activity** shows every panel, including solo sessions. When swarm
  workspaces exist, the workspace strip also offers a tab for each operation.
  Selecting one filters the wall to its members. These tabs are filters within
  Live Monitor. See [Swarm monitor workspaces](swarm-monitor-workspaces.md).
- The wall loads from `lazify-monitor-wall`. A missing, false or true legacy
  `monitorMode` loads as true. Existing run IDs, selection, titles, order,
  sizes, manual dimensions and column choice survive conversion. A panel
  without a workspace stays solo. Old layouts default to an empty workspace
  map and no selected workspace.
- Saving and reloading preserves workspace records, panel membership and the
  selected workspace. Pruning removes departed panels and clears invalid
  selections. An idle workspace remains until the user removes it.

## First visit and replay

The first visit with a synced project starts the monitor tour. Starting it
records `lazify-tour-agents-monitor` as `seen` in local storage. The retired
Tabs tour flag has no effect. Skip, Escape and Done dismiss the tour. It
stays dismissed across remounts. **Show me how** in the page header replays it.

The tour checks which targets exist when it opens. On an empty wall it
highlights the **Add panel** invitation and then **Layout**. With panels
already rendered, it starts at **Layout** and continues to the tools for
the selected project. The compact add button has no invitation step.
Replay after panels load to see the targets then available.

## Panel behaviour

- The Live monitor is a control desk, not a set of nested cards: a thin command
  strip anchors the view and session headers divide the terminal workspaces with
  rules rather than elevated surfaces. The selected session receives a single
  accent edge, so the rail's project-scoped tools remain easy to understand.
- The first open place is a compact "Add panel" affordance. The wall does not
  fill spare space with decorative empty cards.
- Drag the lower-right grip to resize shared grid tracks. Drag the header to
  reorder panels. Tall and Large span two rows. Adjacent panels snap to the
  same track edges during and after a drag.
- Tidy up adjusts only the visible layout. It keeps all sessions open, preserves
  other workspaces and never stops a process.
- With no sessions, the Add panel control occupies the entire monitor workspace
  so the first action is immediately obvious and easy to hit. A code-native
  signal-map illustration uses the current accent colour to give that space a
  sense of active possibility without adding a raster asset.

## Source

- `src/shared/ui/Tour.tsx` — `Tour` (steps point at `data-tour` elements;
  ones not on screen are skipped; Esc or Skip ends it) and
  `useFirstTimeTour(key, ready)`, remembered in `localStorage` as
  `lazify-tour-<key>`.
- `src/features/agents/pages/AgentsPage.tsx` — monitor visibility, tour steps and replay.
- `src/features/agents/hooks/monitor-session-registry.ts` — stored layouts and legacy defaults.
- `tests/features/agents/agent-monitor-wall-store.test.ts` — migration and persistence.
- `tests/features/agents/agents-view-switch.test.ts`.
- `src/features/agents/components/AgentMonitorGrid.tsx` — the control desk and
  its single add affordance.
- `src/features/agents/components/AgentMonitorPanel.tsx` — the session
  workspace treatment.

### Live Monitor grid

AgentMonitorGrid measures the workspace with ResizeObserver. The layout in
`src/features/agents/hooks/monitor-grid.ts` places panels on CSS Grid tracks.
Three new sessions in two columns automatically place one tall terminal beside
two stacked terminals. If a panel already has a manual size, the first flexible
panel spans both rows. Tidy up restores this arrangement and resets manual sizes.
At 1200px a 400px column leaves 784px after the 16px gutter. Dragging,
reordering and narrowing the workspace must keep cells aligned without
overlap. The Add panel action follows the sessions. No native dependency.
