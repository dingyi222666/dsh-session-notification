import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SessionListState, SessionSnapshot } from '@deepseek-ai/dsh-api-session-controller/client'
import type { AssistantBlock, TurnErrorNode } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { CompletionSummaryRequest } from '../routes.ts'
import type { NotificationMode, NotificationSettings, NotificationType, SoundId } from '../settings.ts'
import { NOTIFICATION_TAG_PREFIX } from './browser-notify.ts'

interface ChatViewNode {
  kind: string
  data: unknown
}

export interface ChatSnapshotLike {
  nodes: { values(): IterableIterator<ChatViewNode> }
}

export interface PendingFacts {
  key: string
  kind: 'question' | 'approval'
  detail: string
}

export interface SessionDetail {
  maxTurnErrorSeq: number
  failureMessage: string | null
  lastAgentError: string | null
  finalText: string
  lastUserText?: string
}

export interface NotificationEvent {
  kind: NotificationType
  sessionId: SessionId
  title: string
  detail: string
}

export interface NotificationEnginePorts {
  detailOf: (sessionId: SessionId) => SessionDetail | undefined
  detailWithin?: (sessionId: SessionId) => Promise<SessionDetail | undefined>
  titleOf: (sessionId: SessionId) => string
  settle: () => Promise<void>
  isSubagent: (sessionId: SessionId) => boolean
  hasRunningDescendants: (sessionId: SessionId) => boolean
  hasUnfinishedWork?: (sessionId: SessionId) => boolean
  emit: (event: NotificationEvent) => void
}

interface RunState {
  baselineErrorSeq: number
  baselineAgentError: string | null
}

interface HeldCompletion {
  title: string
  detail: string
}

export class NotificationEngine {
  private readonly prevRunning = new Map<SessionId, boolean>()
  private readonly runs = new Map<SessionId, RunState>()
  private readonly settling = new Set<SessionId>()
  private readonly pendingKeys = new Map<SessionId, string>()
  private readonly heldCompletions = new Map<SessionId, HeldCompletion>()
  private mode: NotificationMode = 'main-wait'

  constructor(private readonly ports: NotificationEnginePorts) {}

  setNotificationMode(mode: NotificationMode): void {
    const previous = this.mode
    this.mode = mode
    if (mode !== 'all') this.forgetSubagents()
    if (previous === 'main-wait' && mode !== 'main-wait') this.releaseHeld()
  }

  private releaseHeld(): void {
    for (const [id, held] of [...this.heldCompletions]) {
      if (this.ports.hasUnfinishedWork?.(id) === true) {
        this.heldCompletions.delete(id)
        continue
      }
      if (this.waitsFor(id)) continue
      this.heldCompletions.delete(id)
      this.ports.emit({ kind: 'completed', sessionId: id, title: held.title, detail: held.detail })
    }
  }

  private silenced(id: SessionId): boolean {
    return this.mode !== 'all' && this.ports.isSubagent(id)
  }

  private waitsFor(id: SessionId): boolean {
    return this.mode === 'main-wait' && this.ports.hasRunningDescendants(id)
  }

  private forgetSubagents(): void {
    for (const id of new Set([...this.prevRunning.keys(), ...this.runs.keys(), ...this.pendingKeys.keys()])) {
      if (!this.ports.isSubagent(id)) continue
      this.prevRunning.delete(id)
      this.runs.delete(id)
      this.pendingKeys.delete(id)
    }
  }

