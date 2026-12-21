# 01 — OS control primitives: see, read, act

Research for a future full computer control capability. Written 2026-12-18.
macOS in depth, Windows and Linux in outline. No code was written and nothing
was installed or run on this machine; findings come from reading Chain SDK's
contracts, Lazify's app-control feature, and the web.

## How to read this document

Every claim carries one of these labels:

- **[Fetched]** read this session from the linked page (through a fetch tool,
  so wording is paraphrased unless quoted).
- **[Search]** seen only as a search-result summary this session; the page
  itself was not opened. Treat as a lead.
- **[Known]** long-standing platform behaviour stated from the author's own
  knowledge; the link is the canonical reference but was **not re-read this
  session**.
- **[Inference]** the author's reasoning, not a sourced fact.
- **[Not verified]** nobody confirmed it; needs a test on a real machine.

Nothing here was tested on hardware. Every "works" is a documentation claim.

## 1. What matters most

1. **macOS changed the rules this month.** macOS 27.3 (in beta from
   2026-11-16, reported released around 2026-12-14 to 17) splits the old
   Accessibility permission in two. Apps that control other apps and are not
   assistive technology now sit under **System & App Protection Override**,
   with per-app grants, an "Ask First" mode and a permanent on-screen indicator
   while they control another app. Request prompts behave differently and
   developers report bugs. Any design made from pre-27.3 documentation is out
   of date. See section 5.2.
2. **Three permissions are unavoidable on macOS**: Screen Recording (pixels),
   Accessibility or its 27.3 successor (UI tree, UI actions, synthetic input),
   and Automation (Apple Events, per target app). Input Monitoring is a fourth,
   needed only to *watch* the user's real input.
3. **The Mac App Store is closed to this product.** A sandboxed app cannot use
   the Accessibility APIs. The standalone app must ship outside the store,
   signed with a Developer ID and notarized.
4. **A stable signing identity is a hard requirement, not polish.** macOS ties
   grants to the code signature. An ad-hoc signed build loses Screen Recording
   and Accessibility on every rebuild or update.
5. **Chain SDK has none of the three primitives today.** It can OCR an image it
   is given, read the clipboard, run a process and manage its own windows. It
   cannot capture the screen, read another app's UI, or send input. Section 8
   lists 18 precise needs.
6. **No single technique covers every app.** The accessibility tree is exact
   and cheap where it exists, and missing or empty in some apps. Pixels always
   exist and need a vision model. The capability must offer both.

## 2. macOS: seeing the screen

### 2.1 ScreenCaptureKit (the current API)

