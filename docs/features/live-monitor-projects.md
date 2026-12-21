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
