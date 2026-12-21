# Live Monitor presentation

The session grid should be scannable across projects without sacrificing terminal
space. In All activity each header names the project, the task or agent, the run's
own account when available, and Solo or the swarm operation. Show one textual
state. Stopped takes precedence over waiting. Keep full labels accessible when
the header truncates.

AgentMonitorPanel and AgentMonitorSlot own panel and add affordances. Use the
existing agentRunAccount and listAgentAccounts bridge reads, never account
selection or credential reads. Keep XTermPanel mounted with the same run ID.
The primary add action, layout and cleanup must remain discoverable. Sidebar
navigation should identify the current page and name pinned shortcuts.

Check narrow and wide monitors in a browser, including real xterm rendering,
header dragging, minimum sizing, Tidy up, and continued sessions. Exercise
keyboard and pointer labels. Keep swarm access, usage reporting,
and session lifecycle outside the change.

In AgentMonitorPanel, center the status, size and clear controls as one group
beside both lines of panel text. At a 1024×664 viewport, all three centers
should be within one CSS pixel of the header midpoint. Long labels truncate
before the controls. Size and clear must remain independent of header drag.

## Wall scrolling

AgentMonitorGrid uses a CSS grid with auto-rows-88. Below md all layouts
show one column. From md, fixed layouts use the chosen count and Auto
shows two columns, increasing to three at 2xl. Tidy up reads the rendered
column count. Choosing 1 disables all spans. Otherwise Tall and Large
span two rows, and Wide and Large span two columns from md.
Free-form resizing is removed so saved pixel dimensions cannot override
the selected layout or prevent panels from fitting the window. Older
layouts still load with their dimensions ignored.

AgentMonitorGrid keeps the navigation fixed and the panel rows in a single
focusable vertical scroll area. Use the shared scroll-visible style and leave
space beside terminals for wheel input. In normal and fullscreen views, a
large panel must leave later rows reachable by pointer and keyboard without
changing terminal scrollback. This requires no new SDK capability.