  observe(sessions: SessionListState): void {
    const seen = new Set<SessionId>()
    for (const summary of Object.values(sessions.byId)) {
      const id = summary.id
      seen.add(id)
      if (this.silenced(id)) {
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
    this.releaseHeld()
  }

  seed(sessions: SessionListState): void {
    for (const summary of Object.values(sessions.byId)) {
      const id = summary.id
      if (this.silenced(id)) continue
      this.prevRunning.set(id, summary.running)
      if (summary.running) this.armRun(id)
    }
  }

  observePending(pending: ReadonlyMap<SessionId, PendingFacts>): void {
    for (const [id, facts] of pending) {
      if (this.silenced(id)) {
        this.pendingKeys.delete(id)
        continue
      }
      if (this.pendingKeys.get(id) !== facts.key) {
        this.ports.emit({
          kind: facts.kind === 'approval' ? 'permission' : 'question',
          sessionId: id,
          title: this.ports.titleOf(id),
          detail: facts.detail,
        })
      }
      this.pendingKeys.set(id, facts.key)
    }
    for (const id of this.pendingKeys.keys()) {
      if (!pending.has(id)) this.pendingKeys.delete(id)
    }
  }

  private armRun(id: SessionId): void {
    this.heldCompletions.delete(id)
    const detail = this.ports.detailOf(id)
    this.runs.set(id, {
      baselineErrorSeq: detail?.maxTurnErrorSeq ?? 0,
      baselineAgentError: detail?.lastAgentError ?? null,
    })
  }

  private async settleRun(id: SessionId): Promise<void> {
    const run = this.runs.get(id)
    if (run === undefined || this.settling.has(id)) return
    this.runs.delete(id)
    this.settling.add(id)
    try {
      await this.ports.settle()
      if (this.runs.has(id)) return
      if (this.silenced(id)) {
        this.prevRunning.delete(id)
        return
      }
      let detail: SessionDetail | undefined
      try {
        detail = this.ports.detailWithin === undefined
          ? this.ports.detailOf(id)
          : await this.ports.detailWithin(id)
      } catch {
        detail = this.ports.detailOf(id)
      }
      // `lastAgentError` is sticky across retries, so only treat it as a failure when no answer landed.
      const failed = detail !== undefined && (
        detail.maxTurnErrorSeq > run.baselineErrorSeq
        || (detail.finalText === '' && detail.lastAgentError !== null && detail.lastAgentError !== run.baselineAgentError)
      )
      const message = failed
        ? (detail?.failureMessage ?? detail?.lastAgentError ?? '')
        : (detail?.finalText ?? '')
      const title = this.label(id, detail)
      if (failed) {
        this.heldCompletions.delete(id)
        this.ports.emit({ kind: 'failed', sessionId: id, title, detail: message })
        return
      }
      if (this.ports.hasUnfinishedWork?.(id) === true) return
      if (this.waitsFor(id)) {
        this.heldCompletions.set(id, { title, detail: message })
        return
      }
      this.ports.emit({ kind: 'completed', sessionId: id, title, detail: message })
    } finally {
      this.settling.delete(id)
    }
  }

  private label(id: SessionId, detail: SessionDetail | undefined): string {
    const text = truncateTitle(detail?.lastUserText ?? '')
    return text.length > 0 ? text : this.ports.titleOf(id)
  }
}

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
        const data = node.data as { content: readonly { type: string; text?: string }[]; source?: { kind?: string } }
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

export function truncateTitle(text: string, max = 60): string {
  const collapsed = text.replace(/\s+/g, ' ').trim()
  return collapsed.length <= max ? collapsed : `${collapsed.slice(0, max - 1)}…`
}

export function truncateDetail(text: string, max = 160): string {
  const collapsed = text.replace(/\s+/g, ' ').trim()
  return collapsed.length <= max ? collapsed : `${collapsed.slice(0, max - 1)}…`
}

export interface NotificationDispatcherDeps {
  settings: () => NotificationSettings
  t: (key: string) => string
  playSound: (sound: SoundId, customUrl?: string) => void
  customSoundOf: (kind: NotificationType) => string | undefined
  showBrowser: (title: string, body: string, tag: string, sessionId: SessionId) => boolean
  isCurrent: (sessionId: SessionId) => boolean
  isHidden: () => boolean
  hasFocus?: () => boolean
  summarize?: (input: CompletionSummaryRequest) => Promise<string | null>
  locale?: () => string | undefined
}

export class NotificationDispatcher {
  constructor(private readonly deps: NotificationDispatcherDeps) {}

  dispatch(event: NotificationEvent): void | Promise<void> {
    const settings = this.deps.settings()
    const type = settings.types[event.kind]
    if (!type.enabled) return

    const isCurrent = this.deps.isCurrent(event.sessionId)
    const mode = settings.currentNotificationMode
    const away = this.deps.isHidden() || (mode === 'unfocused' && this.deps.hasFocus?.() === false)
    if (isCurrent && !away && mode !== 'always') return

    if (settings.soundEnabled) {
      if (type.sound === 'custom') {
        const customUrl = this.deps.customSoundOf(event.kind)
        if (customUrl !== undefined) this.deps.playSound('custom', customUrl)
      } else if (type.sound !== 'none') {
        this.deps.playSound(type.sound)
      }
    }

    if (!settings.browserEnabled) return

    const title = this.deps.t(`notify.${event.kind}.title`)
    const tag = `${NOTIFICATION_TAG_PREFIX}:${event.kind}`
    const show = (detail: string): void => {
      const clean = detail.trim()
      const template = this.deps.t(clean.length > 0 ? 'notify.body.withDetail' : 'notify.body')
      const body = template.replaceAll('{title}', event.title).replaceAll('{detail}', clean)
      this.deps.showBrowser(title, body, tag, event.sessionId)
    }

    const rawDetail = event.detail.trim()
    const summarize = this.deps.summarize
    if (event.kind === 'completed' && settings.aiSummaryEnabled && rawDetail.length > 0 && summarize !== undefined) {
      const locale = this.deps.locale?.()
      return summarize({
        title: event.title,
        detail: rawDetail,
        maxChars: settings.aiSummaryMaxChars,
        ...(locale === undefined ? {} : { locale }),
      }).then(
        summary => { show(summary && summary.trim().length > 0 ? summary : truncateDetail(rawDetail)) },
        () => { show(truncateDetail(rawDetail)) },
      )
    }

    show(truncateDetail(rawDetail))
  }
}
