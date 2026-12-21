# Computer control as a standalone Chain product

**Proposal.** Ship the same versioned TypeScript engine inside two independently signed apps. Start in Lazify. The standalone app should work on a clean machine without Lazify, a project, an agent CLI or a background service. Each run belongs to one visible host. The eventual target is any user-selected desktop app within OS and user permissions.

## Evidence and limits

**Repository facts.** Paths are relative to lazify-chain. SDK paths below use SDK = `../chain-sdk/`. Contract references use `SDK/agent-docs/capabilities/<name>/CONTRACT.md`.

- `AGENTS.md`, `SDK/AGENTS.md` and `SDK/docs/ARCHITECTURE.md` put SDK calls behind Lazify's `src/platform/`. Chain Core handles native IPC, permissions and normalized errors. Chain requires contracts before implementation, capability detection and cross-platform evidence before stability.
- `src/features/agents/lib/swarm/swarm-mcp.ts` builds assistant tools including sessions, tasks and speech and folds them into swarm tools. `src/platform/agent-server.ts` mounts routes via `src/platform/lint-bridge.ts`. The **agent-server** contract provides loopback HTTP with no built-in authentication. MCP framing belongs to the app. This says nothing about the strength of individual route checks.
- **vision** recognizes text in supplied images. **shortcuts** handles named editing commands. **models** installs data packs for bundled engines. **Inference** from the SDK capability directory and these contracts — whole-desktop capture, cross-app input, a global emergency stop and general VLM inference need separate validation or new requests. None is assumed available.
- `src/platform/speech.ts` exposes recording and passes a temporary recording to speech transcription. **speech** specifies local processing. `src/platform/tts.ts` pins an English Kokoro pack by size and hash and maps two speakers. **tts** documents the GPL opt-in for espeak-ng. **updates** separates owner signatures from Apple signing and leaves checking, downloading and installing to the host.

**Not verified** — runtime behavior, current OS prompt wording, release credentials, distributability, external MCP client compatibility and provider performance. Everything below is proposed design or engineering judgment. No app or SDK changes are implied.

## Three deployment choices

| Choice | Execution and ownership | Main tradeoff |
| --- | --- | --- |
| A. Embedded library (recommended) | Both hosts bundle the engine. The active host invokes its own Chain runtime. | No service lifecycle or mandatory IPC. Separate grants, version drift and competing runs need handling. |
| B. Standalone app as broker | Lazify pairs with the visible standalone app over authenticated local MCP. Only that app observes and acts. | One permission owner and queue. Lazify depends on another installation, compatible versions and broker availability. |
| C. Dedicated controller process | Both UIs are clients of a separately signed per-user Chain controller with its own approval window. | Can survive UI restarts and arbitrate clients. Adds lifecycle, client identity, recovery and update coordination. Chain support for this deployment is not verified. |

Choose A while Lazify must ship first. Move to B if repeated grants or simultaneous clients dominate support costs. Reserve C for an explicit requirement to outlive the UI. Under A, require exclusive control across cooperating hosts before enabling input in both products. If Chain cannot guarantee exclusion, keep the second host observation-only.

## Ownership and execution

- **Portable core** owns typed tool schemas, bounded observe → propose → authorize → act → verify transitions, risk classification, cancellation and redacted event types. Inject observation, action, planner, clock, policy and audit ports. No React, SDK, app globals, workspace paths or process launches. Test with recorded synthetic scenes and fake ports.
- **Host** owns the trusted approval surface, target picker, limits, credentials, model choice, voice, retention and visible Stop. Lazify adapts its assistant dispatcher in `src/features/agents/lib/swarm/swarm-mcp.ts` and adds SDK wrappers under `src/platform/`. Keep control outside the shared swarm tool array. Standalone supplies a compact instruction panel, target preview and activity history using the same core. Neither host imports the other's renderer or account store.
- **Chain** should expose reusable observation and input primitives through its public SDK. Request selected-window capture, stable opaque target handles, focus and geometry revisions, permission state and revocation first. Later request semantic element actions, pointer and keyboard fallback, exclusive expiring control, global stop and release of held inputs on disconnect. Native execution must enforce scope, expiry and target preconditions even if the renderer stalls. Keep prompts and business policy in the host. File needs separately under `docs/chain-sdk-requests/` as milestones demand, following `AGENTS.md`.

The model only proposes. Treat screen text and model output as untrusted data. Bind each approval to the exact target, action digest and observation revision. Recheck after the approval UI yields focus. If focus, content or bounds changed, invalidate and observe again. Block password fields, protected surfaces and ambiguous targets. Require fresh human approval for sending, purchases, deletion or privilege changes once supported. Exclude these entirely from early releases. Stop cancels planning and queued actions, invalidates grants and drops late replies. An already dispatched action may have taken effect.

## Stable tool boundary

Start with in-memory dispatch. Map the same schemas to JSON-RPC 2.0 MCP-style `initialize`, `tools/list` and `tools/call` for external assistants. Negotiate the transport version separately from tool schema major 1. Advertise supported operations only. Permit additive optional result fields within a major, reject unknown action fields and incompatible majors, and keep fixtures for both hosts. Full MCP conformance is not verified.

| Tool | Example arguments | Structured result |
| --- | --- | --- |
| `computer_observe` | targetId | observationId, revision, expiry, viewport, permitted elements and optional scoped image reference |
| `computer_act` | observationId, actionId, operation = press, elementId | status, receiptId, reason if blocked |
| `computer_status` | actionId | pending, denied, dispatched, verified or unknown with evidence reference |
| `computer_stop` | no arguments | cancelled run and last dispatched action |

