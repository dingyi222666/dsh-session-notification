/**
 * The notification engine: watches the sessions-list snapshot for running
 * edges and the uiSession pending-interactions map for question/approval
 * edges, classifies each finished run as completed or failed from the chat
 * view nodes, and hands classified events to a dispatcher. The engine is
 * dependency-injected and DOM-free so the classification logic runs under
 * plain vitest; the browser wiring lives in `index.ts`.
 *
 * dsh 0.1.3-alpha.1 data model: the session snapshot still carries no chat
 * view or pending interaction — the chat view comes from
 * `uiConversation.binding(binding).target('chat')` and pending interactions
 * from the uiSession session-status source. The engine's session types now come
 * from the api-session-controller client (dsh-client-runtime was dissolved);
 * `AssistantBlock`/`TurnErrorNode` live with the ui-conversation records.
 */
import type { SessionId } from '@deepseek-ai/dsh-client-connection/client'
import type {
  SessionListState, SessionSnapshot,
} from '@deepseek-ai/dsh-api-session-controller/client'
// dsh 0.1.3: the runtime package is gone; the chat-view node payload types
// (assistant text blocks and turn-error records) live with the conversation
// records in ui-conversation (re-exported by ui-chat's snapshot contract).
import type {
  AssistantBlock, TurnErrorNode,
} from '@deepseek-ai/dsh-client-ui-conversation/client'
import { NOTIFICATION_TAG_PREFIX } from './browser-notify.ts'
import type { NotificationMode, NotificationSettings, NotificationType, SoundId } from '../settings.ts'
import { charLength, collapseWhitespace, isFillerReply, normalizeSummary } from '../summary-text.ts'

/** Minimal structural view of the alpha chat target snapshot (ui-chat ChatSnapshot). */
interface ChatViewNode {
  kind: string
  data: unknown
}

/** Minimal structural view of the chat node store. */
interface ChatNodeStoreLike {
  values(): IterableIterator<ChatViewNode>
}

/** Minimal structural view of the chat snapshot the engine classifies on. */
export interface ChatSnapshotLike {
  nodes: ChatNodeStoreLike
}

/** One pending interaction's notification facts (from uiSession). */
export interface PendingFacts {
  /** Interaction identity; a replacement interaction carries a new key. */
  key: string
  /** Plugin notification kind: question covers 'question'/'plan-review'. */
  kind: 'question' | 'approval'
  /** Interaction detail text (question text / tool name). */
  detail: string
}

/** Per-session facts the engine reads from the session and chat snapshots. */
export interface SessionDetail {
  /** Max seq of materialized turn-error nodes (unretried failures only). */
  maxTurnErrorSeq: number
  /** Most recent failure message, when one is visible. */
  failureMessage: string | null
  /** Host agent-error text, null when none. Sticky until the next prompt. */
  lastAgentError: string | null
  /** Text of the last assistant message (the final completion text); '' when none. */
  finalText: string
  /** Text of the latest human user message (the run's subject), when known. */
  lastUserText?: string
}

/** One classified notification event. */
export interface NotificationEvent {
  kind: NotificationType
  sessionId: SessionId
  /** Human display title of the session. */
  title: string
  /** Kind-specific detail (error message, question text, tool name). */
  detail: string
}

/** Engine dependencies (injected by the browser wiring; stubbed in tests). */
export interface NotificationEnginePorts {
  /** Read one session's detail snapshot; undefined when unavailable. */
  detailOf: (sessionId: SessionId) => SessionDetail | undefined
  /**
   * Read one session's detail while keeping the inputs materialized. The
   * browser wiring opens a session the UI never opened and holds the
   * `conversation` retain facet across the read: dsh 0.2.3 folds a session's
   * event window only while some reference retains that facet, so a read taken
   * after the reference is released sees an empty chat. Optional and
   * best-effort: a failure must not lose the classification.
   */
  detailWithin?: (sessionId: SessionId) => Promise<SessionDetail | undefined>
  /** Human display title of one session. */
  titleOf: (sessionId: SessionId) => string
  /** Wait for trailing wire frames after a running edge (settle window). */
  settle: () => Promise<void>
  /** Whether one session is a subagent (never the main session). */
  isSubagent: (sessionId: SessionId) => boolean
  /** Whether one session still has a running descendant (recursive). */
  hasRunningDescendants: (sessionId: SessionId) => boolean
  /**
   * Whether the host holds work that starts another turn by itself (a queued
   * follow-up or an owed goal round); the running bit is false there, so a
   * completion notice would announce an end that has not happened.
   */
  hasUnfinishedWork?: (sessionId: SessionId) => boolean
  /** Deliver one classified event. */
  emit: (event: NotificationEvent) => void
}

