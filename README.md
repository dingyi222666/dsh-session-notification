<div align="center">

# dsh-session-notification

**Session-state audio & OS notifications with AI completion summaries for the dsh Web & Desktop GUI.**

[![npm version](https://img.shields.io/npm/v/@dingyi222666/dsh-session-notification.svg?style=flat-square)](https://www.npmjs.com/package/@dingyi222666/dsh-session-notification)
[![dsh](https://img.shields.io/badge/dsh-0.4.x-2563eb?style=flat-square)](https://www.npmjs.com/package/@dingyi222666/dsh-session-notification)
[![license](https://img.shields.io/badge/license-MIT-10b981?style=flat-square)](LICENSE)

**English** · [中文](README.zh.md)

</div>

---

Stay in flow while agents work. Whenever a session finishes, fails, asks a question, or requests permission, `dsh-session-notification` alerts you with synthesized or custom sounds and click-to-focus system notifications—without interrupting the session you are actively watching.

## Highlights

- **Four distinct event alerts** — separate toggles and sounds for *Session completed*, *Session failed*, *Question asked*, and *Permission requested*.
- **AI completion summaries** — turns long final replies into a concise one-line result for OS notifications via dsh 0.4's Auxiliary Model slot, with instant sound playback and automatic raw-text fallback.
- **Zero-asset Web Audio + custom uploads** — four built-in synthesized sounds behind a normalized 0–100% master volume chain, plus per-kind custom audio (`mp3`/`ogg`/`wav`, up to 1 MB).
- **Quiet by default & subagent-aware** — never interrupts the focused session unless you ask it to, and waits for spawned subagents to settle before notifying.
- **Web & Desktop native** — works out of the box in both `dsh web` and the Electron desktop app, including click-to-open and minimized window restore.
- **Native settings integration** — registers a first-class **Notifications** section (with its own speaker nav icon) using dsh's official slot and primitive system.

## Screenshots

| Notifications settings section | Per-kind sound picker |
| :---: | :---: |
| ![The Notifications settings section](screenshots/01-notifications-section.png) | ![The sound picker menu](screenshots/02-sound-menu-open.png) |

## Installation

> [!NOTE]
> Requires **dsh `>= 0.4.0-alpha.1 < 0.5.0`**. For dsh 0.2.x / 0.3.x, install `0.2.12`.

### Web CLI

```sh
dsh plugin --profile web add @dingyi222666/dsh-session-notification
dsh web
```

### Desktop App

The desktop app manages `$DSH_HOME/profiles/desktop` exclusively. Open **Settings → Plugins** inside the app and install `@dingyi222666/dsh-session-notification` from there.

## Notification Kinds & Sounds

| Kind | Trigger | Default sound |
| :--- | :--- | :---: |
| **Session completed** | A turn finishes normally (`turn/end` completed) | `chime` |
| **Session failed** | A turn ends on a `turn-error` node, or the host reports an `agent-error` with no answer | `fault` |
| **Question asked** | The agent is waiting for your input (`question/requested`) | `pop` |
| **Permission requested** | The agent requests approval for a tool/operation (`approval/requested`) | `alert` |

### Synthesized & Custom Audio

- All four built-in sounds (`chime`, `fault`, `pop`, `alert`) are synthesized live with Web Audio—no audio files bundled.
- A fixed loudness boost (~+6 dB) and soft limiter normalize output before the **Volume** slider (0–100%), so the full slider range scales smoothly.
- The shared `AudioContext` suspends immediately after playback and resumes on the next alert, avoiding idle audio streams and macOS sleep assertions.
- Pick **Custom audio** on any kind to upload your own `mp3`/`ogg`/`wav` file (up to 1 MB), stored locally in the browser with **Replace** and **Remove** controls.

## AI Completion Summaries

When **Browser notifications** and **AI completion summary** are both enabled (the summary toggle is **on by default**):

1. The completion sound plays immediately—never delayed by the model call.
2. The plugin's host route (`/__session-notification/summary`) sends the task title and final reply to dsh 0.4's **Auxiliary Model** slot (`session-notification-summary`, defaulting to `auxiliary` at `lowest` effort, falling back to the agent default model).
3. The response is stripped of markdown/quotes and bounded to your **Summary length** setting (`5–60`, default `15`—counted as 1 per CJK character and 1 per non-CJK word).
4. If the model is unavailable, times out (8 s), or returns empty output, the notification falls back cleanly to the truncated final reply.

> [!TIP]
> You can reassign the model or reasoning effort used for **Notification summaries** anytime in dsh's Auxiliary Model settings.

## Quiet Defaults & Scope

Browser (OS) notifications start **off by default**; flipping the switch requests browser permission on that click (already granted automatically in the Desktop app). Clicking any notification focuses the window and jumps straight to that session.

### Current Session Alerts

The session you are actively watching stays quiet by default. Adjust **Current session alerts** to widen when it notifies:

| While viewing the active session… | Hidden or minimized *(default)* | When switched away | Always |
| :--- | :---: | :---: | :---: |
| DSH focused on screen | 🔕 Quiet | 🔕 Quiet | ✅ Alert |
| Switched to another app (DSH still visible) | 🔕 Quiet | ✅ **Alert** | ✅ Alert |
| Another browser tab or minimized window | ✅ Alert | ✅ Alert | ✅ Alert |

### Notify For (Scope)

| Mode | Behavior |
| :--- | :--- |
| **Main, after subagents** *(default)* | Alerts for the main session only after all spawned subagents finish, preventing early interruptions between waves (failures always alert immediately). |
| **Main only** | Alerts as soon as the main session goes idle. |
| **All sessions** | Alerts for every session, including subagents. |

## Settings Panel

Open **Settings → Notifications** to configure:

- **Browser notifications** — master switch, permission status / request button, and **Test notification**.
- **AI completion summary** — toggle and **Summary length** (`5–60`) input.
- **Current session alerts** — *Hidden or minimized* / *When switched away* / *Always*.
- **Notify for** — *All sessions* / *Main only* / *Main, after subagents*.
- **Sound** & **Volume** — master toggle and 0–100% slider.
- **Per-kind rows** — enable switch, sound selector (built-in / Custom / Muted), custom upload/replace, and **Preview**.

All preferences persist locally in `localStorage` (`dsh-session-notification`) and sync across tabs in the same browser/renderer profile.

## Architecture & Technical Details

<details>
<summary><strong>How event detection works</strong></summary>

The client watches the session status table (`uiSession:sessionStatus`) and each opened session's conversation snapshot—no polling and no extra wire subscriptions:

- A `running` transition `true → false` closes a run: classified **failed** if a new `turn-error` node or host `agent-error` appeared during that run, otherwise **completed** (a failure recovered by a retry reports as completed).
- Idle edges caused by automatic continuations (queued follow-ups or an active goal round) are suppressed until the continuation itself finishes.
- Notification titles use the run's latest user message, falling back to the session title.
- Pending-interaction edges (`question` / `approval`) emit the question text or tool name + reason.
- Sessions already idle or waiting when the plugin loads emit nothing.

</details>

<details>
<summary><strong>Desktop app integration & minimized window restore</strong></summary>

In the Electron desktop app:

- OS notifications are marked `silent: true` so the native system sound never doubles the plugin's Web Audio playback.
- Under `dsh-app://`, the page favicon is omitted so macOS/Windows displays the packaged application icon.
- Restoring a **minimized** window requires main-process cooperation (`window.focus()` leaves it minimized). On click, the plugin uses the shell's window-raise hook when present, and otherwise posts to its own host route (`/__session-notification/raise`), which re-launches the packaged binary so Electron's single-instance lock performs `restore → show → focus`. Dev runs (`DSH_DESKTOP_DEV_APP=1`) skip relaunch to avoid opening a second instance; the session still opens in the background.

</details>

<details>
<summary><strong>Known limitations</strong></summary>

- **Unopened session failures**: failure classification inspects the conversation snapshot, which the client only maintains for sessions that have been opened; a background session that fails without ever being opened notifies as completed.
- **Browser autoplay & permissions**: OS notifications require permission and Web Audio requires one user gesture per page session.
- **Browser-local custom audio**: uploaded files live in `localStorage` and do not roam across browsers or profiles.
- **Snapshot edge semantics**: events are derived from session-list snapshots rather than the raw event stream (the host emits a frame per status flip, so missed edges do not occur in practice).
- **Process-local goal activation**: a goal left `active` across a restart but disarmed still looks like a pending continuation until changed or resumed.
- **Background-job rosters**: only loaded for the active session, so a background job waking an idle unseen session may produce an early completion alert.

</details>

<details>
<summary><strong>Development</strong></summary>

```sh
yarn install
yarn run typecheck   # TypeScript type gate
yarn test            # Vitest suite (host + client + UI)
yarn run build       # Builds lib/index.js (ESM) and lib/client.js (CJS bundle)
```

Key files:

- `src/index.ts` — Node host entry (desktop raise route + completion summary auxiliary slot/route)
- `src/summary.ts` — Auxiliary model slot binding, LLM streaming call, normalization, and HTTP handler
- `src/desktop-raise.ts` — Packaged Electron minimized-window raise route
- `src/settings.ts` & `src/routes.ts` — Shared settings schema/defaults and route contracts
- `src/client/index.ts` — Cordis client plugin (`uiSession:sessionStatus`, `settings.section`, `settings.section.icon`)
- `src/client/notification-service.ts` — Classification engine and async-summary dispatcher
- `src/client/NotificationsSection.tsx` — Settings UI built on official `@deepseek-ai/dsh-client-ui-primitives`
- `src/client/sounds.ts` & `src/client/custom-audio.ts` — Web Audio synthesis and custom audio storage

Host-side changes require restarting `dsh web`; client bundle changes rebuild with `yarn run build` (auto hot-reloaded under `dsh web --dev`).

</details>

## Model Experience

When **AI completion summary** is enabled and a completed session triggers a browser notification with non-empty final reply text, the plugin makes one isolated auxiliary LLM call (`purpose: 'session-notification-summary'`, bound to dsh's Auxiliary Model slot with `defaultModel: 'auxiliary'`, `defaultEffort: 'lowest'`, `maxTokens: 160`). It never modifies the active session's prompts, tools, or message history. Disabling **AI completion summary** (or keeping browser notifications off) avoids all model calls.

### KV Cache Effect

None on active agent sessions. Completion summaries run as standalone single-turn requests against the auxiliary slot and never touch or invalidate any session's conversation prefix or KV cache.

## License

[MIT](LICENSE) © 2026 [dingyi222666](https://github.com/dingyi222666)
