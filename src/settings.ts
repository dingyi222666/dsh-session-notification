export const NOTIFICATIONS_NS = 'dsh-session-notification'

export const NOTIFICATION_TYPES = ['completed', 'failed', 'question', 'permission'] as const
export type NotificationType = typeof NOTIFICATION_TYPES[number]

export const CURRENT_NOTIFICATION_MODES = ['hidden', 'unfocused', 'always'] as const
export type CurrentNotificationMode = typeof CURRENT_NOTIFICATION_MODES[number]

export const NOTIFICATION_MODES = ['all', 'main', 'main-wait'] as const
export type NotificationMode = typeof NOTIFICATION_MODES[number]

export const SOUND_IDS = ['chime', 'fault', 'pop', 'alert'] as const
export type SoundId = typeof SOUND_IDS[number] | 'none' | 'custom'

export const DEFAULT_AI_SUMMARY_MAX_CHARS = 15
export const MIN_AI_SUMMARY_MAX_CHARS = 5
export const MAX_AI_SUMMARY_MAX_CHARS = 60

export interface NotificationTypeSettings {
  enabled: boolean
  sound: SoundId
}

export interface NotificationSettings {
  browserEnabled: boolean
  currentNotificationMode: CurrentNotificationMode
  notificationMode: NotificationMode
  aiSummaryEnabled: boolean
  aiSummaryMaxChars: number
  soundEnabled: boolean
  volume: number
  types: Record<NotificationType, NotificationTypeSettings>
}

export const DEFAULT_SOUND: Record<NotificationType, SoundId> = Object.freeze({
  completed: 'chime',
  failed: 'fault',
  question: 'pop',
  permission: 'alert',
})

export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = Object.freeze({
  browserEnabled: false,
  currentNotificationMode: 'hidden',
  notificationMode: 'main-wait',
  aiSummaryEnabled: true,
  aiSummaryMaxChars: DEFAULT_AI_SUMMARY_MAX_CHARS,
  soundEnabled: true,
  volume: 1,
  types: Object.freeze({
    completed: Object.freeze({ enabled: true, sound: DEFAULT_SOUND.completed }),
    failed: Object.freeze({ enabled: true, sound: DEFAULT_SOUND.failed }),
    question: Object.freeze({ enabled: true, sound: DEFAULT_SOUND.question }),
    permission: Object.freeze({ enabled: true, sound: DEFAULT_SOUND.permission }),
  }),
})

export function isSoundId(value: unknown): value is SoundId {
  return value === 'none' || value === 'custom' || SOUND_IDS.some(sound => sound === value)
}

export function isCurrentNotificationMode(value: unknown): value is CurrentNotificationMode {
  return CURRENT_NOTIFICATION_MODES.some(mode => mode === value)
}

export function isNotificationMode(value: unknown): value is NotificationMode {
  return NOTIFICATION_MODES.some(mode => mode === value)
}

export function normalizeAiSummaryMaxChars(value: unknown): number {
  const num = typeof value === 'string' && value.trim().length > 0 ? Number(value) : value
  if (typeof num !== 'number' || !Number.isFinite(num)) return DEFAULT_AI_SUMMARY_MAX_CHARS
  return Math.min(MAX_AI_SUMMARY_MAX_CHARS, Math.max(MIN_AI_SUMMARY_MAX_CHARS, Math.round(num)))
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {}
}

export function resolveNotificationSettings(raw: unknown): NotificationSettings {
  const source = asRecord(raw)
  const rawTypes = asRecord(source.types)

  const typeConfig = (kind: NotificationType): NotificationTypeSettings => {
    const config = asRecord(rawTypes[kind])
    return {
      enabled: typeof config.enabled === 'boolean' ? config.enabled : true,
      sound: isSoundId(config.sound) ? config.sound : DEFAULT_SOUND[kind],
    }
  }

  const volume = typeof source.volume === 'number' && Number.isFinite(source.volume)
    ? Math.min(1, Math.max(0, source.volume))
    : DEFAULT_NOTIFICATION_SETTINGS.volume

  // Legacy boolean migrations for documents written before the enum modes existed.
  const currentNotificationMode: CurrentNotificationMode = isCurrentNotificationMode(source.currentNotificationMode)
    ? source.currentNotificationMode
    : source.notifyCurrent === true ? 'always' : DEFAULT_NOTIFICATION_SETTINGS.currentNotificationMode

  const notificationMode: NotificationMode = isNotificationMode(source.notificationMode)
    ? source.notificationMode
    : source.mainOnly === false
      ? 'all'
      : source.waitForSubagents === false ? 'main' : DEFAULT_NOTIFICATION_SETTINGS.notificationMode

  return {
    browserEnabled: typeof source.browserEnabled === 'boolean'
      ? source.browserEnabled : DEFAULT_NOTIFICATION_SETTINGS.browserEnabled,
    currentNotificationMode,
    notificationMode,
    aiSummaryEnabled: typeof source.aiSummaryEnabled === 'boolean'
      ? source.aiSummaryEnabled : DEFAULT_NOTIFICATION_SETTINGS.aiSummaryEnabled,
    aiSummaryMaxChars: normalizeAiSummaryMaxChars(source.aiSummaryMaxChars),
    soundEnabled: typeof source.soundEnabled === 'boolean'
      ? source.soundEnabled : DEFAULT_NOTIFICATION_SETTINGS.soundEnabled,
    volume,
    types: {
      completed: typeConfig('completed'),
      failed: typeConfig('failed'),
      question: typeConfig('question'),
      permission: typeConfig('permission'),
    },
  }
}
