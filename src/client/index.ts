import type { BoundActions } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import type { SessionSnapshot } from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-session-status/client'
import type { SessionStatusSnapshot } from '@deepseek-ai/dsh-client-ui-session-status/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import {
  SUMMARY_ROUTE,
  type CompletionSummaryRequest,
  type CompletionSummaryResponse,
} from '../routes.ts'
import {
  DEFAULT_NOTIFICATION_SETTINGS,
  normalizeAiSummaryMaxChars,
  type NotificationSettings,
  type NotificationType,
  type SoundId,
} from '../settings.ts'
import { createLocalSettingsScope } from './local-settings.ts'
import { createTabCoordinator } from './tab-coordinator.ts'
import { SoundPlayer } from './sounds.ts'
import {
  browserPermission,
  NOTIFICATION_TAG_PREFIX,
  requestBrowserPermission,
  showBrowserNotification,
} from './browser-notify.ts'
import { MAX_CUSTOM_AUDIO_BYTES, readCustomSound, readFileAsDataUrl, writeCustomSound } from './custom-audio.ts'
import {
  NotificationDispatcher,
  NotificationEngine,
  sessionDetailOf,
  type ChatSnapshotLike,
  type PendingFacts,
  type SessionDetail,
} from './notification-service.ts'
import { createNotificationsStore } from './settings-store.ts'
import {
  NotificationsSection,
  NotificationsSectionIcon,
  type NotificationsSectionInjected,
} from './NotificationsSection.tsx'
import { en, zh, type NotificationsKey } from './locales.ts'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    'notifications': NotificationsKey
  }
}

declare module '@deepseek-ai/dsh-api-session-controller/client' {
  interface SessionReferenceSourceMap {
    sessionNotification: unknown
  }
}

const NS = 'notifications'
const SETTLE_MS = 250
const SUMMARY_FETCH_TIMEOUT_MS = 8_000

export const inject = [
  'slots',
  'locale',
  'sessions',
  'uiConversation',
  'uiSession',
  'uiSession:sessionStatus',
  'uiWorkspace',
]

