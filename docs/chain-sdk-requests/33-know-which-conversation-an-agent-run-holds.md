# 33 — Know which conversation a running agent holds (Codex)

## What the app needs

Swarm leadership (`docs/features/swarm-leadership.md`) restarts an open agent
session in place as a swarm lead, resuming its conversation. To resume the right
conversation the app must know which transcript a given running terminal holds.

Concretely: for a run the app started, give the app the id of the conversation
that run is working in, as soon as it exists and for as long as the run lives.
It is enough to learn it from the terminal's own metadata or from a way to
choose the id before the run starts.

## Why it is needed

With two sessions of the same agent open in one folder, the app cannot tell
which transcript belongs to which run. It used to take the newest one, which can
resume a different session's conversation. It now refuses to re-lead such a
session unless the id is known.

## What was checked (2026-12-18, real CLIs on this machine)

- **Claude**: `claude --session-id <uuid>` chooses the id at launch. A
  throwaway `claude -p … --session-id X` reported `session_id` X, and
  `claude -p … --resume X` reported the same X and wrote no second transcript.
  The app now passes a uuid it generates and stores it in the run's metadata.
  Nothing is needed from Chain for Claude. An interactive `claude --resume X`
  (run in a pty, in a scratch folder) also kept id X: it appended to the same
  transcript with `sessionId` X and wrote no second file. The app therefore also
  records X for runs it resumes.
- **Codex**: `codex --help` and `codex resume --help` show no flag to choose a
  session id at launch. `codex resume [SESSION_ID]` accepts an id or a session
  name, but nothing names a session when it starts. Codex picks its own id and
  records it inside its transcript file, with no link to the terminal run that
  produced it.

- **Codex, marker experiment** (scratch folder, throwaway `codex exec`, session
  deleted afterwards): a unique string passed with
  `-c developer_instructions="<marker>"` appears in that session's own transcript,
  as a developer message in the fourth record, not in `session_meta`. So the app
  could match a run to its transcript exactly by a launch marker, scanning the
  early records of transcripts whose `cwd` is the project. Not adopted: that key
  replaces any `developer_instructions` the user's own Codex config sets, and the
  marker becomes visible to the model. Other keys that reach the transcript
  (sandbox writable roots) change what the session may write. The app needs a
  carrier that changes nothing else, or the id from Chain.

## Why existing capabilities do not cover it

- `desktop.terminal` metadata carries only tags the app sets itself, and the app
  does not know Codex's id at launch.
- Matching by newest transcript, by start time or by folder is a guess and is
  wrong when two sessions start close together.

## Constraints from the app

- Must not need the app to read another process's memory or files by guess.
- Must work for a run that was started before an app reload.
- A run whose id is not known yet may simply report none; the app then keeps
  refusing to re-lead it.

## Possible shapes (the app does not mind which)

- A per-run "session id" the terminal capability reports once the agent prints
  or records it.
- A launch-time way to set the Codex session id or name (upstream Codex change).

## Left out

Claude sessions already running before this change carry no recorded id in the
app's metadata. The app cannot recover it for them and they remain guarded until
relaunched.
