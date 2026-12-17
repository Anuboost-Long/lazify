# Approval checkpoint plan

Scope: `src/features/agents/lib/app-control/approval` only. Files: `risk.ts`, `adapter.ts`, `approval.test.ts`.
No existing file is edited and nothing is imported into the app.

## Risk table

`classify(control: ControlInfo, action: ControlAction): Verdict` where `Verdict = "refuse" | "approve" | "none"`.
`ControlInfo` is a plain descriptor (no DOM), so the table is testable without a browser:
`{ role, label, inputType?, name?, autocomplete?, inConfirmDialog, inTerminal, markedWrite }`.

| Situation | Verdict |
|---|---|
| `type` into password-like field (`type=password`, `autocomplete` current/new-password, name/label matches password/secret/token/api key/otp/cvv…) | refuse |
| `type` into any other field (write) | approve |
| `select` / `toggle` that changes data (`markedWrite`) | approve |
| click on a control in a confirmation dialog (`alertdialog`, `[data-agent-confirm]`) | approve |
| click marked `data-agent-risk="write"` | approve |
| any send to a terminal (`type`/`click` inside `.xterm`/`[data-agent-terminal]`) | approve |
| click on navigation (link, tab, menu item to a route) | none |
| tab switch | none |
| scroll | none |
| expand/collapse (`aria-expanded` disclosure, `<summary>`) | none |
| anything else unmarked | none (reads) |

Precedence: refuse > approve > none. A refused action never reaches approval.

## Adapter signatures

```ts
export type Decision = "approved" | "declined" | "timed out" | "refused";
export type AskApproval = (request: ApprovalRequest) => Promise<Approval>; // = requestApproval
export function describeAction(control: ControlInfo, action: ControlAction): string;
export async function guardAction(
  control: ControlInfo, action: ControlAction, ask: AskApproval,
): Promise<Decision>;   // caller runs the DOM action only when result is "approved"
```

`guardAction` returns `"approved"` immediately for verdict `none` without asking, `"refused"` for password-like fields without asking,
otherwise asks and returns the answer. Declined or timed out means the caller does nothing.

## Mapping onto requestApproval / ApprovalRequest

`ApprovalRequest` is a union of `start` and `message`; neither fits app control exactly and the file is not editable here.
The adapter builds the existing `message` shape:

```ts
{ kind: "message", projectPath: "lazify:app-control", projectName: "Lazify",
  workerName: "Lazify app", message: describeAction(...) }   // e.g. 'Click "Delete project"'
```

- `ask` is injected (real value: `requestApproval`), so the lib needs only a type import and tests need no localStorage.
- `projectPath` is a sentinel that can never be in the user's allowed-projects list, so `requestApproval`'s
  allow-list bypass cannot silently approve app control.
- Timeout stays `requestApproval`'s own 120 s.
- Typed text is shown truncated in the message; never for refused fields.

## Handoffs (outside scope, not done)

- Optionally add a dedicated `kind: "app-control"` to `ApprovalRequest` and the `ApprovalBody` in `SwarmBridge.tsx` for nicer wording.
- `actions/risk.ts` (other worker) classifies by DOM; a thin wiring step later can build `ControlInfo` from an `Element`
  and call `guardAction`. Not done here.