/** Baseline captured when a run starts. */
interface RunState {
  baselineErrorSeq: number
  baselineAgentError: string | null
}

/**
 * Classifies session lifecycle edges into notification events. Running
 * true→false transitions arm a classification (completed vs failed) after the
 * settle window; a pending-interaction arrival raises the question/permission
 * kinds (observed through the uiSession pending map). A session that was
 * already idle when observation started raises nothing.
 */
export class NotificationEngine {
  private readonly prevRunning = new Map<SessionId, boolean>()
  private readonly runs = new Map<SessionId, RunState>()
  private readonly settling = new Set<SessionId>()
  private readonly pendingKeys = new Map<SessionId, string>()
  /** Completions held back until every descendant subagent has finished. */
  private readonly heldCompletions = new Map<SessionId, string>()
  /** Notification scope. Defaults to the durable default; wiring syncs it. */
  private mode: NotificationMode = 'main-wait'

  /** @param ports - injected readers and sink. */
  constructor(private readonly ports: NotificationEnginePorts) {}

  /** Update the notification scope (which sessions alert, subagent wait). */
  setNotificationMode(mode: NotificationMode): void {
    const previous = this.mode
    this.mode = mode
    // Silencing subagents forgets their tracking so a stale running edge can
    // never fire for one after the switch.
    if (mode !== 'all') this.forgetSubagents()
    // Leaving the waiting mode releases anything already held.
    if (previous === 'main-wait' && mode !== 'main-wait') this.releaseHeld()
  }

  /** Emit every held completion whose descendants have all settled. */
  private releaseHeld(): void {
    for (const [id, detail] of [...this.heldCompletions]) {
      // Work that will continue the session has no end to announce yet.
      if (this.ports.hasUnfinishedWork?.(id) === true) {
        this.heldCompletions.delete(id)
        continue
      }
      if (this.waitsFor(id)) continue
      this.heldCompletions.delete(id)
      this.ports.emit({ kind: 'completed', sessionId: id, title: this.ports.titleOf(id), detail })
    }
  }

  /** Whether one session should stay silent (subagents under a main-only mode). */
  private silenced(id: SessionId): boolean {
    return this.mode !== 'all' && this.ports.isSubagent(id)
  }

  /** Whether one completion must wait for its still-running descendants. */
  private waitsFor(id: SessionId): boolean {
    return this.mode === 'main-wait' && this.ports.hasRunningDescendants(id)
  }

  /** Drop tracking state for every subagent session (subagents were silenced). */
  private forgetSubagents(): void {
    for (const id of new Set([...this.prevRunning.keys(), ...this.runs.keys(), ...this.pendingKeys.keys()])) {
      if (!this.ports.isSubagent(id)) continue
      this.prevRunning.delete(id)
      this.runs.delete(id)
      this.pendingKeys.delete(id)
    }
  }

  /**
   * Process one sessions-list snapshot (called on every list change).
   * @param sessions - the latest list snapshot.
   */
  observe(sessions: SessionListState): void {
    const seen = new Set<SessionId>()
    for (const summary of Object.values(sessions.byId)) {
      const id = summary.id
      seen.add(id)
      if (this.silenced(id)) {
        // Never track a silenced subagent; drop any state left from when the
        // filter was off so no stale edge fires.
        this.prevRunning.delete(id)
        this.runs.delete(id)
        this.pendingKeys.delete(id)
        continue
      }
      const prevRunning = this.prevRunning.get(id) ?? false
      if (prevRunning && !summary.running) {
        void this.settleRun(id)
      } else if (!prevRunning && summary.running) {
        this.armRun(id)
      }
      this.prevRunning.set(id, summary.running)
    }
    for (const id of this.prevRunning.keys()) {
      if (!seen.has(id)) {
        this.prevRunning.delete(id)
        this.runs.delete(id)
        this.pendingKeys.delete(id)
        this.heldCompletions.delete(id)
      }
    }
    // A descendant may have just settled: release any completion waiting on it.
    this.releaseHeld()
  }

