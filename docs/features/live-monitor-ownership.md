# Live Monitor terminal ownership

When the monitor is visible, a late restore of the retired tabs must leave each
terminal in its visible panel. CSS hiding alone leaves the React mount active.
AgentWorkspace should mount its AgentTerminalStack only when the workspace is
visible. Preview behavior inside a visible workspace stays unchanged.

XTermPanel and useTerminalMount share the existing terminal pool by run ID.
Keep session discovery, the registry, buffer retention, and
process lifetime unchanged. Only the visible workspace needs a renderer.

Verify both restoration orders with two synthetic runs. Check that view
switches and remounts reuse holders, reloads replay available output, and
resizing fits the visible owner. Check line wrapping in retained history as
a separate issue. Do not manipulate live sessions for verification.

## Lifecycle regression coverage

Exercise the production useAgentTerminals hydration and useMonitorPanels with
synthetic sessions. Verify that a hidden tab stack never acquires a renderer,
including when the tabs load first. Keep the workspace shell, its picker and
rail mounted. Follow a replacement through restartAgentSession and rebindRun.
A pending backlog for the previous run must not drain the replacement's pending
output or apply the previous sequence number to it. Test actual workspace
buttons, offscreen output, reattachment and eviction. Once the eight detached
entries are exceeded, a rebuilt terminal can recover only what the SDK retains.

The pool in `src/shared/terminal/terminal-pool.ts` checks the requesting run
and terminal after awaiting the platform backlog. A rebind before first fit
leaves replay to the scheduled fit. The synthetic tests in
`tests/features/agents/monitor-lifecycle.test.tsx` open real xterm instances
with simulated dimensions and inspect their buffers. They do not verify native
painting or the amount of history retained by the SDK.