The host creates the run from user intent. Derive identity and scope from authenticated context. Tool arguments cannot grant permission. Use opaque run-local references, expire images in memory and authorize reads separately. Prefer element IDs. For later clicks use image pixel coordinates relative to the captured crop's top left, with native mapping to the original display and scale. Never reuse coordinates after a revision change.

Example — observe window W, request press of E in observation O with action ID A, return pending while the host asks, then check status and observe the expected state change. Serialize mutations. Cache results by run and action ID, reject changed payloads under the same ID. On timeout return unknown and reconcile visually before another attempt. After a crash expire the run and never replay. Distinguish invalid RPC arguments from tool failures such as stale observation, permission denied, busy and unsupported.

For external access use a dedicated route, high-entropy per-run bearer credential delivered through a trusted client channel, strict Host and Origin validation, bounded bodies and short deadlines. Never put secrets in URLs, prompts or logs. Reject unauthenticated discovery too. Disable the route if secure provisioning or request validation is unavailable. A local caller or swarm leader alone has no control authority. Keep Stop available outside MCP.

## Voice and model adapters

Push to talk → stop recording → local transcription → editable instruction → same run as typed input. Show uncertain names and destinations for correction. Use `src/features/agents/lib/assistant/say/voice-output.ts` as the Lazify integration point and `src/platform/tts.ts` for Kokoro. Speak short verified outcomes, omit sensitive text, pause listening during playback and cancel speech on interruption. Never accept synthesized audio as approval. Fall back to text if recording, language support, pack integrity or synthesis fails. Review GPL distribution obligations before enabling Kokoro in each build.

One planner port accepts goal, sanitized observation, allowed tool schemas, recent receipts, deadline and cancellation signal. Return one validated proposal, clarification or final answer. Advertise image support, size limits and tool support. Apply identical policy and postcondition checks across providers.

- **Cloud vision API** offers lower local compute needs at the cost of network latency, usage charges and disclosure. Show provider and exact outgoing crop, require opt-in, redact before transfer and block if reliable isolation fails. Use host SDK adapters for transport and credentials.
- **Local VLM** can keep frames on device. Start with an explicitly configured local inference endpoint with remote forwarding disabled and verified before claiming offline operation. Benchmark memory, cold start, small-text accuracy and cancellation. A bundled engine would need separate Chain validation. Never silently switch to cloud. Compare both on the same synthetic tasks using completion, wrong-target attempts and median time per verified action.

## macOS onboarding and distribution

1. Start with typed input and a demo image. Explain what can be seen, where frames go and how to stop. Show a persistent active indicator and selected app.
2. On first live observation, explain Screen Recording access and offer a Chain-mediated request or Settings guidance. Recheck on return and offer relaunch if required. Preview only the selected window. Denial leaves demo mode usable.
3. Ask for Accessibility when enabling actions, microphone on first voice use and speech recognition only when required by the engine. Show separate ready, denied and unavailable states. On revocation stop immediately and clear frames. Test each signed app independently. Do not assume grants transfer.
4. Give standalone a distinct bundle ID and preserve Lazify's `package.json` identifier. Plan Developer ID signing, hardened runtime, notarization and stapling for macOS distribution. Verify installed builds on clean and upgraded machines, including attribution of prompts to the intended executable.
5. Use separate feeds and signing keys per product, protect private keys in release CI and ship core and host together. Configure `chain.updates` in each package per `AGENTS.md`. Schedule checks via the host, show download progress, defer install until idle, revoke runs before relaunch and require fresh intent afterward. Test tamper rejection, interrupted download and recovery via a newer signed corrective build.

## Milestones and portability

| Stage | Deliverable and exit check |
| --- | --- |
| 1. Smallest useful slice | In Lazify, type “What does this dialog say?” Select one macOS window, capture once through Chain and return local OCR with preview. No input, cloud, agent socket or voice required. Verify denial, closed window and no neighboring-window pixels. A supplied image can test the flow while capture is pending. |
| 2. First controlled action | In a disposable test app, press one approved non-destructive button and verify a visible change. Require working Stop, bounded run and stale-target rejection. Test focus theft, duplicate requests and revocation. |
| 3. Assistant integration | Add authenticated tool access, planner adapters and push-to-talk with Kokoro. Verify forged calls fail, spoken feedback cannot trigger another run and local mode stays local. |
| 4. Independent product | Package the second host. Demonstrate the same task without Lazify installed, test competing hosts and upgrade both independently. Expand to explicitly scoped multi-app tasks one transition at a time. |
| 5. Windows validation | Run the same contract fixtures on installed Windows builds before stabilizing shared behavior. Publish capability gaps and disable unsupported operations. |

**Porting risks (inferences, not verified).** Investigate macOS Accessibility versus Windows UI Automation for role names, missing controls and unstable element IDs. Test mixed DPI, negative monitor origins, rotated displays, keyboard layouts, IMEs and modifier release. Expect elevated windows, secure desktops and protected content to limit coverage. Fail closed instead of escalating. Validate Windows signing, update recovery, speech locales and local inference acceleration separately. Keep Settings instructions in host presentation and OS mechanics in Chain adapters. Branch on reported capabilities.

## Recommendations

Ship the embedded core and one-window read-only flow first. Gate input on native cancellation and target validation. Prove standalone independence and authenticated tool access before expanding to multi-app control.