  /**
   * Establish the baseline before live observation: record every session's
   * current running bit and arm runs already in progress, but raise nothing —
   * idle sessions that predate the plugin raise no notification.
   * @param sessions - the first list snapshot.
   */
  seed(sessions: SessionListState): void {
    for (const summary of Object.values(sessions.byId)) {
      const id = summary.id
      if (this.silenced(id)) continue
      this.prevRunning.set(id, summary.running)
      if (summary.running) this.armRun(id)
    }
  }

  /**
   * Process one uiSession pending-interactions snapshot. A session entering
   * the map (or replacing its interaction — a new key, or a kind switch)
   * raises the question/permission kind; leaving the map raises nothing.
   * @param pending - current effective pending interaction per session.
   */
  observePending(pending: ReadonlyMap<SessionId, PendingFacts>): void {
    for (const [id, facts] of pending) {
      if (this.silenced(id)) {
        this.pendingKeys.delete(id)
        continue
      }
      const prevKey = this.pendingKeys.get(id)
      if (prevKey !== facts.key) {
        this.raise(facts.kind, id, facts.detail)
      }
      this.pendingKeys.set(id, facts.key)
    }
    for (const id of this.pendingKeys.keys()) {
      if (!pending.has(id)) this.pendingKeys.delete(id)
    }
  }

  /** Capture the pre-run failure baseline when a run starts. */
  private armRun(id: SessionId): void {
    // A new run supersedes any completion still waiting on descendants.
    this.heldCompletions.delete(id)
    const detail = this.ports.detailOf(id)
    this.runs.set(id, {
      baselineErrorSeq: detail?.maxTurnErrorSeq ?? 0,
      baselineAgentError: detail?.lastAgentError ?? null,
    })
  }

  /** Classify a finished run after the settle window (completed vs failed). */
  private async settleRun(id: SessionId): Promise<void> {
    const run = this.runs.get(id)
    if (run === undefined || this.settling.has(id)) return
    this.runs.delete(id)
    this.settling.add(id)
    try {
      await this.ports.settle()
      // A newer run armed while settling will classify itself; skip the stale one.
      if (this.runs.has(id)) return
      // The filter may have changed while settling (e.g. main-only re-enabled):
      // never emit for a session that is now silenced.
      if (this.silenced(id)) {
        this.prevRunning.delete(id)
        return
      }
      // A session the user never opened has no loaded history, so its chat
      // view holds no nodes yet; the retained read materializes it
      // best-effort. The fold lands only while the retention is held, so the
      // read has to happen inside the callback rather than after it.
      let detail: SessionDetail | undefined
      try {
        detail = this.ports.detailWithin === undefined
          ? this.ports.detailOf(id)
          : await this.ports.detailWithin(id)
      } catch {
        // Best effort only: classify from whatever snapshot reads exist.
        detail = this.ports.detailOf(id)
      }
      const failed = detail !== undefined && (
        detail.maxTurnErrorSeq > run.baselineErrorSeq ||
        // A host agent-error counts only when the run left no answer behind.
        // `lastAgentError` is sticky (cleared by the next `prompt()`, not by a
        // recovery), and a retried tool error inside a run that then answered
        // normally used to announce a failure instead of a completion.
        (detail.finalText === '' && detail.lastAgentError !== null
          && detail.lastAgentError !== run.baselineAgentError)
      )
      const message = failed
        ? (detail?.failureMessage ?? detail?.lastAgentError ?? '')
        : (detail?.finalText ?? '')
      if (failed) {
        // A failure is actionable now: never hold it behind subagents.
        this.heldCompletions.delete(id)
        this.ports.emit({ kind: 'failed', sessionId: id, title: this.label(id, detail), detail: message })
        return
      }
      // The host resumes the session by itself: this idle edge is a pause, and
      // the continuation's own end classifies instead. Never hold the notice —
      // a superseded run has nothing left to announce.
      if (this.ports.hasUnfinishedWork?.(id) === true) return
      // Hold the completion while descendants still run: the session only
      // paused between subagent waves, so alert when the whole fan-out ends.
      if (this.waitsFor(id)) {
        this.heldCompletions.set(id, message)
        return
      }
      this.ports.emit({ kind: 'completed', sessionId: id, title: this.label(id, detail), detail: message })
    } finally {
      this.settling.delete(id)
    }
  }

