# Live Monitor project navigation

All activity shows the whole wall. A project has a top-level button exactly while
it has a panel, including idle, stopped and restarting panels. Selecting a
project starts at All agents. Its second row contains only its own tasks.
Existing swarms are tasks. Users can also group solo panels locally without
starting a swarm. Removing the group keeps the panels.

AgentMonitorGrid and the monitor navigation controls filter the existing
panel list. use-monitor-panels shares the visible selection with the rail.
monitor-session-registry persists the project path and optional workspace
ID. A saved workspace from an older layout implies its parent project.
The verified leader contact remains specific to its swarm. No new SDK
capability or process operation is needed.

Check same-name projects, multiple tasks, solos, looping runs, startup,
reload, removal and scoped selection with synthetic sessions. Navigation
must never start, stop or send instructions to a process.

The top row uses exact panel paths. Duplicate project names show paths.
All activity offers every synced project for launch. During empty discovery
show All without erasing saved selection. A confirmed departure clears the
missing project selection and keeps its workspaces. Disambiguate duplicate
task names for selection and removal. Check membership against the latest
workspace and path after launch and on discovery. Ungrouped workers may
join local tasks while retaining their role. Leaders remain ineligible.
 New task accepts
existing ungrouped panels, including running scripts, or an empty selection
for adding panels later. Manual groups have kind "task". Existing swarm
records keep their IDs, roles and launch flow. The layout saves
activeProjectPath independently from activeRunId. A hidden external target
opens its project so that subsequent rail actions have a visible target.

Synthetic coverage in monitor-grouping.test.tsx uses fresh stores and the
saved layout. monitor-lifecycle.test.tsx checks xterm reuse and verifies
that navigation alone issues no launch, input, stop or extra backlog request
for the two cached runs. A native reload can still recreate renderers from
the SDK backlog. This does not reissue the original launch instructions.

## Tabs rework

Projects and tasks looked like competing tab bars. MonitorNavigation now
labels the project switcher and reserves its accent for the selected scope.
A neutral filter group shows the current view. New task stays separate and
reachable while the task choices scroll.

```
Projects    All activity   [Demo]   Other
Demo (3)    Add panel   Start swarm   Tidy up   Grid layout   …
View        [All agents]   Build ×   Review ×       + New task
```

AgentMonitorGrid retains the count and main toolbar. Check pressed states,
selection and task actions in monitor-tabs.test.tsx. Screen appearance,
keyboard focus and narrow-window scrolling remain unverified visually.

## Close all panels in a project

Each project in the top row has a × beside its name; All activity has none.
After a confirmation that names the project and its panel count, it closes every
panel there through the same `clear` as a single panel: leads, workers, solos,
scripts and stopped panels, whichever project or task is selected. This is the
one control in the row that stops processes; selecting still never does.
A hidden assistant is neither counted nor closed. If the closed project was
selected, the wall returns to All activity.

Covered by `monitor-close-project.test.tsx`.

## Clearer project and task tabs

Status: built 2026-12-25. `MonitorFilters.tsx` holds the shared tab and the
scrolling row, `MonitorNavigation.tsx` the two rows and the form.
`AgentMonitorGrid.tsx` passes the panels, waiting and busy runs, without the hidden
assistant. Status is tested in `monitor-close-project.test.tsx`. Seen rendered on its
own with sample data (light, dark, narrow, Khmer), not yet in the running app; touch
sizes and keyboard use are not checked by hand.

What is better:

1. **One tab, one unit.** A project's name and its × read as a single tab with a
   clear selected state. The × stays quiet until the tab is hovered, focused within
   or selected, and is always reachable by keyboard and on touch, where there is no
   hover.
2. **Status at a glance.** Each project and task shows its panel count and one
   status, waiting before working, by icon or shape plus an accessible description,
   never colour alone.
3. **Overflow.** The selected tab scrolls into view without moving focus. Long names
   truncate with the full name available. Either edge hints when more tabs exist.
   Same-name projects show the shortest parent folder that tells them apart, with the
   full path in the title.
4. **Tasks belong to the project.** The task row is visibly subordinate to the
   project row. Swarms and manual tasks carry a distinguishable mark. The tooltip on
   a task's × says it only removes the grouping and keeps the panels running.
5. **New task form.** Labelled, says what ticking panels does, shows panel names
   with a short id only when names collide, explains when there are no ungrouped
   panels. Escape cancels and focus returns to New task on close.

What must not change:

- `MonitorProjects` and `MonitorTasks` keep every current prop and behaviour. The
  parent confirms `onCloseAll`, so the tabs add no confirmation. New props are
  optional and everything renders sensibly without them:
  `MonitorProjects` gets `panels?: MonitorPanels["panels"]`,
  `waitingRunIds?: readonly string[]`, `busyRunIds?: ReadonlySet<string>`;
  `MonitorTasks` gets the last two.
- Accessible names: navigation "Projects", group "Tasks", tabs named only by their
  project or task (counts and status go in a description), "Close all panels ·
  <project>", "Remove workspace · <task>", "New task", "Task name", "Create task",
  and checkbox names that start with the panel name followed by its run id.
- The tabs are filters: native buttons with `aria-pressed`, not ARIA tabs.
- Light and dark, narrow windows, Khmer line height, visible focus, reduced motion,
  targets of at least 28px and 44px on touch. No new dependency. Reuse
  `src/shared/ui` controls. Strings go in `monitor-labels.ts` in all three languages.