| Fact | Label | Source |
|---|---|---|
| ScreenCaptureKit captures displays, windows and apps; available from macOS 12.3 | [Known] | https://developer.apple.com/documentation/screencapturekit |
| `SCShareableContent` lists displays, windows (with owning app, title, frame, on-screen flag) and running apps | [Known] | https://developer.apple.com/documentation/screencapturekit/scshareablecontent |
| `SCContentFilter` selects one window independent of the desktop, or a display minus chosen windows or apps (used to keep the agent's own window out of the image) | [Known] | https://developer.apple.com/documentation/screencapturekit/sccontentfilter |
| `SCScreenshotManager` returns a single still image; macOS 14.0 and later | [Search] | https://developer.apple.com/documentation/screencapturekit/scscreenshotmanager |
| `SCStream` delivers continuous frames; the app sets output size, frame interval and whether the pointer is drawn | [Known] | https://developer.apple.com/documentation/screencapturekit/scstream |
| `SCContentSharingPicker` (macOS 14) is the system's own picker; content the user picks there needs no separate privacy alert | [Search] | https://nonstrict.eu/blog/2023/a-look-at-screencapturekit-on-macos-sonoma/ |
| From macOS 15, an app that captures without the system picker gets an alert saying it is asking to bypass the private window picker | [Search] | https://developer.apple.com/forums/thread/765103 |
| A single-window stream pauses while the window is minimised and resumes when restored; the same applies when it is fully off-screen | [Search] | https://developer.apple.com/videos/play/wwdc2022/10155 |
| Off-screen windows may deliver frames only when the pointer moves on that display | [Search], one forum report | https://developer.apple.com/forums/thread/720228 |
| A window on another Space can lose content the owning app stops drawing when occluded (WebKit video, reported 2026-11) | [Search] | https://bugs.webkit.org/show_bug.cgi?id=331092 |

Consequences **[Inference]**:

- Per-window capture of a window the user is not looking at (covered, on
  another Space) is possible in principle and is the basis for working in the
  background. It is not dependable for every app, because apps stop drawing
  when hidden. Minimised windows cannot be captured at all.
- An agent has no picker step, so it will always take the "bypass the picker"
  path and trigger whatever alert the OS shows for it.
- DRM video and windows whose owner opted out of sharing come back black or
  missing. **[Not verified]** whether opt-out still hides a window from
  ScreenCaptureKit on macOS 15 and later; one 2026 forum thread suggests such
  apps are at least initially omitted
  (https://developer.apple.com/forums/thread/808016, [Search]).

### 2.2 CGWindowList and the older calls

| Fact | Label | Source |
|---|---|---|
| `CGWindowListCreateImage` was deprecated in macOS 14.0 in favour of ScreenCaptureKit and is reported "obsoleted in macOS 15.0" in build errors | [Search] | https://developer.apple.com/forums/thread/740493 , https://github.com/getsentry/sentry-unreal/issues/1126 |
| `CGDisplayCreateImage` is deprecated the same way | [Search] | https://developer.apple.com/forums/thread/748798 |
| Developers report ScreenCaptureKit is not a full replacement (asynchronous per frame, extra consent prompts) | [Search] | https://developer.apple.com/forums/thread/849969 |
| `CGWindowListCopyWindowInfo` (window list with owner pid, bounds, layer, on-screen flag) is still the cheap way to list windows; window *titles* are returned only with Screen Recording permission, since macOS 10.15 | [Known] | https://developer.apple.com/documentation/coregraphics/1455137-cgwindowlistcopywindowinfo |
| `/usr/sbin/screencapture` is the system's command-line tool; it is subject to the same Screen Recording permission, charged to the responsible app | [Known] for the tool, [Inference] for attribution | `man screencapture` |

No Apple page was found this session that states the exact release in which
`CGWindowListCreateImage` stops working at run time. **[Not verified]**

### 2.3 Displays, scale and Spaces

- Screen coordinates used by input and accessibility are in **points**, with
  the origin at the top-left of the main display; displays to the left or above
  have negative coordinates. Captured images are in **pixels** (2x on Retina),
  and are usually downscaled again before going to a model. Every click
  computed from an image must be mapped back through both factors and the
  display's offset. **[Known]**
  https://developer.apple.com/documentation/coregraphics/quartz_display_services
- Each display is captured separately. A model given one stitched image of
  several displays has to be told the layout. **[Inference]**
- **Spaces have no public API.** An app cannot list Spaces, ask which Space a
  window is on, or move a window between them through supported calls.
  **[Known]**; tools that do this (yabai) rely on private interfaces and, for
  some features, on disabling System Integrity Protection:
  https://github.com/koekeishiya/yabai/wiki/Disabling-System-Integrity-Protection
- Activating an app whose window is on another Space switches the user's
  Space, by default. The lock screen and login window are outside the user
  session: no capture and no input from an ordinary app. **[Known]**; pre-login
  capture is discussed at https://developer.apple.com/forums/thread/768146
  ([Search]).

### 2.4 The Screen Recording permission

- `CGPreflightScreenCaptureAccess()` reports the grant without prompting;
  `CGRequestScreenCaptureAccess()` prompts once. macOS 10.15 and later.
  **[Known]**
  https://developer.apple.com/documentation/coregraphics/3656523-cgpreflightscreencaptureaccess
- A grant made while the app runs often applies only after the app is quit and
  reopened. **[Known]**, widely reported.
- **Recurring prompt.** macOS 15 Sequoia re-asks for Screen Recording about
  once a month ("Allow For One Month"), reduced from weekly during the beta,
  and it applies to apps using ScreenCaptureKit too. **[Search]**
  https://9to5mac.com/2024/08/14/macos-sequoia-screen-recording-prompt-monthly/ ,
  https://tidbits.com/2024/08/19/apple-reduces-excessive-sequoia-permission-requests-shifts-to-monthly
  Whether macOS 26 and 27 still do this, and at what interval:
  **[Not verified]**.
- **The exemption is not available to us.** The entitlement
  `com.apple.developer.persistent-content-capture` (macOS 14.4+) is described
  by Apple as for VNC apps and needs an approved request form; an Apple support
  engineer describes it as offered to developers who commit to using it only
  for headless VNC deployments. **[Search]**
  https://developer.apple.com/forums/thread/761641 ,
  https://developer.apple.com/forums/thread/831795
- A request made from a plain child process may never reach the permission
  system; it has to come from the app instance the system launched.
  **[Search]**, one project's report:
  https://github.com/water-rs/waterkit/issues/384
- Device management can deny Screen Recording but not grant it. **[Search]**,
  same source family; **[Not verified]** against Apple's schema.

## 3. macOS: reading UI structure

### 3.1 The Accessibility (AX) API

The same interface VoiceOver uses. **[Known]** throughout; reference:
https://developer.apple.com/documentation/applicationservices/axuielement_h

- An app is addressed by process id. From it: windows, then a tree of elements,
  each with a role (`AXButton`, `AXTextField`…), title, value, description,
  frame in screen points, enabled and focused state, and a list of actions.
- Lookups the agent needs: the focused app and focused element, the element at
  a screen point, the menu bar and menus of any app (including items not on
  screen).
- Change notifications through `AXObserver`: focus moved, window created,
  value changed, element destroyed. This is how to wait for a UI to settle
  instead of sleeping.
- Every attribute read is a synchronous message to the target app. A hung app
  blocks the caller until a timeout (settable per element). Large trees are
  slow: a web page can have thousands of nodes. Batch reads exist.
- Reported instability: the permission reads as granted while calls return no
  data or "cannot complete", sporadically.
  **[Search]** https://developer.apple.com/forums/thread/703188 ,
  https://developer.apple.com/forums/thread/794253

### 3.2 How complete the tree is, by app type

| App type | What AX returns | Label and source |
|---|---|---|
| AppKit, SwiftUI, Catalyst | Full tree by default; quality depends on the developer for custom-drawn views | [Known] |
| Safari and any WKWebView app (**includes every Tauri/Chain app**) | Web content is exposed as an AX tree by WebKit without a switch | [Known]; exact behaviour for a third-party reader [Not verified] |
| Chrome, Edge, other Chromium browsers | Web content tree is **off until an assistive client is detected**. Setting the undocumented `AXEnhancedUserInterface` attribute on the app turns it on | [Search] https://developer.apple.com/forums/thread/659755 ; Chromium design notes https://chromium.googlesource.com/chromium/src/+/HEAD/docs/accessibility/ |
| Electron (VS Code, Slack, Discord, Notion…) | Same as Chromium, but Electron listens for its own attribute: a third party sets `AXManualAccessibility` on the app to enable the tree. The call may return an error and still take effect (fixed in a later Electron) | [Search] https://electronjs.org/docs/latest/tutorial/accessibility , https://github.com/electron/electron/pull/38102 |
| Some large apps | Microsoft Outlook and Teams are reported not to expose a tree and not to react to either attribute | [Search], one forum post https://developer.apple.com/forums/thread/756895 |
| Java Swing | Exposed through the JVM's own bridge; no install step on macOS. Accessibility at the JVM level is reported from OpenJDK 17.0.2. Open VoiceOver bugs remain (menus, checkbox state) | [Search] https://bugs.openjdk.org/browse/JDK-8166722 , https://bugs.openjdk.org/browse/JDK-8351379 |
| JavaFX | [Not verified] | |
| Qt Widgets | Bridged to the native API, with gaps reported (some widget values not exposed without patching Qt) | [Search] https://forum.qt.io/post/558704 |
| Qt Quick / QML | Only what the developer annotated with the `Accessible` attached properties; unannotated custom items are invisible | [Search] https://doc.qt.io/qt-6/qml-qtquick-accessible.html |
| Games, canvas apps, remote desktops, most custom-rendered UI (Flutter partly, Blender, Figma's canvas) | A window and little else | [Known] in general; per-app [Not verified] |

Consequences **[Inference]**:

- Turning on the tree for Chromium and Electron apps is a deliberate step the
  capability must take per app, and it costs that app memory and CPU while on.
- The tree's *presence* is not its *quality*: unlabeled buttons are common.
  The fallback order is tree → OCR of a capture (Chain's `vision` already does
  this) → a vision model on the pixels.
- Lazify's own windows and any Chain app are WKWebView, so they should be
  readable from outside without a switch. This matters for the agent operating
  Lazify the same way it operates anything else.

### 3.3 Scripting interfaces

- **AppleScript and JXA (Apple Events).** Apps that ship a scripting dictionary
  (Finder, Mail, Safari, Calendar, Notes, Music, Microsoft Office, many pro
  apps) can be queried and driven by meaning instead of by clicking: "the URL
  of the front tab", "make a new message". No window needs to be visible.
  Coverage varies from complete to none; Electron apps almost never have a
  dictionary. JXA is the JavaScript form of the same thing and has been
  unmaintained for years. **[Known]**
  https://developer.apple.com/library/archive/documentation/AppleScript/Conceptual/AppleScriptLangGuide/
- **System Events UI scripting** is the accessibility tree reached through
  AppleScript. It needs the Automation consent for System Events *and* the
  Accessibility grant. It adds nothing the AX API lacks. **[Known]**
- **Shortcuts.** `shortcuts run "<name>"` on the command line, with `-i` input
  and `-o` output and exit code 0 or 1; and the URL form
  `shortcuts://run-shortcut?name=…&input=…`. Apple recommends the command over
  the URL when input and output matter. An agent can run shortcuts the user
  already has, and through them the App Intents that apps publish; it cannot
  enumerate an app's intents directly through a public call.
  **[Search]** for the command and URL:
  https://support.apple.com/guide/shortcuts-mac/apd455c82f02/mac ,
  https://support.apple.com/guide/shortcuts-mac/apd624386f42/mac ;
  the intents limit is **[Inference]**.
- **URL schemes and "open with".** Any app can open `mailto:`, `x-apple.…`,
  `slack://`, `vscode://`, `obsidian://` and similar links, or a file with a
  chosen app. Cheap, permission-free and reliable for *starting* a task
  ("open this channel"), useless for finishing one. Each app documents its
  own. **[Known]**

## 4. macOS: acting

### 4.1 Synthetic input (CGEvent)

**[Known]** unless marked; reference:
https://developer.apple.com/documentation/coregraphics/quartz_event_services

- Mouse (move, down, up, drag, scroll) and keyboard events are created and
  posted into the system event stream. Text can be sent as Unicode strings
  instead of key codes, which avoids keyboard-layout mistakes.
- Posted at the system level, events **move the real pointer and go to the
  frontmost app**. The user and the agent share one pointer and one keyboard
  focus. This is the dependable path and the intrusive one.
- Posting needs the "post event" permission, which has always been shown to
  the user as part of Accessibility, never as its own row.
  **[Fetched]**, Apple support engineer:
  https://developer.apple.com/forums/thread/857997
- **Background input** (`CGEventPostToPid`) sends events to one process
  without activating it:
  - reported to work for keyboard events, and unreliably for mouse events;
    one tool (axcli) uses it as its default click path
    **[Search]** https://raw.githubusercontent.com/andelf/axcli/HEAD/README.md
  - a forum thread reports posts to a background app's dialog being ignored
    **[Search]** https://developer.apple.com/forums/thread/724835
  - the Cua project (2026-05) describes Chromium ignoring such clicks without
    a user-activation workaround, and says its workaround is not a general fix
    **[Search]** https://cua.ai/blog/inside-macos-window-internals
  - Vercel's agent-desktop advertises operating Mac apps without moving the
    pointer **[Search]**
    https://www.starryhope.com/mac/agent-desktop-claude-code-mac/
- Synthetic clicks cannot answer the system's own consent prompts. Apple
  blocked this after 2018 research showed prompts being dismissed by synthetic
  clicks. The agent can never grant itself a permission.
  **[Search]** https://objective-see.org/blog/blog_0x36.html ,
  https://www.jamf.com/blog/synthetic-reality/ ; current behaviour on macOS 27
  **[Not verified]**.

### 4.2 Accessibility actions

- `AXPress` on a button, `AXShowMenu`, `AXIncrement`, picking a menu item,
  setting a text field's value, setting focus, raising a window, moving and
  resizing a window. **[Known]**
- These do **not move the pointer** and often work on a window that is not
  frontmost. This is the only widely available way to act without taking over
  the user's mouse. **[Known]**; reliability per app **[Not verified]**.
- Limits: an element offers only the actions its developer exposed. Setting a
  value directly can skip the app's own typing logic (web forms that validate
  on key events may not notice). Drag and drop, hover, drawing and games have
  no AX equivalent and need synthetic input. **[Inference]** from the API's
  shape; commonly reported.

### 4.3 Apple Events as an action path

The most robust way to act where it exists: no pointer, no focus change, works
on hidden windows, returns real results and real errors. Costs: one consent
prompt per target app (section 5.3), coverage limited to scriptable apps.
**[Known]**

### 4.4 Foreground versus background, in short

| Path | Moves the real pointer | Needs the app in front | Coverage |
|---|---|---|---|
| CGEvent at system level | yes | yes | everything on screen |
| CGEvent to one process | no | no | keyboard fair, mouse unreliable, breaks on Chromium |
| AX action | no | usually no | elements that expose actions |
| Apple Event | no | no | scriptable apps only |
| URL scheme, `open`, Shortcuts | no | may activate the app | entry points only |

**[Inference]**: a product that promises "works while you keep using your Mac"
can be honest only for the bottom three rows. Full coverage needs the top row,
which means the agent and the user take turns.

### 4.5 Secure input and password fields

- A password field's value is not readable through accessibility; the field
  reports as a secure text field. **[Known]**; no page was fetched for this.
- While a password field has focus, or an app has turned on secure event input
  (terminals offer "Secure Keyboard Entry"; password managers do it), keyboard
  event taps stop receiving keystrokes system-wide. Apps sometimes leave it on
  by mistake, which blinds every listener, and the owner reported by the system
  can be the wrong app.
  **[Search]** https://openradar.appspot.com/48953777 ,
  https://developer.apple.com/forums/thread/698113 ; Apple's Technical Note
  TN2150 is the reference and was not read this session.
- Secure input is about *reading* keys. Whether synthetic keystrokes are
  delivered into a focused password field on macOS 27: **[Not verified]**;
  third-party typing tools have historically been able to.
- While secure input is on, the app holding it reportedly keeps focus and an
  app launched from it stays behind.
  **[Search]** https://developer.apple.com/forums/thread/798651
- System authentication dialogs (administrator password, Touch ID, the
  keychain prompt) and consent prompts are not operable by synthetic input
  (4.1). **[Search]** for prompts; the rest **[Known]**.
- Policy that follows **[Inference]**: the agent stops and hands over to the
  user at any secure field or system prompt. Lazify's app control already
  refuses to type into password-like fields
  (`docs/features/assistant-app-control.md`).

## 5. The macOS permission model (TCC)

TCC is the system that records which app may use which protected resource.

### 5.1 The four permissions

| Permission | Needed for | How an app asks | Info.plist / entitlement under the hardened runtime |
|---|---|---|---|
| Screen Recording ("Screen & System Audio Recording") | Capturing pixels; window titles in window lists | `CGRequestScreenCaptureAccess`, or the first capture | None found to be required **[Not verified]** |
| Accessibility; on 27.3 "System & App Protection Override" for non-assistive apps | Reading the UI tree, AX actions, posting synthetic input, active event taps | `AXIsProcessTrustedWithOptions` with the prompt option | No entitlement. `com.apple.security.accessibility` is **not a real entitlement** ([Fetched] https://developer.apple.com/forums/thread/860570) |
| Automation (Apple Events) | Sending Apple Events to another app; one consent **per target app** | First event prompts; `AEDeterminePermissionToAutomateTarget` checks ahead (macOS 10.14+) [Known] | `NSAppleEventsUsageDescription`, and `com.apple.security.automation.apple-events` unless the target is signed by the same team ([Search] https://developer.apple.com/documentation/security/hardened-runtime , https://developer.apple.com/forums/thread/750802) |
| Input Monitoring | *Listening* to the user's real keyboard and mouse (a listen-only event tap) | `CGRequestListenEventAccess` | None known |

Input Monitoring "lets you see events but not post them"; it corresponds to
the listen-only tap. **[Fetched]**, Apple support engineer,
https://developer.apple.com/forums/thread/857997

Automation does not replace Accessibility and the reverse: an app that reads
trees and also scripts Mail needs both, plus one Automation consent for every
app it scripts. **[Known]**

### 5.2 macOS 27 "Golden Gate": the Accessibility split

Timeline:

- macOS 27.0 shipped 2026-09-14 and renamed the Accessibility privacy pane to
  **Device Control and Data Access**, otherwise unchanged. **[Fetched]**
  https://community.jamf.com/tech-thoughts-180/it-s-been-90-days-since-release-a-procrastinator-s-guide-to-macos-27-changes-to-privacy-settings-on-managed-macs-59329 ,
  https://lapcatsoftware.com/articles/2026/12/2.html
- 2026-11-16, macOS 27.3 beta 2: Apple announced the split into (1) **System &
  App Protection Override** and (2) **Accessibility**. **[Fetched]**
  https://developer.apple.com/news/?id=oqng0zjk
- 27.3 was at beta 3 on 2026-12-04, with a release candidate after; Apple's
  enterprise notes listing the 27.3 changes are dated 2026-12-14, and Jamf
  wrote on 2026-12-17 that 27.3 "was just released". The exact release date
  was not found. **[Fetched]** https://support.apple.com/148830 and the two
  links above.

What Apple states **[Fetched]**:

- "Accessibility access is renamed System & App Protection Override in System
  Settings for apps that do not have an entitlement to provide assistive
  technologies." https://support.apple.com/148830
- Developers who provide assistive technologies "can request entitlements";
  known apps are not affected for now; "Additional entitlement details will be
  available soon." No entitlement name or request route is published.
  https://developer.apple.com/news/?id=oqng0zjk
- "All app permissions previously granted by users will remain in effect."
  Same page.
- The user can grant the override in full ("Bypass System Protections", with a
  password) or choose specific apps, and per app pick **Ask First** or **At Any
  Time**. https://support.apple.com/en-us/149699
- The full grant is described to the user as letting the app control the Mac,
  apps and settings and "Monitor Everything You Do", see every window
  including background ones, and capture every keystroke. Same page.
- "A persistent Live Activity indicator is displayed for apps that are actively
  using System & App Protection Override access", including apps granted by
  device management; reported as impossible to hide.
  https://support.apple.com/148830 , Jamf link above.
- In macOS 27, apps can no longer read the permission database directly, and a
  `tccutil list` command reports current grants. https://support.apple.com/148830
- An Apple engineer: on 27.3 "Accessibility is reserved for assistive
  technology products", and others using these facilities appear under the
  override. https://developer.apple.com/forums/thread/857997

What developers report on the betas and release candidate **[Fetched]**,
community posts, not Apple statements:

- `AXIsProcessTrustedWithOptions` with the prompt option shows no alert and
  does not add the app to the list; `CGRequestPostEventAccess` and
  `CGRequestListenEventAccess` also show nothing. From beta 3 the app appears
  under "Recently requested" after the user clicks +.
  https://developer.apple.com/forums/thread/860570 ,
  https://developer.apple.com/forums/thread/860768
- A new option names a target app
  (`kAXTrustedCheckOptionTargetBundleIdentifier`); with a per-app "Ask First"
  grant, the first use shows "Allow … to temporarily control …?".
  https://developer.apple.com/forums/thread/860570 ,
  https://developer.apple.com/forums/thread/863041
- A per-app ("Choose Apps") grant did not allow an event tap that consumes
  events; only the full bypass did.
  https://developer.apple.com/forums/thread/860768
- Apple engineers say beta 3 changed "a number of things in this space" and
  acknowledge a bug affecting event posting.
  https://developer.apple.com/forums/thread/857997

**Not published anywhere found**: which individual calls (reading an
attribute, performing an action, posting an event, posting to one process)
need the override, and whether a per-app grant is enough for each.
**[Not verified]**, and the single most important thing to test.

What it means for this project **[Inference]**:

- A general computer-control agent is exactly the kind of app the override was
  made for. It will not qualify as assistive technology.
- Users will see the strongest warning the OS has, and a permanent indicator
  while the agent acts. Onboarding has to explain this before the system does.
- "Ask First" per app gives the OS-level version of Lazify's own approval
  dialog. The product can lean on it instead of fighting it: ask for the apps
  a task needs, when it needs them.
- The request flow cannot be assumed to prompt. Plan for a guided "open System
  Settings, add the app" step and for detecting the grant afterwards.
- Coverage of this change by the press frames it as a response to AI agents
  ([Search] https://www.techrepublic.com/article/news-apple-macos-27-3-app-permissions/ ,
  https://tech.yahoo.com/ai/apple-intelligence/articles/macos-27-3-warns-ai-183014997.html).
  Expect further tightening in point releases.

### 5.3 Signing, identity and who gets charged

- Grants are tied to the app's code-signing identity (its designated
  requirement). Ad-hoc signed code has no stable one, so version N+1 looks like
  a different app and the grant is gone. Apple's engineers recommend a stable
  signing identity, never unsigned or ad-hoc.
  **[Search]** https://developer.apple.com/forums/thread/795739 ,
  https://developer.apple.com/forums/thread/819406 ; reference
  https://developer.apple.com/documentation/technotes/tn3127-inside-code-signing-requirements
- One project reports that on macOS 27 an ad-hoc signed bundle is never
  credited with Accessibility at all, and another reports grants that read
  false after a restart.
  **[Search]** https://github.com/NousResearch/hermes-agent/issues/99732 ,
  https://github.com/Ylianst/MeshAgent/issues/451
- A permission request is charged to the **responsible process**, normally the
  app the user launched, not the helper or child that made the call. A capture
  or script started from a terminal is charged to the terminal. **[Known]**;
  Chain's own notes say the same
  (`chain-sdk/agent-docs/framework/command/README.md`, "Permission prompts
  under `chain dev`").
- Changing the Developer ID team later orphans existing grants.
  **[Search]** https://developer.apple.com/forums/thread/785384

### 5.4 A Tauri/Chain app versus a signed standalone app

Read from Chain's source and docs, **[Fetched]** locally:

| Situation | Behaviour |
|---|---|
| `chain dev` | Runs a bare binary, not an app bundle. Chain relaunches it so it is responsible for itself; its grants are stored against the **binary's path**, separate from the built app's, and `tccutil reset <bundle id>` does not reach them. Notifications do not work without a bundle (`attention` contract) |
| `chain build`, default | **Ad-hoc signed.** By 5.3, Screen Recording and Accessibility grants would be lost on every build and every update |
| `chain build` with `CHAIN_SIGNING_IDENTITY` | Signed with a keychain identity; the docs say this "is what keeps macOS permissions across updates" |
| Permission strings | `package.json` `chain.permissions` accepts only `microphone`, `speechRecognition`, `systemAudio`, `appleEvents` (`packages/cli/src/permissions.ts`). Entitlements are emitted for `microphone` and `appleEvents` |
| Lazify today | Declares `appleEvents` ("Styles the Finder window a built .dmg mounts in") and `microphone`. Its identifier is `dev.chain.lazify-chain` |

**[Inference]**:

- Nothing in the permission model distinguishes a Tauri app from a Swift app.
  The system sees a bundle identifier and a signature. The differences are
  practical: the native calls must be written in Rust inside Chain, and Chain's
  default signing and dev launch are the weak points.
- Whether screen-recording, accessibility and override requests work from a
  **path-keyed bare dev binary** on macOS 27.3 is unknown, and the reports in
  5.3 suggest they may not. Development of this capability may need a signed
  app bundle even in dev. **[Not verified]**
- If computer control first ships inside Lazify, the permissions belong to
  Lazify's identity. When it becomes a standalone app with a different bundle
  identifier, every user grants everything again.
- Notarization, the hardened runtime and whether Chain's build performs them:
  not found in the docs read. **[Not verified]**

### 5.5 Sandbox, notarization and the App Store

- A sandboxed app cannot use the Accessibility privilege; Apple's support
  engineers say so directly and Apple's sandbox documentation lists it as
  incompatible. Symptoms: no prompt, the app cannot be added by hand, the trust
  check always returns false.
  **[Search]** https://developer.apple.com/forums/thread/707680 ,
  https://developer.apple.com/forums/thread/810677 ,
  https://developer.apple.com/documentation/security/protecting-user-data-with-app-sandbox
- A sandboxed app *can* listen to input with Input Monitoring. Posting input
  from the sandbox is unclear; one Mac App Store app was rejected under
  guideline 2.4.5 for posting events.
  **[Search]** https://developer.apple.com/forums/thread/820594 ,
  https://developer.apple.com/forums/thread/780626
- Mac App Store apps must be sandboxed. **[Known]**
  https://developer.apple.com/app-store/review/guidelines/#2.4.5
- Outside the store, distribution needs Developer ID signing, the hardened
  runtime and notarization. The hardened runtime needs no entitlement for
  screen capture or accessibility, and needs the Apple Events one for
  scripting other apps. **[Search]**
  https://developer.apple.com/documentation/security/hardened-runtime
- Managed Macs: a privacy profile can pre-approve Accessibility but, before
  27.3, not lock it; from 27.3 a profile-granted entry is locked, and the same
  profile key governs the override. Each grant shows the user a notification.
  **[Fetched]** Jamf link in 5.2.

**Conclusion [Inference]**: direct download only, Developer ID, notarized,
not sandboxed. This is also how every comparable tool ships.

## 6. Windows, in outline

All **[Known]** unless marked; none of it was checked on a Windows machine, and
Chain's own Windows support is largely "implemented, not yet run".

**See**

- **Windows.Graphics.Capture**: per-window or per-monitor capture, including
  covered windows; Windows 10 1803 and later. A yellow border marks captured
  content; an app may remove it after `GraphicsCaptureAccess.RequestAccessAsync`
  with the borderless kind (Windows 10 build 20348 / Windows 11), and there is
  a separate "programmatic" access kind for capture without the system picker.
  **[Search]**
  https://learn.microsoft.com/en-us/uwp/api/windows.graphics.capture.graphicscapturesession.isborderrequired ,
  https://learn.microsoft.com/en-us/uwp/api/windows.graphics.capture.graphicscaptureaccesskind
- **DXGI Desktop Duplication**: whole-monitor frames with change regions;
  Windows 8 and later.
  https://learn.microsoft.com/en-us/windows/win32/direct3ddxgi/desktop-dup-api
- No consent prompt for an ordinary desktop app to capture the screen. A
  window can exclude itself from capture.

**Read**

- **UI Automation (UIA)** is the equivalent of the AX API, with the older MSAA
  beneath it. Rich patterns (invoke, value, selection, text ranges).
  https://learn.microsoft.com/en-us/windows/win32/winauto/entry-uiauto-win32
- Chromium-based browsers enable native UIA **by default from Chrome 138**
  (2025); before that it needed a flag. Electron turns accessibility on when
  assistive technology is present.
  **[Search]** https://developer.chrome.com/blog/windows-uia-support-update ,
  https://electronjs.org/docs/latest/tutorial/accessibility
- Java apps need **Java Access Bridge**, shipped in the JRE since 7u6 but
  **off by default** (`jabswitch -enable`, then restart the Java app).
  **[Search]** https://docs.oracle.com/en/java/javase/22/access/java-access-bridge-overview.html
- Qt and WPF expose UIA; custom-drawn and game UIs do not.

**Act**

- `SendInput` for the real pointer and keyboard; UIA patterns for pointer-free
  actions; window messages for some background input, unreliable in modern
  apps.
- **UIPI**: a normal-integrity process cannot send input to, or automate, an
  elevated (administrator) window. The supported way around is a manifest with
  `uiAccess="true"`, which requires the binary to be **signed** and installed
  in an administrator-only location such as Program Files; even then a
  non-admin user's process cannot reach elevated UI.
  **[Search]** https://learn.microsoft.com/en-us/windows/win32/winauto/uiauto-securityoverview ,
  https://learn.microsoft.com/en-us/troubleshoot/power-platform/power-automate/desktop-flows/ui-automation/uipi-issues
- The **UAC consent prompt, lock screen and sign-in screen** run on a separate
  secure desktop and cannot be seen or operated. No supported path found.
  **[Search]**, same sources.
- No per-user permission prompts comparable to macOS. Antivirus and enterprise
  policy are the practical gate. **[Inference]**

## 7. Linux, in outline

All **[Known]** unless marked; not tested. Chain's `platform` contract lists
only `macos` and `windows`, and `vision` has no Linux implementation.

- **X11**: any client can capture any window, read the window tree and inject
  input (XTEST) with no permission. Everything works, nothing is protected.
- **Wayland** (the default on current GNOME and KDE): none of that is allowed.
  The supported route is **xdg-desktop-portal**: the ScreenCast portal for
  pixels and the RemoteDesktop portal for input, with input carried by libei.
  The user approves a dialog; a **restore token** can skip the dialog next
  time, is single-use and replaced on each start, and is handled differently
  per desktop.
  **[Search]** https://flatpak.github.io/xdg-desktop-portal/docs/doc-org.freedesktop.portal.RemoteDesktop.html ,
  https://bugs.kde.org/show_bug.cgi?id=480235 ,
  https://groups.google.com/g/tigervnc-users/c/cdv-YPjQvkU (KDE Plasma 6.7.2,
  2026-07)
- A locked GNOME session refuses to create or restore a screencast.
  **[Search]**, one write-up (2026-08):
  https://pinggy.io/blog/remote_desktop_into_wayland_without_a_vps/
- Kernel-level input injection through `/dev/uinput` (ydotool) bypasses the
  compositor and needs elevated device access. Not a route for a consumer app.
- **AT-SPI2** is the accessibility tree, carried over D-Bus, and is documented
  as working the same on Wayland.
  **[Search]** https://wiki.freedesktop.org/www/Accessibility/AT-SPI2/
  Under Wayland it cannot give global screen coordinates or synthesize the
  mouse, so tree elements cannot simply be clicked by position.
  **[Search]** (2024 post, may have changed)
  https://blogs.gnome.org/a11y/2024/06 . Chromium needs accessibility switched
  on; Qt and GTK expose trees with gaps.
- **Newton**, a Wayland-native replacement, had prototypes in 2024 and no
  finalized protocol in the sources found.
  **[Search]** https://lwn.net/Articles/971541
- **[Inference]**: Linux means two products (X11 and Wayland) and per-desktop
  testing. It should be last, and Wayland support should be scoped to "ask each
  session" until restore tokens prove dependable.

## 8. What Chain SDK offers and what is missing

Read from `chain-sdk/agent-docs/capabilities/*/CONTRACT.md` on 2026-12-18.

### 8.1 Primitive to capability map

| Primitive | Chain today | Gap |
|---|---|---|
| Capture a display or window | **Nothing.** `audio-recorder` lists "Video or screen capture" as a non-goal. Lazify's `app_screenshot` re-renders its own DOM, not screen pixels | Whole primitive |
| List displays and windows of other apps | **Nothing.** `window` covers only the app's own windows | Whole primitive |
| Screen Recording permission | Not a known `chain.permissions` key | Declare, check, request |
| Read text out of a capture | **`vision.recognizeText`**: lines with boxes normalized to the image, top-left origin; offline; macOS and Windows (Windows not yet run); no Linux. `recognizeDocument` (macOS 26+) adds tables and lists | Usable as is for locating text on a capture. No UI-element detection |
| Read another app's UI tree | **Nothing** | Whole primitive |
| Accessibility / override permission | **Nothing** | Declare, check, request, per-app state |
| Synthetic mouse and keyboard | **Nothing** | Whole primitive |
| AX actions | **Nothing** | Whole primitive |
| Apple Events / AppleScript / JXA | `appleEvents` permission key and entitlement exist. No scripting call; a script can be run today as `osascript` through `process-runner` (no shell, argument array) | No consent check ahead of time, no structured result, attribution untested |
| Shortcuts (the Apple app) | Runnable as `shortcuts run` through `process-runner` | Nothing dedicated; adequate |
| URL schemes, open a file with an app | `files.open(reference)` and `files.reveal(reference)` act on files the app itself stored. No call found (by keyword search of all contracts) that opens an arbitrary URL or a user's file with a chosen app; `open` can be run through `process-runner` | Covered by need 14 |
| Launch, activate, quit other apps; know the frontmost app | **Nothing** found | Whole primitive |
| Global hotkey (stop key that works in any app) | **`shortcuts` is in-app only**: undo, redo, save, select all, delivered to the page | Whole primitive |
| Notice the user's real input (to pause) | `attention.isFocused` covers only the app's own window | Whole primitive |
| Agent pointer or status drawn over other apps | `browserView` floating views stay above every app, on every Space and over full-screen apps, but are opaque, take clicks, and show a web page | Transparent, click-through, capture-excluded overlay |
| Clipboard | `clipboard.readText`, `readImage`. **No writing**, no change events; no Windows | Write and restore, for paste-based typing |
| Voice in | `microphone` (web APIs plus declaration), `speech` (on-device transcription), `audio-recorder` (microphone and system audio) | None for this scope |
| Voice out, alerts | `tts`, `attention.notify` (built app only) | None for this scope |
| Keep the machine awake during a task | `keep-awake` | None |
| Platform facts | `platform.getInfo`: os (`macos`/`windows`), arch, runtime version | No OS version, no Linux, no session type |
| Signing | `CHAIN_SIGNING_IDENTITY` optional; default ad-hoc | See need 16 |

**[Inference]** on today's workarounds: with `process-runner`, Lazify could
already call `screencapture`, `osascript` and `shortcuts` without leaving
`@chain/sdk`. That is enough for a spike to learn how permissions are
attributed, and not a foundation: per-call process cost, no element handles,
no notifications, no input synthesis, and it charges every request to whatever
macOS decides is the responsible process.

### 8.2 Missing capabilities, as needs

Stated as what the application needs, not how Chain should build it.

**Seeing**

1. **Know and obtain screen-capture permission.** Tell whether the app may
   capture the screen without causing a prompt; cause the system's request when
   the app chooses; say when a restart is needed for a grant to apply; open the
   right settings page; report a grant that was withdrawn or expired.
2. **List what is on screen.** Every display (identity, position in the global
   coordinate space, size in points and pixels, scale) and every window of
   every app (identity that stays valid between calls, owning app name and
   bundle identifier and process id, title, frame, display, stacking order,
   whether on screen, minimised or on another Space).
3. **Capture a still image** of one display, one window (including one that is
   covered), or a rectangle, at a requested output size, with or without the
   pointer, optionally leaving out the app's own windows, returned as image
   bytes together with what is needed to map an image pixel back to a screen
   point. Fast enough to call once per agent step (target well under 500 ms).
4. **Know when the screen has changed** enough to be worth looking again, or
   receive frames at a low rate, without the app polling full captures.

**Reading**

5. **Know and obtain UI-control permission**, including the macOS 27.3 model:
   whether the grant is full or per app, "Ask First" or "At Any Time", for a
   named target app; cause the request; survive the request showing no prompt.
6. **Read an app's UI as a tree**: for a given app or window, elements with
   role, name, value, description, frame, enabled, focused, selected, and
   available actions; limited by depth, count and time so a huge or hung app
   cannot stall the caller; with element references that can be used in a later
   call and that fail clearly when stale.
7. **Point lookups**: the frontmost app, the focused element, the element at a
   screen point, and an app's menu bar contents.
8. **Make web-based apps readable**: turn on the UI tree for Chromium and
   Electron apps that keep it off, and say when an app exposes no usable tree
   so the caller falls back to pixels.
9. **Be told about UI changes**: focus moved, window opened or closed, element
   value changed, app launched or quit, so the agent can wait on events instead
   of sleeping.
10. **Secure state**: whether secure keyboard input is on and whether the
    focused element is a password field, so the app can stop and hand over.

**Acting**

11. **Send pointer input**: move, click (left, right, double), press and
    release separately, drag, scroll, at global screen points on any display.
12. **Send keyboard input**: key presses with modifiers, and text as text (any
    script, independent of keyboard layout).
13. **Act on an element without the pointer**: press, open its menu, set its
    value, focus it, pick a menu item; raise, move and resize a window; with a
    result that says whether the app accepted it.
14. **Control apps**: list running apps, launch by bundle identifier or path,
    bring to front, hide, quit, open a URL or file with a chosen app, and know
    which app is frontmost.
15. **Script apps**: run an AppleScript or JXA script and get its result or
    error as data; check ahead whether the user has allowed automation of a
    given target app, without prompting.

**Safety, presence and shipping**

16. **A permission-stable build by default.** Builds of an app that declares
    these capabilities keep their grants across rebuilds and updates, in
    development and in release, and release builds are notarized. A build that
    would lose its grants says so.
17. **An interrupt that works in any app**: a system-wide hotkey, and a signal
    when the user touches the real mouse or keyboard while the agent is acting.
18. **A presence overlay**: something the app can draw above all other apps,
    on every display and Space, that lets clicks through, is left out of the
    app's own captures, and shows where the agent is pointing.

Smaller additions the same work will need: write to the clipboard and put back
what was there; report OS version and, on Linux, session type; report screen
lock and display sleep; on Windows, a build option for input access to
elevated windows (signed, installed under Program Files).

The `window`, `vision`, `microphone` and `shortcuts` capabilities need no
change for this; none of them reaches outside the app.

## 9. Open questions that need a real machine

Ordered by how much the answer changes the design.

1. On macOS 27.3, which calls need System & App Protection Override, and does
   a per-app "Ask First" grant cover reading the tree, AX actions and posted
   input for that app?
2. Does a `chain dev` bare binary get Screen Recording and override grants on
   27.3, or is a signed bundle needed in development?
3. Does macOS 27 still re-ask for Screen Recording monthly, and does the
   "bypass the picker" alert appear for single-image captures?
4. How reliable are AX actions and process-targeted events on background
   windows for the ten apps users care about most (Chrome, Safari, VS Code,
   Slack, Mail, Finder, Notes, Terminal, Office, Figma)?
5. What does the 27.3 Live Activity indicator look like, and does it appear
   for reads or only for actions?
6. Are synthetic keystrokes delivered to a focused password field on 27.x?
7. Is a WKWebView app's tree (Lazify itself) fully readable from outside?
8. Tree size and read time for a large web page in Chrome with the tree on.

## Recommendations

For a decision-maker. Each is the author's judgement, built on the labelled
facts above.

1. **Treat macOS 27.3 as the baseline and test before designing.** Spend the
   first two or three days on a signed throwaway app answering questions 1 to
   3 in section 9. Apple has not published the per-call rules, developers
   report missing prompts, and Apple says more entitlement detail is coming.
   Decisions made before this test are guesses.

2. **Ship outside the Mac App Store, Developer ID signed and notarized, from
   day one.** The sandbox rules out the Accessibility APIs. Ask the Chain
   maintainers to make stable signing the default for any app declaring these
   capabilities (need 16); without it every update silently breaks the
   product.

3. **Decide the app identity early.** Permissions follow the bundle
   identifier. If control ships in Lazify and later moves to a standalone app,
   users re-grant everything under the strongest warning macOS has. Either
   accept that, or put control in its own signed helper app from the start.
   This is a product decision; the helper is the safer default.

4. **Request the Chain capabilities in three groups, in this order:**
   see (needs 1 to 4), read (5 to 10), act (11 to 15), with 16 to 18 alongside
   the first group. "See" alone already lets the assistant answer questions
   about what is on screen, with one permission and no ability to do harm.
   File them as `docs/chain-sdk-requests/` entries using the wording in 8.2.

5. **Build the agent on a fixed preference order for every step:**
   Apple Event or URL scheme where the app supports it → accessibility action
   on a tree element → synthetic input at a point found from the tree →
   synthetic input at a point found by OCR or a vision model. Earlier options
   are more reliable, cheaper and leave the user's pointer alone.

6. **Promise turn-taking, not invisible background work.** Only scripting and
   accessibility actions work without taking the pointer and focus, and only
   in some apps. Sell "it does the task while you watch and can stop it"; treat
   background operation as a bonus per app.

7. **Use the OS's "Ask First" per-app grants as the consent model** rather
   than asking for the full override at install. It matches Lazify's existing
   approval dialog, lowers the scare factor of onboarding, and is where Apple
   is steering.

8. **Hard stops, non-negotiable:** password and other secure fields, system
   authentication and permission prompts, the lock screen. The agent hands
   over to the user. Keep a system-wide stop key and pause on any real user
   input (need 17), as the in-app cursor does today.

9. **macOS first, Windows second, Linux last.** Windows has no permission
   prompts and a better web-app tree since Chrome 138, so it is the cheaper
   second platform once Chain's Windows support has actually been run. Linux
   needs X11 and Wayland done separately and is not yet a Chain platform.

10. **Until Chain has the capabilities, limit work to a spike** using
    `process-runner` with `screencapture`, `osascript` and `shortcuts` to learn
    how grants are attributed. Do not ship on it.

## Sources not opened or that failed

- Apple's macOS 27.3 release notes page returned only its title:
  https://developer.apple.com/documentation/macos-release-notes/macos-27_3-release-notes
- TechRepublic's article refused the fetch (HTTP 403); cited from its search
  summary only.
- Apple Technical Note TN2150 (secure input) and Apple's reference pages for
  ScreenCaptureKit, Quartz Event Services and the AX API were not re-read;
  claims resting on them are marked [Known].
- Forum threads 761641 and 707680 were rate-limited on fetch and are cited
  from search summaries.
