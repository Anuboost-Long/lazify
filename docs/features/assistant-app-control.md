# Assistant app control

Status: built and unit-tested; not yet tried live (no real lead, window or user).

## Intent

The voice assistant (a live lead, see `ai-assistance-mode.md`) can only call
`lazify-swarm` tools today. It cannot see or operate Lazify itself. This feature
lets it look at every screen and tab, and act in them, through an in-app virtual
cursor, so the user's real mouse is never used.

## Behaviour

- The assistant sees the app through a text snapshot of the current screen:
  route, visible tabs, headings, controls (role, label, enabled, value) and
  focused element. Each control gets a short stable ref valid for that snapshot.
- It can navigate to any route in `src/app/app-routes.ts`, switch tabs, and
  click, type into, select, toggle or scroll controls by ref.
- Each action shows an **agent cursor**: an overlay pointer that glides to the
  target, pulses on click, and shows a one-line caption ("Opening Settings").
  It is purely visual; the action is dispatched on the element itself.
- The user can stop everything at once (Escape or a "Take over" button). Any real
  mouse or key input while the agent acts pauses it.
- Reads and navigation run freely. Actions that change data, start or stop
  agents, delete, or send text to a terminal ask for approval, using the same
  approval dialog and vocabulary as swarm messages. Typing into password-like
  fields is refused.

## Tools exposed to the lead (extend the `lazify-swarm` MCP server)

| Tool | Effect | Approval |
|---|---|---|
| `app_screens` | List routes and their tabs | none |
| `app_navigate` `{ route, tab? }` | Go to a screen or tab | none |
| `app_snapshot` | Text snapshot of the current screen with refs | none |
| `app_click` `{ ref }` | Click a control | by control risk |
| `app_type` `{ ref, text }` | Type into an input | yes |
| `app_select` `{ ref, value }` | Pick an option | by control risk |
| `app_scroll` `{ ref?, direction }` | Scroll | none |
| `app_wait` `{ ms \| ref }` | Wait for a control to appear | none |

Control risk: controls marked `data-agent-risk="write"` (or any control inside a
confirm dialog) need approval; everything else is read-only navigation.

## Design

- **No OS input.** Actions use the DOM and the router (`element.click()`,
  input events with the native value setter, `navigate()`), so no Chain or Tauri
  capability is needed. Only `src/platform/` may import `@chain/sdk`; this feature
  needs nothing from it beyond the existing swarm bridge.
- **Snapshot** walks the accessibility tree (roles, names, states), not CSS
  selectors, so it survives restyling. Elements hidden, `inert` or behind a modal
  are left out; with a modal open, only the modal is listed.
- **Transport.** The swarm server (`lib/swarm/swarm-server.ts`) adds the `app_*`
  tools; calls are forwarded to the renderer, executed by an `AgentCursor`
  controller, and the result returns to the lead. Same per-launch bearer and the
  same "current leader only" check as the swarm tools. A replaced or exited lead
  fails closed.
- **Cursor overlay** is one fixed, `pointer-events-none` layer above modals,
  animated with `transform`, shortened under `prefers-reduced-motion`.
- **Source locations (planned):**
  `src/features/agents/lib/app-control/` (snapshot, refs, actions, risk),
  `src/features/agents/components/assistant/AgentCursor.tsx`,
  `src/features/agents/lib/swarm/swarm-tools.ts` (tool registration),
  `tests/features/agents/app-control.test.tsx`.

## States and failures

- Stale ref (screen changed): return `stale_ref` with a fresh snapshot.
- Target disabled, hidden or off-screen: say which, scroll into view once.
- Approval declined: nothing happens; the lead is told "declined".
- User takes over mid-action: the action stops and the lead gets `interrupted`.
- Route or tab does not exist: list valid ones.
- Lead missing, exited or replaced: refuse.
- Two actions at once: serialized, one at a time.

## Acceptance criteria

1. The assistant can open every route and tab and describe what is on each.
2. Clicks and typing happen with a visible agent cursor and never move the real
   pointer.
3. Write actions and terminal sends are refused unless approved; declining
   changes nothing.
4. Escape or real input stops the agent within one action.
5. A stale ref, hidden control or modal never produces a click on the wrong
   element.
6. `prefers-reduced-motion` is respected; the cursor and caption are not the only
   signal that something happened (the result is also returned to the lead).
7. Tests cover snapshot output, ref staleness, approval gating and takeover with
   a fake DOM and fake bridge.

## Open decisions

1. Which controls count as "write" by default: proposal is everything except
   navigation, tabs, scroll and expand/collapse.
2. Whether the snapshot may include terminal contents (proposal: no, use
   `swarm_read`).
3. Whether voice commands such as "stop" should always bypass the model and
   cancel the agent directly (proposal: yes).

## What shipped

- `lib/app-control/controller.ts`: `createAppControl` ties the pieces together
  for one window. It takes a snapshot, keeps its refs, glides the cursor to the
  target, asks approval when the action needs it, performs it with `act`, and
  returns a fresh snapshot with an outcome. Actions run one at a time.
- `lib/swarm/app-tools.ts`: `app_screens`, `app_navigate`, `app_snapshot`,
  `app_click`, `app_type`, `app_select`, `app_scroll`, `app_wait`. Only a lead
  that Lazify launched sees them (`tools/list` hides them from the plain access
  token) and a replaced or exited lead is refused.
- `SwarmHost.appControl` is forwarded by `swarm-server.ts` and supplied by
  `SwarmBridge`, which also mounts the cursor (`AgentCursorLayer`).
- Approval uses a new request kind, `app`, so the dialog reads "Let the
  assistant do this?" with the action and an "Allow" button. Its project path
  is a sentinel, so the allowed-projects list can never approve it.

Where it differs from the plan above:

- `app_navigate` takes a screen and params, not a tab. Switching a tab is an
  `app_click` on the tab control. (Settings tabs listed by `app_screens` now
  include `accounts`.)
- `app_wait` takes `ms` only (at most 5 s) and returns a fresh snapshot. A ref
  is not known before the control exists, so waiting on one was dropped.
- Every action result carries a fresh snapshot, not only a stale-ref one.
- A "Take over" button was not built. Escape or any real mouse or key input
  while the cursor is shown stops the action and returns `interrupted`. The
  cursor is hidden while an approval is open, so answering it is not a takeover.

## Not verified yet

A real lead driving the app, the cursor on screen, the approval dialog wording,
and takeover with a real mouse. Needs a live lead and a disposable project.