  /** The run's latest user message, else the first-prompt session title. */
  private label(id: SessionId, detail: SessionDetail | undefined): string {
    const text = truncateTitle(detail?.lastUserText ?? '')
    return text.length > 0 ? text : this.ports.titleOf(id)
  }

  /** Raise the question/permission kind on a pending-interaction arrival. */
  private raise(kind: PendingFacts['kind'], id: SessionId, detail: string): void {
    this.ports.emit({
      // The plugin's four kinds fold the alpha 'approval' interaction into
      // the 'permission' kind (and 'question'/'plan-review' into 'question').
      kind: kind === 'approval' ? 'permission' : 'question',
      sessionId: id,
      title: this.ports.titleOf(id),
      detail,
    })
  }
}

/**
 * Project one session's lifecycle + chat snapshots into the engine's
 * {@link SessionDetail}. The final completion text is the joined text of the
 * last assistant step (the chat view's `assistant-step` node) that carries
 * any; the run's subject is the latest human user message, so a notice names
 * the request it answered instead of the first-prompt session title. Failure
 * classification reads the chat view's turn-error nodes, and the session's
 * host agent-error only where no assistant text landed. An absent chat target
 * (session not opened) yields no turn-error, final-text, or user-message
 * facts, never a throw.
 * @param session - the session lifecycle snapshot (session-controller).
 * @param chat - the session's chat view snapshot, when one is materialized.
 * @returns the derived detail.
 */
export function sessionDetailOf(
  session: SessionSnapshot,
  chat: ChatSnapshotLike | undefined,
): SessionDetail {
  let maxTurnErrorSeq = 0
  let failureMessage: string | null = null
  let finalText = ''
  let lastUserText = ''
  if (chat !== undefined) {
    for (const node of chat.nodes.values()) {
      if (node.kind === 'turn-error') {
        const data = node.data as TurnErrorNode
        if (data.seq > maxTurnErrorSeq) {
          maxTurnErrorSeq = data.seq
          failureMessage = data.message
        }
      } else if (node.kind === 'assistant-step') {
        const data = node.data as { blocks: readonly AssistantBlock[] }
        const text = data.blocks
          .filter((block): block is Extract<AssistantBlock, { kind: 'text' }> => block.kind === 'text')
          .map(block => block.text)
          .join('')
        if (text.length > 0) finalText = text
      } else if (node.kind === 'user') {
        // Human messages only: goal rounds and other host prompts share the role.
        const data = node.data as { content: readonly { type: string, text?: string }[], source?: { kind?: string } }
        if (data.source?.kind === 'user') {
          lastUserText = data.content
            .filter(block => block.type === 'text' && block.text !== undefined)
            .map(block => block.text)
            .join('')
        }
      }
    }
  }
  return {
    maxTurnErrorSeq,
    failureMessage,
    lastAgentError: session.lastAgentError,
    finalText,
    lastUserText,
  }
}

/** Cap the notification subject (a user message can be a whole paragraph). */
export function truncateTitle(text: string, max = 60): string {
  const collapsed = text.replace(/\s+/g, ' ').trim()
  if (collapsed.length <= max) return collapsed
  return `${collapsed.slice(0, max - 1)}…`
}

/** Cap the detail text shown in a notification. */
export function truncateDetail(text: string, max = 160): string {
  if (text.length <= max) return text
  return `${text.slice(0, max - 1)}…`
}

/** Dispatcher dependencies (injected by the browser wiring; stubbed in tests). */
export interface NotificationDispatcherDeps {
  /** Read the current durable preferences at dispatch time. */
  settings: () => NotificationSettings
  /** Bound namespace translate. */
  t: (key: string) => string
  /**
   * Play one sound effect; `custom` carries the data URL resolved from
   * {@link customSoundOf}.
   */
  playSound: (sound: SoundId, customUrl?: string) => void
  /** Read one kind's custom sound data URL (undefined = use the built-in). */
  customSoundOf: (kind: NotificationType) => string | undefined
  /**
   * Show one system notification under the event kind's collapse tag; the
   * session id lets the click action navigate back to the event's session.
   */
  showBrowser: (title: string, body: string, tag: string, sessionId: SessionId) => boolean
  /** Whether one session is the one currently shown in the main view. */
  isCurrent: (sessionId: SessionId) => boolean
  /** Whether the document is hidden (background tab, minimized, or occluded). */
  isHidden: () => boolean
  /**
   * Whether the document has focus; false while another application is in
   * front. Optional — an absent reader counts as focused, the quiet side.
   */
  hasFocus?: () => boolean
  /**
   * Ask the host for an AI summary of a completed run's final reply, bounded
   * to `maxChars` characters. Optional: when absent or when the promise
   * resolves to undefined, an enabled AI summary falls back to the
   * title-only notification instead of blocking or echoing the full reply.
   */
  summarize?: (text: string, maxChars: number, title?: string) => Promise<string | undefined>
}

