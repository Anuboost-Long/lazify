# Workspace overview

## Intent

The Workspace overview is the index of synced projects. It makes the project
name, local path, detected technology and most recent sync easy to scan, while
keeping open, resync and remove actions available without obscuring the list.

## Source

- `src/features/workspace/pages/WorkspacePage.tsx` owns project search, sort,
  sync and navigation.
- `src/features/workspace/components/synced-project-item/SyncedProjectItem.tsx`
  renders one accessible project row.
- `src/features/workspace/components/SessionsPane.tsx` continues to show
  running sessions below the project list.

## Behaviour

- Project search and recent/name sort continue to filter the same synced
  project collection.
- Opening a row navigates to that project's workspace. Resync only refreshes
  that project, and remove only removes that project.
- The overview uses semantic theme tokens, so the chosen accent colour remains
  configurable.

## Acceptance criteria

- Rows remain compact and clearly separated at wide and narrow widths, with a
  full-width two-column layout and a clear gutter on larger screens.
- Project name, path, technology and last-sync status remain legible at a
  glance.
- Hover, selected and keyboard focus states are visible; icon-only controls
  have accessible names.
- The workspace controls and session pane retain their existing behaviour.