async function requestCompletionSummary(input: CompletionSummaryRequest): Promise<string | null> {
  if (typeof fetch !== 'function') return null
  const controller = new AbortController()
  const timer = setTimeout(() => { controller.abort() }, SUMMARY_FETCH_TIMEOUT_MS)
  try {
    const response = await fetch(SUMMARY_ROUTE, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input),
      signal: controller.signal,
    })
    if (!response.ok) return null
    const data = await response.json() as Partial<CompletionSummaryResponse>
    return typeof data.summary === 'string' && data.summary.trim().length > 0 ? data.summary.trim() : null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'dsh-session-notification: dictionaries')

  const scope = createLocalSettingsScope()
  const store = createNotificationsStore()
  let bound: BoundActions<typeof store> | undefined

  const currentSettings = (): NotificationSettings => {
    const snapshot = scope.getSnapshot()
    return snapshot.status === 'ready' && snapshot.value !== undefined
      ? snapshot.value
      : DEFAULT_NOTIFICATION_SETTINGS
  }

  ctx.effect(() => scope.subscribe(() => { bound?.adopt(scope.getSnapshot()) }), 'dsh-session-notification: scope adoption')

  const player = new SoundPlayer(() => currentSettings().volume)
  ctx.effect(() => () => player.dispose(), 'dsh-session-notification: sound player')

  const coordinator = createTabCoordinator()
  ctx.effect(() => () => coordinator.dispose(), 'dsh-session-notification: tab coordinator')

  const t = ctx.locale.bind(NS)
  const translate = (key: string): string => t(key as NotificationsKey)

  const playEffective = (sound: SoundId, customUrl?: string): void => {
    if (sound === 'custom' && customUrl !== undefined) player.playCustom(customUrl)
    else player.play(sound)
  }

  const dispatcher = new NotificationDispatcher({
    settings: currentSettings,
    t: translate,
    playSound: playEffective,
    customSoundOf: readCustomSound,
    showBrowser: (title, body, tag, sessionId) => showBrowserNotification(title, body, tag, () => {
      try {
        ctx.uiWorkspace.openSession(sessionId)
      } catch (error) {
        console.warn('[dsh-session-notification] could not open the notification session', sessionId, error)
      }
    }),
    isCurrent: (id) => (ctx.sessions.retainInfo(id).getSnapshot().retainedBy.mainView ?? 0) > 0,
    isHidden: () => (typeof document === 'undefined' ? false : document.visibilityState === 'hidden'),
    hasFocus: () => typeof document === 'undefined' || document.hasFocus(),
    summarize: requestCompletionSummary,
    locale: () => ctx.locale.getLocale().active,
  })

  const readDetail = (id: SessionId): SessionDetail | undefined => {
    const binding = ctx.sessions.binding(id)
    if (binding === undefined) return undefined
    try {
      const conversation = ctx.uiConversation.binding(binding) as unknown as {
        activate(target: string): void
        target(key: string): { getSnapshot(): unknown }
      }
      conversation.activate('chat')
      const chat = conversation.target('chat').getSnapshot() as ChatSnapshotLike | undefined
      const session = binding.session.getSnapshot() as unknown as SessionSnapshot
      return sessionDetailOf(session, chat)
    } catch {
      return undefined
    }
  }

  const engine = new NotificationEngine({
    detailOf: readDetail,
    detailWithin: async (id) => {
      const settings = currentSettings()
      if (!settings.browserEnabled && !settings.soundEnabled) return readDetail(id)
      if (!Object.values(settings.types).some(type => type.enabled)) return readDetail(id)
      try {
        return await ctx.sessions.using(
          id,
          { source: 'sessionNotification', facets: { conversation: true } },
          async () => readDetail(id),
        )
      } catch (error) {
        console.warn('[dsh-session-notification] could not load the notification session', id, error)
        return readDetail(id)
      }
    },
    titleOf: (id: SessionId) => ctx.sessions.list.getSnapshot().byId[id]?.displayTitle ?? id,
    hasUnfinishedWork: (id) => {
      const values = ctx.sessions.list.getSnapshot().projectionsBySession[id]?.values as {
        inbox?: { 'next-turn'?: readonly unknown[]; 'next-step'?: readonly unknown[] }
        goal?: { goal: { phase: string; maxGoalRounds: number }; roundsStarted: number } | null
      } | undefined
      const inbox = values?.inbox
      if ((inbox?.['next-turn']?.length ?? 0) > 0 || (inbox?.['next-step']?.length ?? 0) > 0) return true
      const goal = values?.goal
      return goal?.goal.phase === 'active' && goal.roundsStarted < goal.goal.maxGoalRounds
    },
    settle: () => new Promise(resolve => setTimeout(resolve, SETTLE_MS)),
    isSubagent: (id: SessionId) =>
      ctx.sessions.list.getSnapshot().byId[id]?.origin === 'subagent',
    hasRunningDescendants: (id: SessionId) => {
      const byId = ctx.sessions.list.getSnapshot().byId
      const seen = new Set<SessionId>([id])
      const queue: SessionId[] = [id]
      while (queue.length > 0) {
        const parent = queue.shift() as SessionId
        for (const summary of Object.values(byId)) {
          if (summary.parentId !== parent || seen.has(summary.id)) continue
          seen.add(summary.id)
          if (summary.origin !== 'subagent') continue
          if (summary.running) return true
          queue.push(summary.id)
        }
      }
      return false
    },
    emit: (event) => {
      void coordinator.claim(`${event.sessionId}:${event.kind}`).then((owned) => {
        if (owned) void dispatcher.dispatch(event)
      })
    },
  })

  engine.setNotificationMode(currentSettings().notificationMode)
  ctx.effect(() => scope.subscribe(() => {
    engine.setNotificationMode(currentSettings().notificationMode)
  }), 'dsh-session-notification: mode sync')

  ctx.effect(() => {
    const unsubscribe = ctx.sessions.list.subscribe(() => engine.observe(ctx.sessions.list.getSnapshot()))
    engine.seed(ctx.sessions.list.getSnapshot())
    return unsubscribe
  }, 'dsh-session-notification: session watch')

  const pendingFactsOf = (statuses: SessionStatusSnapshot): Map<SessionId, PendingFacts> => {
    const out = new Map<SessionId, PendingFacts>()
    for (const [id, status] of statuses) {
      const interaction = status.pendingInteraction
      if (interaction === undefined) continue
      const kind = interaction.kind === 'approval'
        ? 'approval' as const
        : (interaction.kind === 'question' || interaction.kind === 'plan-review')
          ? 'question' as const
          : undefined
      if (kind === undefined) continue
      const questions = (interaction as unknown as { questions?: readonly { question?: string }[] }).questions
      const tool = (interaction as unknown as { toolName?: string }).toolName
      const detail = questions?.[0]?.question ?? tool ?? ''
      out.set(id, { key: interaction.key, kind, detail })
    }
    return out
  }

  ctx.effect(() => ctx.uiSession.sessionStatus.subscribe(() => {
    engine.observePending(pendingFactsOf(ctx.uiSession.sessionStatus.getSnapshot()))
  }), 'dsh-session-notification: pending watch')

  const persist = (patch: Partial<NotificationSettings>): void => {
    const normalized: Partial<NotificationSettings> = { ...patch }
    if (normalized.volume !== undefined) {
      normalized.volume = Math.min(1, Math.max(0, normalized.volume))
    }
    if (normalized.aiSummaryMaxChars !== undefined) {
      normalized.aiSummaryMaxChars = normalizeAiSummaryMaxChars(normalized.aiSummaryMaxChars)
    }
    bound?.patchSettings(normalized)
    for (const [key, value] of Object.entries(normalized)) {
      if (value !== undefined) void scope.set(key, value)
    }
  }

  const persistType = (kind: NotificationType, patch: Partial<{ enabled: boolean; sound: SoundId }>): void => {
    const next = { ...currentSettings().types[kind], ...patch }
    bound?.setType(kind, patch)
    void scope.set('types', { ...currentSettings().types, [kind]: next })
  }

  const injected = (actions: BoundActions<typeof store>): NotificationsSectionInjected => {
    bound = actions
    bound.adopt(scope.getSnapshot())
    return {
      setBrowserEnabled: async (enabled) => {
        if (enabled) {
          let permission = browserPermission()
          if (permission === 'default') {
            permission = await requestBrowserPermission()
            bound?.setPermission(permission)
          }
          if (permission !== 'granted') return
        }
        persist({ browserEnabled: enabled })
      },
      updateSettings: persist,
      setType: persistType,
      testSound: playEffective,
      requestPermission: async () => {
        bound?.setPermission(await requestBrowserPermission())
      },
      testBrowserNotification: () => {
        showBrowserNotification(t('test.notification.title'), t('test.notification.body'), `${NOTIFICATION_TAG_PREFIX}:test`)
      },
      uploadCustomSound: async (kind, file) => {
        if (file.size > MAX_CUSTOM_AUDIO_BYTES) return
        const dataUrl = await readFileAsDataUrl(file)
        writeCustomSound(kind, dataUrl)
        bound?.setCustomSound(kind, dataUrl)
        persistType(kind, { sound: 'custom' })
      },
    }
  }

  ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section',
    id: 'notifications',
    order: 40,
    label: () => t('nav'),
    store,
    locale: NS,
    inject: injected,
  }, NotificationsSection))

  ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
    name: 'settings.section.icon',
    id: 'notifications',
  }, NotificationsSectionIcon))
}
