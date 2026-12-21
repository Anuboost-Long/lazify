# 02 — Prior art and approaches for full computer control

Research date: 18 December 2026. Research only; nothing was installed, downloaded or run.

## How to read this document

- **[F]** fact read on a primary source (vendor docs, paper, repository) during this research.
- **[V]** vendor's own claim or self-reported benchmark number. True that they claim it; not independently confirmed.
- **[S]** secondary source (aggregator, blog). Treat as a lead, not as evidence.
- **[I]** my inference.
- **[NV]** not verified: I could not confirm it on a primary source.
- "(summary)" after a number means the page was too long to read verbatim and the figure came from an automated extract of the page. Check the source before quoting it outside this document.

This field moves monthly. Every number carries its date. Model names (Claude Fable 5.x, GPT-6.x, Gemini 4, Qwen3.8) are as they appear on vendor pages on the research date.

---

## 1. Summary

1. **Hybrid, semantic-first is now the winning design.** The strongest recent evidence (Microsoft's Hybrid Computer Use paper, 30 Oct 2026) shows that giving a general model three channels — code/shell, accessibility tree with short refs, and pixels — beats an accessibility-plus-screenshot baseline on four benchmarks while cutting cost per task by 46–59% [V]. Removing the accessibility channel costs about 2.8 points and 14% more time; removing the pixel channel costs nothing measurable on OSWorld 1.0 [V]. The pixel channel still matters for apps with no usable tree.
2. **Lazify's existing ref-based snapshot is the same pattern that Playwright MCP, Microsoft HCU and the better macOS open-source servers converged on.** It should be extended to the OS, not replaced by a screenshot loop. [I]
3. **General frontier models now beat specialised GUI models.** On OSWorld-Verified the top general models report 83–86% against a 72.4% human baseline [V][S]; the original benchmark is close to saturated. The discriminating benchmark is now OSWorld 2.0 (long tasks), where the best binary completion is about 32–35% [V][S]. Short tasks work; hour-long autonomous work mostly does not.
4. **Latency is the main obstacle for voice.** Measured figures are roughly 7–18 seconds per model turn and 1.5–8 minutes per OSWorld-1 task [F, from papers]. A voice assistant has to be designed around that: narrate, batch actions, prefer semantic and programmatic channels, and keep "stop" outside the model.
5. **Local models are viable as an option, not as the default.** An open 27B model (Qwen3.8-27B, Apache-2.0, Aug 2026) self-reports 84.3% on OSWorld-Verified [V], but needs roughly a 32–64 GB Mac [S]. Models that fit 16 GB (4–9B) are grounding-capable but markedly weaker at multi-step tasks.
6. **Benchmarks overstate certainty.** An audit of 150 FAIL-scored trajectories found 15.3% of the verdicts were wrong [F]. Most headline scores are self-reported under different harnesses. Lazify needs its own small task suite.

---

## 2. Vendor systems

### 2.1 Anthropic — computer use tool and desktop products

**API tool** (source: https://platform.claude.com/docs/en/agents-and-tools/tool-use/computer-use-tool, read 18 Dec 2026)

- [F] Current form is a client toolset, `{"type": "computer_toolset_20260801"}`, no beta header, 17 member tools: `screenshot`, `zoom`, `left_click`, `right_click`, `middle_click`, `double_click`, `triple_click`, `left_click_drag`, `mouse_move`, `left_mouse_down`, `left_mouse_up`, `cursor_position`, `scroll`, `type`, `key`, `hold_key`, `wait`.
- [F] Supported by Claude Fable 5.2, Mythos 5.2, Opus 5.5, Sonnet 5.5 and Haiku 5.5. Earlier versions `computer_20251124` and `computer_20250124` remain for older models. Release dates are not on the page.
- [F] **Observation is screenshot-only.** No accessibility tree or DOM input for this tool. A separate browser tool returns accessibility trees and page text.
- [F] The model may return several actions in one turn; the app runs them in order and stops at the first failure. This matters for latency (section 6).
- [F] `zoom` returns a full-resolution crop of a region; the docs recommend it for dense UIs because "coordinate accuracy degrades on high-density displays".
- [F] Cost basis: the toolset adds about 4,500 input tokens per request. An image costs `⌈width/28⌉ × ⌈height/28⌉` tokens; a 1920×1080 screenshot is 1,560 tokens on the standard tier and 2,691 on the high-resolution tier. No per-action fee.
- [F] Prices per million tokens (input / output): Opus 5.5 $4 / $20; Sonnet 5.5 $2 / $10; Haiku 5.5 $0.10 / $0.50 (prompts up to 100k tokens); Fable 5.2 $8 / $40. Cache reads are 0.05× input on Opus 5.5 and Sonnet 5.5. (https://platform.claude.com/docs/en/about-claude/pricing)
- [F] Stated safety guidance: dedicated VM or container, no sensitive data, domain allowlist, human confirmation for consequential actions. Classifiers scan tool results (screenshots) for prompt injection.
- [F, summary] Stated limitations: slower than a human, may hallucinate coordinates, scrolling and spreadsheet work may need retries.

**Desktop products** (sources: https://support.claude.com/en/articles/14128542-let-claude-use-your-computer-in-cowork, https://code.claude.com/docs/en/computer-use)

- [F] Computer use exists in the Claude desktop app (macOS and Windows) and in the Claude Code CLI (macOS 14+ only). It uses screenshots plus clicks, typing, scrolling and shortcuts, with the macOS Accessibility and Screen Recording permissions.
- [F] **Background operation:** "On macOS (version 15 or later), Claude works in background windows" and does not take over the pointer or keyboard.
- [F] **Tool priority:** connectors first, then the browser, then screen interaction. Computer use is described as the last resort.
- [F] **Permission model worth copying:** approval per app, lasting the session; app categories fixed to tiers — *view only* (browsers, trading apps), *click only* (terminals and IDEs: no typing), *full access* (most others); some categories off limits by default; a user blocklist.
- [F] Stated limits: no sandbox between Claude and the user's apps; prompt-injection scanning is "still early"; complex tasks sometimes need a second try; slower than connectors.
- [S][NV] Launch dates: research preview on Mac about 23 March 2026 (MacRumors, https://www.macrumors.com/2026/03/24/claude-use-mac-remotely-iphone/); background mode about 2–3 September 2026 (third-party blogs disagree by a day). Not on the primary pages.

### 2.2 OpenAI — Operator, CUA, and the current computer tool

Sources: https://openai.com/index/computer-using-agent/ (23 Jan 2025), https://openai.com/index/introducing-chatgpt-agent/ (17 Jul 2025), https://developers.openai.com/api/docs/guides/tools-computer-use, https://developers.openai.com/api/docs/pricing, https://learn.chatgpt.com/docs/computer-use (all read 18 Dec 2026).

- [F] **Operator / CUA, 23 Jan 2025:** GPT-4o vision plus reinforcement-learned reasoning. Self-reported 38.1% OSWorld, 58.1% WebArena, 87.0% WebVoyager [V]. Stated weaknesses: "not precise at text editing", unfamiliar UIs.
- [F] **ChatGPT agent, 17 Jul 2025** merged Operator and deep research; the Operator site was to be sunset "a few more weeks" later (no date given). That page now carries an "outdated" banner.
- [F] **Today's API:** `tools: [{type: "computer"}]` on general models (examples use `gpt-6.2-sol`). Screenshot-only pixel coordinates. [F, summary] Actions: `click`, `double_click`, `drag`, `move`, `scroll`, `keypress`, `type`, `wait`, `screenshot`, batched in an ordered `actions` array. A separate `BrowserToolset` path uses page structure instead of pixels, and the guide documents a code-execution pattern.
- [F] Prices per million tokens (input / output): gpt-6.2-sol $2 / $10; gpt-6.1-terra $1 / $5; gpt-6.3-astra $8 / $40; gpt-5.6-luna $0.20 / $1.20.
- [F, summary] **ChatGPT/Codex desktop computer use:** macOS and Windows, screenshots plus input via Accessibility and Screen Recording. On macOS a scoped task can run while the user works elsewhere; on Windows it runs in the foreground and moves the real pointer. Per-app "Always allow". It cannot automate terminal apps or itself, and cannot approve system security prompts.
- [F, summary] A changelog entry dated 14 Dec 2026, "Skydive in the ChatGPT desktop app for Mac", describes controlling the Mac "by voice or text". This is the closest shipped product to the capability being researched. Details not read. [NV]
- [NV] Which models officially support the computer tool, the fate of `computer-use-preview` (one blog says shut down 23 Jul 2026), and the Atlas browser's agent mode were not confirmed on primary pages.

### 2.3 Google — Project Mariner and Gemini computer use

Sources: https://blog.google/technology/google-deepmind/gemini-computer-use-model/ (7 Oct 2025), https://aistudio.google.com/docs/computer-use, https://aistudio.google.com/docs/pricing, https://en.wikipedia.org/wiki/Project_Mariner.

- [S] Project Mariner launched 11 Dec 2024 as a Chrome-extension research prototype and "was discontinued on May 4, 2026" (Wikipedia, citing Google's Labs page, which I did not read). Successor not confirmed. [NV]
- [F] Gemini 2.5 Computer Use (7 Oct 2025) was browser-first: "not yet optimized for desktop OS-level control". Google's own chart put it at "70%+ accuracy, ∼225 sec latency" on Online-Mind2Web via the Browserbase harness [V] — 225 seconds per task is the vendor's *best-latency* claim.
- [F] Today computer use is a tool on general Gemini models: `tools=[{"type":"computer_use","environment":"browser"}]` on `gemini-4-hydrogen`. [F, summary] Environments are browser, mobile and desktop; the browser set has 21 actions.
- [F] Observation is screenshots (plus current URL). No DOM input found.
- [F] Safety is built into the loop: a response may carry a `safety_decision` of `require_confirmation` or `blocked`. [F, summary] Prompt-injection detection is opt-in.
- [F] Prices per million tokens (input / output): Gemini 3.8 Flash $0.75 / $3.75 until 31 Dec 2026, then $1.50 / $7.50; Gemini 4 Hydrogen $1.50 / $7.50; Neon $3 / $15; Carbon $4 / $20.
- [NV] Coordinate convention (0–999 normalised versus pixels) is stated inconsistently within the docs page.

### 2.4 What the three vendors have in common

| | Anthropic | OpenAI | Google |
|---|---|---|---|
| Dedicated computer-use model? | No, general models | No, general models (was CUA in 2025) | No, general models (was 2.5 CU in 2025) |
| API observation | Screenshot only | Screenshot only | Screenshot (+URL) |
| Batched actions per turn | Yes | Yes | Not confirmed |
| Separate structured browser path | Yes (browser tool) | Yes (`BrowserToolset`) | Not confirmed |
| Background use on macOS desktop | Yes (macOS 15+) | Yes (macOS) | Not found |
| Built-in confirmation signal | Classifier + guidance | App-level prompts | `safety_decision` |

[I] All three abandoned separate "computer-use models" during 2026 in favour of a tool on their general models, and all three steer developers to structured paths (connectors, browser DOM, code) before pixels. Their *APIs* remain screenshot-only because a vendor cannot assume an accessibility bridge exists on the customer's machine; an application that owns the machine-side bridge, as Lazify would, is not bound by that.

---

## 3. Open-source systems

Repository facts read on GitHub on 18 Dec 2026 unless noted.

| Project | What it is | Sees | Acts | Status and notes |
|---|---|---|---|---|
| **Playwright MCP** (microsoft/playwright-mcp, Apache-2.0, 41k stars) | MCP server for browsers | Accessibility snapshot with element refs by default ("not pixel-based input"); `--caps vision` adds coordinate tools | Playwright / CDP | [F] The reference implementation of the ref-based pattern. Refs are valid only for the snapshot they came from [S]. Snapshot size ranges from a few thousand tokens to 100k+ on heavy pages [S]. |
| **browser-use** (MIT, 124k stars) | Python browser agent | DOM/accessibility ids; screenshots for judging | Raw CDP; the model writes Python in a REPL | [F] Has moved from "click element N" to code-writing against the browser. Self-reports 97% Online-Mind2Web (Mar 2026) [V], obtained with heavy prompt search [S]. |
| **Hybrid Computer Use** (Microsoft Research, MIT) | MCP server: AX + GUI tools beside the agent's shell | Compact AX tree with short refs and diffs; screenshots on request | AX actions, synthetic input, code | [F] Linux, macOS (AXUIElement, CoreGraphics, ScreenCaptureKit), Windows. Best current evidence for hybrid; see section 4. |
| **Cua** (trycua/cua, MIT, 36k stars) | Driver, Lume macOS VMs, SDK, benchmark | Tree plus screenshot by default (per HCU paper) | Background input "without moving your pointer or taking focus when the app and platform support it" | [F] The baseline HCU compares against. Useful as a sandbox (VM) reference. |
| **Agent S** (simular-ai, Apache-2.0, 13k stars) | Agent framework plus Mac/Windows apps | Screen (method unspecified) | Mouse and keyboard; sandbox VM mode | [V] S3: 72.6% OSWorld using best-of-N over about 10 rollouts — the shipped CLI does not reproduce that [S]. S4 with Qwen3.8-27B: 21.3% OSWorld 2.0 binary. |
| **UI-TARS-desktop** (bytedance, Apache-2.0, 40k stars) | Desktop app around the UI-TARS vision model | Screenshots only | Mouse and keyboard | [F] **Archived 9 Nov 2026.** Released 7B model scores 27.5% OSWorld, 49.6% ScreenSpot-Pro [V]; the stronger UI-TARS-1.5 and UI-TARS-2 (47.5% OSWorld, Sep 2025 [V]) were never fully released. Do not build on it. |
| **OmniParser** (microsoft, 26k stars) | Screen parser: detects and captions UI elements in a screenshot | Screenshot | Nothing (parser only) | [V] v2: 39.5% ScreenSpot-Pro, about 0.6 s per frame on an A100 GPU. Turns pixels into a pseudo-accessibility list. Now behind end-to-end grounding models on accuracy. Mixed licences (some detectors AGPL). |
| **Open Interpreter** (Apache-2.0, 69k stars) | Originally "LLM runs code on your machine" | — | Code | [F] Now a Rust rewrite forked from OpenAI Codex; computer use is delegated to trycua. No longer a distinct approach. |
| **SeeAct** (OSU, 853 stars) | 2024 research web agent | Screenshot + HTML, set-of-marks | Playwright | [F] Last news Nov 2024. Historically important (showed grounding was the bottleneck); not a base to build on. |
| **macOS-use** (browser-use) | Early Mac agent | — | — | [F] **Archived 25 Sep 2026.** |
| **Peekaboo** (MIT, 5.6k stars) | macOS CLI, menu-bar app, MCP server | Screenshots plus AX map with element ids | Semantic actions (menu click, set-value) plus input | [F] macOS 15+. Background delivery "when Peekaboo can resolve the process". Active (v4.9.x). |
| **mac-computer-use-mcp** and similar small Swift servers | AX-first MCP servers | Numbered AX tree with diffs; optional window-only screenshots | AX actions; events posted to the target process | [F] Tiny projects (this one has 0 stars), but they document the technique: "Your pointer never moves", with exceptions for games, remote desktops and some Electron apps. |

[I] Three things stand out. Screenshot-only open-source desktop agents (UI-TARS-desktop, macOS-use) have been archived. The projects that are alive are either browser-structured (Playwright MCP, browser-use) or accessibility-first with a pixel fallback (HCU, Cua, Peekaboo). And nearly all of them now ship as MCP servers, which is how Lazify already exposes `app_*` tools.

---

## 4. Screenshot-only vs accessibility tree vs hybrid

### 4.1 The trade-off

| | Screenshot only | Accessibility / DOM tree | Hybrid (tree first, pixels and code when needed) |
|---|---|---|---|
| Works on any app | Yes | Only where the app exposes a tree | Yes |
| Targeting | Predicted coordinates; degrades on dense, small or high-DPI targets | Element ref; no coordinate error | Ref where possible |
| Wrong-element risk | Misclick lands on a neighbour | Stale ref; mislabeled element | Both, but refs can be re-checked before acting |
| Tokens per observation | ~1,300–2,700 per screenshot (Anthropic formula) | ~400–2,000 for a compact view; up to 30k+ for a raw dump | Lowest overall in HCU's tests |
| Sees layout, colour, images, canvas | Yes | No | Yes, on request |
| Reads exact text | Via the model's vision; errors on small text | Exact | Exact |
| Can act without moving the user's pointer | Only with OS-specific tricks | Yes, through accessibility actions | Yes for the semantic part |
| Prompt-injection surface | Anything visible | Anything in labels and values | Both |

### 4.2 Evidence

**Hybrid Computer Use** (Microsoft Research, arXiv 2610.41432, 30 Oct 2026; https://microsoft.github.io/Hybrid-Computer-Use/). All [V]; numbers marked (summary) need checking against the PDF.

- OSWorld 1.0 ablation, GPT-5.4, mean of three runs (summary):

  | Configuration | Score | Steps | Time per task | Cost per task |
  |---|---|---|---|---|
  | Hybrid (code + AX + GUI) | 65.59 | 28.6 | 351 s | $2.52 |
  | Without GUI (code + AX) | 66.08 | 32.2 | 352 s | $2.45 |
  | Without AX (code + GUI) | 62.79 | 33.3 | 402 s | $2.82 |
  | Cua Driver baseline (tree + screenshot each step) | 62.30 | 40.7 | 501 s | $5.65 |

- The same hybrid interface improved four different models on OSWorld 1.0: GPT-5.4 +3.3, Claude Opus 5.5 +2.9, Grok 4.7 +6.8, Gemini 3.8 Flash +12.9 points (summary). Weaker models gain the most from a semantic channel.
- macOS specifically (MacAgentBench, 28 UI-dependent tasks, GPT-5.4): 25/28 completed against 24/28, in 545 s against 876 s, at $0.72 against $1.49 per task (summary). Of the hybrid's tool calls, 50% were AX, 29% shell, 22% GUI.
- OSWorld 2.0 (108 long tasks): hybrid with Claude Opus 5 scored 72.06 partial / 35.19% binary at $22.67 per task, against the official screenshot-loop result for the same model of 68.31 / 31.43% at $28.43.
- **Models differ in which channel they choose.** GPT-5.4 sent 80% of desktop requests to AX; Claude Opus 5.5 sent 94% to the GUI channel (summary, project page). [I] A Claude-driven assistant will lean on pixels unless the tool descriptions and brief steer it to the tree.
- A compact tree matters: for one Obsidian window, the stock OSWorld XML dump was 30,526 tokens; the compact projection was 1,237 (summary).
- Stated limits of the accessibility channel: custom-drawn content may expose nothing, objects may not map one-to-one to widgets, virtualised list items may be absent until rendered. No per-app coverage rate is given. [NV]

**Other evidence**

- [F] Playwright's own guidance is that the snapshot mode is the default and vision is opt-in for canvas-like UIs (https://github.com/microsoft/playwright-mcp).
- [F] ComponentBench (arXiv 2608.18307, COLM 2026): across 97 web component types, agents fail on editable data grids and spatial controls, and "clutter and spacing disproportionately burden visual agents".
- [F] OSWorld's maintainers note "Higher screenshot resolution typically leads to improved performance" and "Current VLM agents are not robust to UI layout and noise" (http://osworld-v1.xlang.ai/).
- [F] Dynamic content is a blind spot of step-wise screenshots: agents observe about one frame every 3–5 s and miss what happens between frames; adding narrated inter-step keyframes raised success by 17–48 points on a dynamic-task benchmark (arXiv 2606.29472, abstract only).
- [NV] I found no study that runs screenshot-only, tree-only, code-only and hybrid on identical model, harness and tasks. HCU's ablation is the closest. I also found no measurement of accessibility-tree coverage across common macOS apps; that gap is worth filling with a small in-house survey.

---

## 5. Grounding accuracy

"Grounding" is turning "the Save button" into the right screen location. It is only a problem for the pixel channel; a ref-based channel has no grounding step.

ScreenSpot-Pro (high-resolution professional apps, small targets) is the hard benchmark. Aggregator listing, https://www.sota2.com/research/sota/gui-grounding-on-screenspot-pro-test, read 18 Dec 2026 [S]:

| Model (size class) | ScreenSpot-Pro |
|---|---|
| VISTA (≥30B, multi-view) | 74.1 |
| VISTA (≈4B, multi-view) | 71.6 |
| Holo2 (≥30B) | 66.1 |
| MAI-UI (≈8B) | 65.8 |
| Step-GUI (≈8B) | 62.6 |
| UI-Venus (72B) | 61.9 |
| UI-TARS-1.5-7B | 41.6 (model card claims 49.6) |
| OmniParser v2 | 39.5 [V] |
| Best model at benchmark launch (late 2024) | 18.9 [F] |

- [V] Fara1.5 (Microsoft, arXiv 2606.20785): 9B model 66.2 with zoom, 58.0 without; 27B 66.8 / 58.6 (summary). **Zoom-then-click adds about 8 points**, which is why Anthropic ships a `zoom` action.
- [S] ScreenSpot-v2 (ordinary UIs) is saturated at about 95% for all current models.
- [NV] ScreenSpot-Pro for frontier general models: one preprint cites 93.2% for "GPT-6 Astra"; I could not confirm it. The official leaderboard (https://gui-agent.github.io/grounding-leaderboard/, last updated 10 Nov 2026) did not render.

[I] Reading: on ordinary app UIs grounding is solved (~95%). On dense professional UIs even the best open models miss one target in four without zoom or multi-view tricks. A missed click in a voice-driven flow is expensive, so any pixel fallback should zoom before clicking small targets and verify after.

---

## 6. Latency and cost per step

All measured on benchmarks, not on a user's Mac.

**cua-speedrun** (Carnegie Mellon, arXiv 2609.40284, 30 Sep 2026) — screenshot-plus-input agents, 50-task OSWorld subset [F unless marked]:

| Model and effort | Score | Time per task | Cost per task |
|---|---|---|---|
| GPT-6 Astra, low | 90.8% (summary) | 89.5 s (summary) | $0.53 (summary) |
| GPT-6 Astra, xhigh, batched actions | 91.6% | 126.8 s | $0.71 (summary) |
| GPT-6 Astra, xhigh, one action per screenshot | 91.6% | 182.7 s | — |
| Claude Opus 5, low | 87.6% (summary) | 85.9 s (summary) | — |
| Gemini 3.8 Flash, low | 91.6% (summary) | 127 s (summary) | $0.11 (summary) |
| GPT-5.6 Luna, low | 61.8% (summary) | — | $0.011 (summary) |

- **Batching actions cut task time by 31% with no loss of score** (182.7 s → 126.8 s; 16.5 model turns → 7.1).
- Derived [I]: about 15 s per model turn for Astra-low (89.5 s / 5.86 turns); 11–18 s per turn at xhigh.
- Low reasoning effort was as accurate as the highest on these short tasks and ~30% faster.
- Environment I/O (screenshot and input round-trip) was 2–3 s per action in standard harnesses, and 28 ms with an optimised one — but faster I/O did *not* make tasks faster, because the model then asked for explicit waits. Model time dominates.
- Human reference on original OSWorld: 72.36% success in 111.9 s per task. The best agents now match human *speed* on short tasks.
- Long tasks: OSWorld 2.0 took 13–20 minutes and $2.90–$7.40 per task.

**Hybrid Computer Use** [V]: about 12 s per step (derived from 296 s / 24.9 steps) with GPT-5.4 at xhigh effort; project page quotes about 7 s per model turn and 2.4k tokens per 1080p screenshot. Released version: $0.40 per OSWorld-1 task against $0.98 for the tree-plus-screenshot baseline (summary).

**Other data points**

- [V] Holo4-27B (open weights): OSWorld 85.2% at $0.08 per task; OSWorld 2.0 61.7% at $1.22 per task (https://huggingface.co/Hcompany/Holo4-27B).
- [V] Fara-7B: about 16 steps per web task against about 41 for UI-TARS-1.5-7B.
- [V] Google, Oct 2025: about 225 s per Online-Mind2Web task as the lowest-latency result at that time.
- [S] Browser agents: 3–8 s per step quoted in blogs; unvalidated.

**Rough per-step arithmetic for a Claude loop** [I], from Anthropic's published formula and prices: one 1280×800 screenshot ≈ 1,334 tokens ≈ $0.003 on Sonnet 5.5 or $0.005 on Opus 5.5 when first sent. Each later turn re-reads the growing history, so a 30-step task without caching re-bills early screenshots many times; with caching (reads at 0.05×) the history is nearly free. A compact text snapshot of 500–1,500 tokens costs the same order as a screenshot but returns exact refs and text. The dominant cost is turns and reasoning tokens, not image size.

**What this means for voice** [I]: a spoken command that needs five model turns takes about a minute. The levers, in order of effect: fewer turns (batching, programmatic shortcuts, direct app APIs), lower reasoning effort for routine steps, compact observations, then faster I/O.

---

## 7. Benchmarks

### 7.1 What each measures

| Benchmark | Scope | Notes |
|---|---|---|
| OSWorld (2024) / OSWorld-Verified (28 Jul 2025) | 369 Ubuntu desktop tasks, ~30 tool calls each | Human 72.36% [F]. Verified entries are run by the maintainers. Near saturation. |
| OSWorld 2.0 (26 Jun 2026) | 108 long-horizon tasks, ~318 tool calls, median human time ~1.6 h | Binary completion at 500 steps plus a partial score [F]. The discriminating benchmark now. |
| WebArena | 812 web tasks on self-hosted sites | Human 78.2% [V, OpenAI's 2025 citation]. |
| WebVoyager | 643 live-web tasks | Saturated and sensitive to task drift and judge choice [S]. |
| Online-Mind2Web | 300 live-web tasks | Human-judged and auto-judged scores differ by up to 13 points [S]. |
| ScreenSpot-v2 / ScreenSpot-Pro | Single-step grounding | Section 5. |
| MacAgentBench, macOSWorld | macOS tasks | Few public results. [NV] |

### 7.2 Results

**OSWorld-Verified** (Steel aggregator, updated 11 Oct 2026, mostly self-reported; https://leaderboard.steel.dev/leaderboards/osworld/) [S][V]:

| Entry | Score | Date |
|---|---|---|
| Qwen3.8-Max (Alibaba) | 86.1% | Aug 2026 |
| Claude Fable 5 / Mythos 5 | 85.0% | Jun 2026 |
| Qwen3.8-27B (open weights; from its model card, not the Steel list) | 84.3% | Aug 2026 |
| Claude Opus 4.8 | 83.4% | May 2026 |
| Claude Sonnet 5 | 81.2% | Jun 2026 |
| GPT-5.4 | 75.0% | Mar 2026 |
| Human baseline | 72.4% | — |
| Claude Opus 4.5 | 66.3% | Nov 2025 |
| OpenAI CUA (Operator) | 38.1% | Jan 2025 |
| Claude 3.5 Sonnet computer use | 22.0% | Oct 2024 |

A second secondary source (https://presenc.ai/research/osworld-computer-use-leaderboard-2026) reports the maintainer-run board topped by "Intelligence-Indeed Agent" at 90.19% (Jul 2026) with Claude Fable 5 at 85.96% as the best plain model. The official board (http://osworld-v1.xlang.ai/) did not render for me. [NV]

**OSWorld 2.0** (Steel, updated 30 Sep 2026; https://leaderboard.steel.dev/leaderboards/osworld-2/) [S][V] — rows are not strictly comparable (different task-set versions and harnesses):

| Entry | Partial | Binary |
|---|---|---|
| Claude Fable 5.1 (modified tasks, self-reported) | 77.9% | 41.7% [S] |
| Simular Sai | 73.0% | 28.3% |
| GPT-6 Astra (offline subset) | 72.6% | — |
| Hybrid Computer Use + Claude Opus 5 | 72.1% | 35.2% |
| Claude Opus 5 (independent Snorkel run) | 68.3% | 31.4% |
| Muse Spark 1.3 (Meta) | 66.9% | 32.0% |
| Claude Opus 4.8 (benchmark authors, Jun 2026) | 54.8% | 20.6% |

**Web** [S][V]:

- Online-Mind2Web (Steel, Oct 2026): Browser Use Cloud 97.0% (self-judged); GPT-5.4 native computer use 93.0%; UI-TARS-2 88.2%; ChatGPT Atlas agent mode 71.0%; Gemini 2.5 Computer Use 69.0% human-judged / 57.3% auto-judged; OpenAI Operator 61.3% (Apr 2025).
- WebVoyager (Steel, Nov 2026): top entries 97–99%; Browser Use 89.1% (Dec 2024); Operator 87.0%.
- WebArena (Steel home page): top entries 71–74%. Qwen3.8-27B self-reports 64.8% on "WebArena-Verified" under an OSWorld scaffold.

### 7.3 Why not to over-trust them

- [F] "How Benchmarks Mis-Score Computer-Use Agents" (arXiv 2607.28367, 30 Jul 2026): of 150 FAIL-scored trajectories, 15.3% were wrongly failed (10.7% evaluator errors, 4.7% broken tasks); 17.5% on OSWorld. False passes were not measured.
- [F] The same audit's breakdown of *genuine* failures is the most useful single finding for design (section 8).
- [F] cua-speedrun found harness bugs silently changing results: reversed scroll direction for one model, dropped modifier keys, 11 of 94 input cases mistyped by the standard input path.
- [F] Top scores often rely on best-of-N rollouts (Agent S3) or modified task sets (Claude Fable 5.1 on OSWorld 2.0), which a live assistant cannot use: it gets one attempt on the user's real machine.
- [I] All desktop leaderboards are Linux. macOS-specific evidence is thin.

---

## 8. Known failure modes

Distribution of 122 genuine failures in the audit above [F]:

| Cause | Share |
|---|---|
| Verification / feedback: acted, did not notice it had no effect, or stopped early | 39.3% (no-effect actions alone 29.5%) |
| Planning: misread the task, loops, invented a feature | 35.2% |
| Execution / grounding: wrong target, bad tool arguments, lost state | 13.9% |
| Other / ambiguous | 11.5% |

**Grounding is no longer the main failure; not checking the result is.** The rest, grouped:

1. **Acting without verifying.** The model clicks, assumes success and moves on. Mitigation: return a fresh observation or a diff after every action (Lazify already does this) and state explicitly when nothing changed.
2. **Premature "done" and weak self-checks.** OSWorld 2.0's failure cases include accepting a file because it exists without checking its contents [F].
3. **Loops and drift on long tasks.** Binary completion on hour-long tasks is about one in three at best.
4. **Coordinate errors** on dense, small or high-DPI targets; scrolling, drag, sliders, data grids, date pickers and canvas controls are consistently weak [F, ComponentBench; Anthropic docs].
5. **Timing.** Acting before the UI settles, or missing changes between screenshots; standard harnesses saw a screenshot arrive 5.8 s after a save dialog [F].
6. **Text entry.** Synthetic typing drops or alters characters (accents, `<`/`>`, Caps Lock) [F]; focus can move mid-typing. Setting a field's value through accessibility avoids this.
7. **Accessibility gaps.** Canvas and custom-drawn apps, games, remote desktops, some Electron apps, virtualised lists [F, HCU and small macOS servers]. Rate unknown. [NV]
8. **Stale references.** Refs are valid only for one snapshot; HCU re-resolves each ref against the live element and checks window layout before input [V].
9. **Prompt injection.** Text on screen or in labels can redirect the agent. All three vendors treat it as unsolved: Anthropic calls its scanning "still early"; Google makes detection opt-in; Microsoft's failure-mode taxonomy v2.0 (Apr 2026) adds computer-use-specific attack surfaces. [S] One report cites 84% attack success against agentic systems.
10. **Irreversible actions and over-reach.** An action in one approved app can spill into another (a link opening in the browser) [F, Anthropic].
11. **Over-refusal in small models.** Fara-7B scored 0% on a form-filling split because it refused nearly every form [V].
12. **Real users find more failures than benchmarks.** Computer Agent Arena (ICLR 2026) reports agents that do well on scripted benchmarks underperform on real user tasks; a study with blind screen-reader users found agents completing 53–68% of required steps before failing (arXiv 2612.07780). [F, as reported in search extracts; papers not read in full]

---

## 9. Which models are best now (December 2026)

Hosted [V][S]:

| Need | Best current options | Basis |
|---|---|---|
| Highest reliability on long desktop tasks | Claude Fable 5.x / Opus 5.5; GPT-6 Astra family | OSWorld 2.0 leaders; HCU's best binary score used Claude Opus 5 |
| Speed and cost on short tasks | Gemini 3.8 Flash; GPT-6.x at low effort; Claude Sonnet 5.5 | cua-speedrun: ~91% at $0.11 per task for Gemini 3.8 Flash at low effort |
| Semantic (tree) channel use | GPT-5.4/6 family chose AX for 80% of requests | HCU channel analysis |
| Pixel precision | Claude family (chose GUI for 94% of requests and still led binary completion) | HCU |
| Cheap routine steps | Haiku 5.5, GPT-5.6 Luna | Luna-low scored 61.8% on OSWorld subset at $0.011 per task — too weak alone, plausible as an executor under a stronger planner [I] |

[I] The gap between the top vendors on short tasks is within benchmark noise. Choice should follow what Lazify's lead already runs (Claude and Codex accounts) rather than leaderboard order. The interface (hybrid, compact, batched) moved scores more than the model did in HCU's tests: +3 to +13 points and half the cost.

---

## 10. Local and offline options

| Model | Size / licence | Self-reported results | Hardware (indicative) |
|---|---|---|---|
| **Qwen3.8-27B** (Alibaba, Aug 2026) | 27B dense, Apache-2.0 | OSWorld-Verified 84.3, AndroidWorld 81.9, WebArena-Verified 64.8 [V] | No official guidance on the card. ~17 GB at 4-bit; "Mac Studio with 64 GB" [S]. Realistically a 32 GB Mac at minimum, 64 GB to leave room for screenshots and long context [I]. |
| **Holo4-27B** (H Company, Sep 2026) | 27B, built on Qwen3.8-27B, **CC BY-NC 4.0 (non-commercial)** | OSWorld 85.2% at $0.08/task; OSWorld 2.0 61.7% [V] | As above. Licence rules it out for a shipped product. |
| **Holo4-35B-A3B** | 35B with 3B active, Apache-2.0 | OSWorld 2.0 30.9% [V] | GGUF and FP8 variants published. |
| **Fara1.5** (Microsoft, mid-2026) | 4B / 9B / 27B, MIT | 9B: WebVoyager 86.6, Online-Mind2Web 63.4, ScreenSpot-Pro 66.2 with zoom (summary) [V] | "practical to deploy on modest hardware"; no figures. Browser-trained. |
| **Fara-7B** (Nov 2025) | 7B, MIT | WebVoyager 73.5, Online-Mind2Web 34.1 [V]; 62% WebVoyager human-verified by Browserbase | Quantised build for Copilot+ PCs (NPU). |
| **UI-TARS-1.5-7B** | 7B, Apache-2.0 | OSWorld 27.5, ScreenSpot-Pro 49.6 [V] | ~5.5 GB at 4-bit MLX on a 32 GB Mac [S]. Superseded; desktop app archived. |
| **Mano-CUA-4B** (Mininglamp) | 4B, MLX 8-bit | 56% on the vendor's own 100-task Mac suite [V, vendor blog] | 4.3 GB peak; ~80 tokens/s on an M5 Pro [V]. |
| **Step-GUI, MAI-UI, GUI-Owl, VISTA** (4–8B grounding models) | open research models | ScreenSpot-Pro 60–72 [S] | Fit 16 GB at 4-bit [I]. Grounding only, or weak planners. |
| **OmniParser v2** | detector + captioner | ScreenSpot-Pro 39.5 [V] | ~0.6 s per frame on an A100; slower on a laptop. |

Observations:

- [I] The first credible local *end-to-end* option is the 27B class, and only on 32–64 GB Apple Silicon. On a 16 GB machine the realistic local role is a 4–9B *grounding or executor* model under a hosted planner, or nothing.
- [NV] No source gave seconds per step for a 27B vision model on a Mac. At typical local decode speeds and with a screenshot to encode each turn, expect local steps to be slower than the 7–15 s hosted turns, not faster. This needs a measurement before any commitment.
- [I] A semantic-first design lowers the bar for local models: a compact text snapshot with refs needs no vision at all, so a text-only local model can drive it. HCU's largest gain (+12.9 points) went to its weakest model.
- [F] Chain already has on-device OCR (`desktop.vision.recognizeText`, returning lines with boxes) and a user-downloaded model-pack mechanism (`desktop.models`, data-only ONNX packs). OCR with boxes can supply exact text and click targets for the pixel fallback without a vision model. Chain's model packs today feed bundled speech, TTS and embedding engines; running a multi-gigabyte vision-language model would be a new engine request. [I]
- [F] All benchmark numbers in this section are self-reported by the model's vendor.

---

## 11. What suits a voice-driven assistant that already has a ref-based app snapshot

### 11.1 What Lazify has today

From `docs/features/assistant-app-control.md` and `src/features/agents/lib/app-control/` [F]:

- `app_snapshot`: text snapshot of the current screen from the accessibility tree (roles, names, states), each control with a short ref valid for that snapshot. Hidden, inert and behind-modal elements are omitted.
- `app_click`, `app_type`, `app_select`, `app_scroll`, `app_wait`, `app_navigate`: act by ref, dispatched on the element itself. The real pointer is never moved; a visual agent cursor shows intent.
- Every action returns a fresh snapshot; a stale ref returns `stale_ref`.
- `app_screenshot`: a masked re-render of the window for layout and visual state, on request.
- Approval by control risk; refusal to type into password-like fields; redaction of secret-shaped text; Escape or any real input interrupts.
- Exposed as MCP tools to a lead (a Claude or Codex session).

### 11.2 How that compares with the state of the art

| Practice the field converged on | Lazify in-app today |
|---|---|
| Compact tree with short refs (Playwright MCP, HCU) | Yes |
| Fresh observation after each action | Yes |
| Stale-ref detection | Yes |
| Screenshot on request, not every step (HCU) | Yes |
| Acting without the user's pointer (Claude and ChatGPT background mode, Cua, Peekaboo) | Yes, in-app |
| Per-target approval and risk tiers (Claude desktop) | Yes, per control |
| Observation *diffs* instead of full snapshots | No |
| Several actions per call with in-call waits (HCU: up to 64; vendors batch) | No |
| Zoom on a region | Partly (`region` + `scale`) |
| Programmatic channel preferred over UI | Partly (swarm tools exist beside `app_*`) |

[I] Lazify's in-app control is already an instance of the approach that current evidence favours. Full computer control is the same contract with a different backend, plus a pixel fallback.

### 11.3 Recommended approach

**Hybrid, semantic-first, with the existing ref contract as the single interface.**

1. **One snapshot-and-ref contract, several backends.** Lazify's DOM (today), other apps through the OS accessibility tree (macOS `AXUIElement`), web pages through a browser's own tree. The lead sees the same shape — app, window, compact tree, refs — whatever is underneath.
2. **A channel ladder, cheapest and most reliable first:** a direct tool or app API (swarm tools, connectors, scripting) → the semantic tree → pixels with zoom. This is the order Anthropic's desktop product and HCU both use.
3. **Pixels as a fallback, window-scoped.** When a window's tree is empty or lacks the target, capture that window only, and use the lead model's own vision to produce coordinates; add on-device OCR boxes as cheap, exact click targets for text. Zoom before clicking small targets; verify after.
4. **Act semantically where possible.** Press, set-value and menu actions through accessibility rather than synthetic keystrokes: no pointer movement, no dropped characters, works in the background.
5. **Design for the latency that exists.** Batch actions in one call; return diffs; keep snapshots compact; run routine steps at low reasoning effort; let the voice layer acknowledge immediately and narrate ("Opening Mail… found the draft… sending needs your OK"). Keep "stop" and takeover outside the model, as the in-app design already proposes.
6. **Make verification structural.** The most common failure is not noticing that nothing happened. Every action result should say what changed, and say plainly when nothing did.
7. **Keep the model general and hosted by default.** Use whatever the lead runs (Claude or Codex/GPT). Because Claude models gravitate to pixels, tool descriptions and the brief must state the ladder. Treat a local model as a later, optional mode for machines with 32 GB or more.
8. **Carry over and widen the safety model:** per-app approval with tiers (view / click / full), default-blocked categories, redaction before anything leaves the machine, confirmation before send/delete/pay/submit, and treat all on-screen and in-tree text as untrusted data.

### 11.4 Why not the alternatives

- **Screenshot-only loop (vendor computer-use tool as the whole design).** Simplest to wire and works on any app, but it discards what Lazify already has, costs more per task (the one matched comparison found, on OSWorld 2.0 with Claude Opus 5, is $28.43 for the screenshot loop against $22.67 for hybrid, with a lower score), is slower, needs the screen-recording permission for everything, sends full screen images off the machine at every step, and is the weakest at exactly the things a voice user asks for (exact text, forms, lists).
- **Accessibility-only.** Fast and private, but fails outright on canvas, games, remote desktops and poorly labelled apps; it needs a fallback to be "any app".
- **Specialised local GUI model (UI-TARS-style) as the brain.** The flagship open project was archived in Nov 2026, general models overtook specialised ones during 2026, and hardware needs exclude most laptops.
- **Parser-first (OmniParser) to fake a tree from pixels.** Adds latency and a weaker detector in front of a model that now grounds better by itself; OCR boxes cover the cheap part.

---

## 12. Open questions this research could not close

1. Accessibility-tree coverage across the macOS apps Lazify users actually use (Electron apps, browsers, Office, Figma, Xcode, Finder, System Settings). No published rate exists.
2. How background input behaves per app on current macOS; vendor docs promise it only "when the app and platform support it".
3. Real seconds per step on a user's Mac with the lead models Lazify uses, for tree-only and pixel steps.
4. Seconds per step and memory for a 27B vision model on 32 GB and 64 GB Apple Silicon.
5. What OpenAI's "Skydive" voice-controlled Mac feature (14 Dec 2026) does and how it is permissioned — the nearest competing product.
6. Official leaderboard values for OSWorld-Verified, OSWorld 2.0 and ScreenSpot-Pro (pages did not render; numbers here are from aggregators).
7. Prompt-injection resistance of tree-based versus screenshot-based observation. No comparative study found.

---

## Recommendations

**Decision: build full computer control as a hybrid, semantic-first system that extends Lazify's existing ref-based snapshot to the whole OS, with pixels as a fallback. Do not build a screenshot-only agent.**

| # | Recommendation | Why (evidence) |
|---|---|---|
| 1 | Keep the snapshot-and-ref contract as the one interface; add an OS accessibility backend behind it. | Same pattern as Playwright MCP and Microsoft HCU. HCU: removing the tree costs ~2.8 points and 14% more time; hybrid halves cost per task (−46% to −59%). |
| 2 | Order the channels: direct tool/API → semantic tree → pixels. Write that order into tool descriptions and the lead's brief. | Anthropic's desktop product and HCU both do this. Claude models otherwise send ~94% of requests to pixels. |
| 3 | Add a window-scoped pixel fallback with zoom, using the lead model's own vision plus on-device OCR boxes. No separate grounding model at first. | General models now out-ground specialised ones on ordinary UIs (~95%); zoom adds ~8 points on dense UIs; Chain already has OCR. |
| 4 | Act through accessibility actions and set-value, not synthetic pointer and keys, wherever the app allows. | Background operation without taking the pointer (now standard in Claude and ChatGPT on macOS); avoids documented typing errors. |
| 5 | Cut model turns before anything else: batched actions, diffs instead of full snapshots, low reasoning effort for routine steps. | Batching: −31% task time at equal score. Low effort matched high on short tasks. Model time, not I/O, dominates (7–18 s per turn). |
| 6 | Make every action report what changed, and say so when nothing did. | 39% of genuine failures are unverified or no-effect actions; grounding is only 14%. |
| 7 | Scope the first release to short, supervised tasks (seconds to a few minutes) with narration and instant stop. Do not promise long unattended work. | Short tasks: 83–91%, at human speed. Hour-long tasks: about one in three completed, $3–$28 each. |
| 8 | Adopt per-app approval with tiers (view / click / full), default-blocked categories, confirmation before send, delete, pay or submit, and redaction before upload. Treat screen and tree text as untrusted. | Shipping vendor model (Claude desktop); every vendor calls prompt injection unsolved. |
| 9 | Stay with hosted general models through the existing lead (Claude or Codex). Revisit local in a later phase as an opt-in for 32 GB+ Macs. | Best local option (Qwen3.8-27B, Apache-2.0) is self-reported only and needs 32–64 GB; local step time is unmeasured. Avoid Holo4-27B (non-commercial licence) and UI-TARS-desktop (archived). |
| 10 | Before committing a design, run two small measurements: an accessibility-coverage survey of ~20 common macOS apps, and step-time on a real Mac for tree and pixel steps. Then keep a private 30–50 task suite as the regression test. | Neither figure exists publicly; 15% of benchmark FAIL verdicts are wrong and all desktop leaderboards are Linux. |

**What this requires from others (out of this document's scope):** the OS-side capabilities — reading another app's accessibility tree, performing accessibility actions, capturing a window, and posting input — do not exist in the Chain SDK today (its capability list has `vision` OCR, `window`, `browser`, `browser-view`, `shortcuts`, but nothing for other apps). They must be requested through `docs/chain-sdk-requests/`, described as needs, and never bypassed with native code in the app.

**Risks to watch:** accessibility coverage may be worse than hoped (raises reliance on pixels and cost); macOS permission prompts for Accessibility and Screen Recording are a user-trust hurdle; OpenAI shipped a voice-controlled Mac feature on 14 Dec 2026, so the standalone product will have a direct competitor from the start.

---

## Sources

Primary (vendor docs, papers, repositories), read 18 Dec 2026:

- Anthropic computer use tool: https://platform.claude.com/docs/en/agents-and-tools/tool-use/computer-use-tool
- Anthropic pricing: https://platform.claude.com/docs/en/about-claude/pricing
- Anthropic vision (image tokens): https://platform.claude.com/docs/en/build-with-claude/vision
- Claude desktop computer use: https://support.claude.com/en/articles/14128542-let-claude-use-your-computer-in-cowork
- Claude Code computer use: https://code.claude.com/docs/en/computer-use
- OpenAI CUA (23 Jan 2025): https://openai.com/index/computer-using-agent/
- OpenAI ChatGPT agent (17 Jul 2025): https://openai.com/index/introducing-chatgpt-agent/
- OpenAI computer tool guide: https://developers.openai.com/api/docs/guides/tools-computer-use
- OpenAI pricing: https://developers.openai.com/api/docs/pricing
- ChatGPT desktop computer use: https://learn.chatgpt.com/docs/computer-use
- Google Gemini 2.5 Computer Use (7 Oct 2025): https://blog.google/technology/google-deepmind/gemini-computer-use-model/
- Gemini computer use docs: https://aistudio.google.com/docs/computer-use
- Gemini pricing: https://aistudio.google.com/docs/pricing
- OSWorld / OSWorld-Verified: http://osworld-v1.xlang.ai/ (from https://os-world.github.io/)
- OSWorld 2.0: https://osworld-v2.xlang.ai/ (arXiv 2606.29537)
- Hybrid Computer Use: https://arxiv.org/abs/2610.41432 and https://microsoft.github.io/Hybrid-Computer-Use/
- cua-speedrun: https://arxiv.org/abs/2609.40284
- How Benchmarks Mis-Score Computer-Use Agents: https://arxiv.org/abs/2607.28367
- Agent-Computer Observation Interfaces: https://arxiv.org/abs/2606.29472 (abstract only)
- ComponentBench: https://arxiv.org/abs/2608.18307 (search extract only)
- Computer-use agents and nonvisual interaction: https://arxiv.org/abs/2612.07780 (search extract only)
- Fara-7B: https://www.microsoft.com/en-us/research/blog/fara-7b-an-efficient-agentic-model-for-computer-use/
- Fara-1.5: https://arxiv.org/abs/2606.20785
- UI-TARS-2 report: https://arxiv.org/abs/2509.02544 (search extract only)
- ScreenSpot-Pro: https://github.com/likaixin2000/ScreenSpot-Pro-GUI-Grounding
- Qwen3.8-27B: https://huggingface.co/Qwen/Qwen3.8-27B
- UI-TARS-1.5-7B: https://huggingface.co/ByteDance-Seed/UI-TARS-1.5-7B
- Holo4: https://huggingface.co/Hcompany/Holo4-27B and https://huggingface.co/Hcompany/Holo4-35B-A3B
- Repositories: https://github.com/microsoft/playwright-mcp · https://github.com/browser-use/browser-use · https://github.com/trycua/cua · https://github.com/bytedance/UI-TARS-desktop · https://github.com/simular-ai/Agent-S · https://github.com/microsoft/OmniParser · https://github.com/openinterpreter/open-interpreter · https://github.com/OSU-NLP-Group/SeeAct · https://github.com/browser-use/macOS-use · https://github.com/steipete/Peekaboo · https://github.com/guillaume-gonano/mac-computer-use-mcp

Secondary (aggregators and blogs; leads only):

- Steel leaderboards: https://leaderboard.steel.dev/ (OSWorld, OSWorld 2.0, WebVoyager, Online-Mind2Web)
- Presenc OSWorld summary: https://presenc.ai/research/osworld-computer-use-leaderboard-2026
- sota2 ScreenSpot-Pro: https://www.sota2.com/research/sota/gui-grounding-on-screenspot-pro-test
- Project Mariner: https://en.wikipedia.org/wiki/Project_Mariner
- State of Browser Use, May 2026: https://michaellivs.com/blog/state-of-browser-use-2026/
- Gemini vs Claude vs OpenAI comparison: https://ecorpit.com/gemini-vs-claude-vs-openai-computer-use-browser-agent-2026/
- Claude on Mac launch: https://www.macrumors.com/2026/03/24/claude-use-mac-remotely-iphone/
- Mano-CUA on Apple Silicon (vendor blog): https://dev.to/mininglamp/deploying-a-local-gui-agent-on-apple-silicon-ooo
- Agent S3: https://www.simular.ai/articles/agent-s3
- OmniParser v2: https://labs.ai.azure.com/innovations/omniparserv2/

Pages that could not be read: the official OSWorld leaderboard tables (did not render), https://gui-agent.github.io/grounding-leaderboard/ (tables did not render), the Online-Mind2Web official leaderboard (required a token; project page 404), the WebArena leaderboard (external spreadsheet, not fetched).

Local, read-only: `docs/features/assistant-app-control.md`, `src/features/agents/lib/app-control/` (file layout), `/Users/anuboost/Work/chain-sdk/agent-docs/capabilities/` (capability list; `vision`, `models`, `browser`, `browser-view`, `shortcuts`, `window`, `speech` contracts, first sections).
