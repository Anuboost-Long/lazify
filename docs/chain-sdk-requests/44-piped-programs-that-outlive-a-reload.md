# 44 — Long-running piped programs that outlive a page reload

Status: drafted 2026-12-25, not sent. It waits for the owner's go-ahead on
`docs/features/agent-chat-mode.md`.

## What the app needs

Chat mode (`docs/features/agent-chat-mode.md`) talks to an agent CLI over its
standard input and output, one JSON message per line, for as long as the
conversation is open. For a program run this way the app needs:

1. It keeps running when the page reloads or navigates, and ends when the app
   quits.
2. The app can list the programs it started, running or ended, with a label and
   metadata the app supplied, the process id and the start time.
3. The app can reattach from a known point with no gap and no duplicate, so a
   permission request printed while no page was listening still arrives.
4. Standard output and standard error stay separate, and standard output is
   exact.
5. Retained output has a limit the app sets. When something had to be dropped,
   it is dropped in whole lines and the app is told.
6. After reattaching, the app can write to the program, close its input, and
   stop it with everything it started.
7. The app learns of an exit that happened while no page was listening, with the
   exit code.
8. Working-directory permission checks, environment values and program lookup
   behave as they do for piped programs now.
9. The behaviour on Windows and Linux is stated.

## Why it is needed

An agent can edit files and wait for a permission answer for minutes. If the page
reloads in between, the app must not leave an agent running that the user can
neither see nor stop. The program also still holds its conversation: resuming it
in a second program makes Claude Code lose messages, and Codex refuses to open it.

## What was checked (2026-12-25)

- `desktop.processRunner` covers everything except reattaching. Its handles live
  in the page (`packages/sdk/src/process-runner.ts`, `pending`), it has no list or
  attach, and the page-load hook in `packages/cli/templates/lib.rs`
  (`release_abandoned_work`) does not touch its processes. That a reload leaves
  the program running and unreachable is read from the code, not tried in an app.
- `desktop.terminal` already lists, keeps a numbered backlog and reattaches
  without a gap, but it is a terminal: standard error is mixed in, input is echoed
  unless the program's terminal is reconfigured, and the backlog may cut a line.
  On macOS a shell line that turns echo off gave clean output in a test outside
  Chain. The app would use that only for a prototype.

## Constraints from the app

- One message can be large (a file's contents or an image), so input and output
  lines can reach several megabytes.
- Several programs run at once, across projects.
- Losing output is acceptable if the app is told. Losing it silently is not: a
  dropped permission request would leave the agent waiting forever.