/**
 * Applies the durable preferences to one classified event. The session you
 * are reading stays quiet by default; `currentNotificationMode` widens that
 * (`unfocused` also alerts once another application is in front, `always`
 * alerts regardless). Every other session alerts whenever you are away from
 * it: the kind's effective sound plays when sound is enabled, and a system
 * notification shows when browser notifications are enabled.
 */
export class NotificationDispatcher {
  /** @param deps - injected readers and sinks. */
  constructor(private readonly deps: NotificationDispatcherDeps) {}

  /**
   * Dispatch one event.
   * @param event - the classified event.
   */
  dispatch(event: NotificationEvent): void {
    const settings = this.deps.settings()
    const type = settings.types[event.kind]
    if (!type.enabled) return
    const isCurrent = this.deps.isCurrent(event.sessionId)
    const mode = settings.currentNotificationMode
    // "Away" from the session you are reading: a backgrounded window counts
    // for every mode, another application in front only for 'unfocused', and
    // 'always' is never quiet. Focus is read only when the mode needs it.
    const away = this.deps.isHidden() || (mode === 'unfocused' && this.deps.hasFocus?.() === false)
    if (isCurrent && !away && mode !== 'always') return

    const title = this.deps.t(`notify.${event.kind}.title`)
    const template = this.deps.t(`notify.${event.kind}.body`)
    const detail = truncateDetail(event.detail)
    const base = template.replaceAll('{title}', event.title)
    if (settings.soundEnabled) {
      // The custom audio plays only when the kind's picker selects 自定义;
      // otherwise the selected built-in plays (a dormant custom file is inert).
      if (type.sound === 'custom') {
        const customUrl = this.deps.customSoundOf(event.kind)
        if (customUrl !== undefined) this.deps.playSound('custom', customUrl)
      } else if (type.sound !== 'none') {
        this.deps.playSound(type.sound)
      }
    }
    if (!settings.browserEnabled) return
    const tag = `${NOTIFICATION_TAG_PREFIX}:${event.kind}`
    if (event.kind !== 'completed') {
      this.deps.showBrowser(title, base.replaceAll('{detail}', detail), tag, event.sessionId)
      return
    }
    // AI summary off: keep the original behavior, appending the final reply
    // text on its own line (capped at 160 characters).
    if (!settings.aiSummaryEnabled) {
      this.deps.showBrowser(title, detail.length > 0 ? `${base}\n${detail}` : base, tag, event.sessionId)
      return
    }
    // AI summary on: a bare acknowledgement or "I'll reply later" promise has
    // no result to show, so keep the notification to the task title instead of
    // echoing filler. A substantive short reply is already concise and needs
    // no model call either.
    const compact = collapseWhitespace(event.detail)
    const maxChars = settings.aiSummaryMaxChars
    if (compact.length === 0 || isFillerReply(compact)) {
      this.deps.showBrowser(title, base, tag, event.sessionId)
      return
    }
    if (charLength(compact) <= maxChars) {
      this.deps.showBrowser(title, `${base}\n${compact}`, tag, event.sessionId)
      return
    }
    const summarize = this.deps.summarize
    if (summarize === undefined) {
      this.deps.showBrowser(title, base, tag, event.sessionId)
      return
    }
    // The sound already played above; the notification waits briefly for the
    // summary, then always shows (title-only when the model is unavailable).
    void summarize(event.detail, maxChars, event.title).then((summary) => {
      const normalized = summary === undefined ? '' : normalizeSummary(summary, maxChars)
      this.deps.showBrowser(title, normalized.length > 0 ? `${base}\n${normalized}` : base, tag, event.sessionId)
    }, (error: unknown) => {
      console.warn('[dsh-session-notification] AI completion summary failed', error)
      this.deps.showBrowser(title, base, tag, event.sessionId)
    })
  }
}
