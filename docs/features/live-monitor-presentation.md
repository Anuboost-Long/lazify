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
keyboard and pointer labels. Keep layout math, swarm access, usage reporting,
and session lifecycle outside the change.

In AgentMonitorPanel, center the status, size and clear controls as one group
beside both lines of panel text. At a 1024×664 viewport, all three centers
should be within one CSS pixel of the header midpoint. Long labels truncate
before the controls. Size and clear must remain independent of header drag.
