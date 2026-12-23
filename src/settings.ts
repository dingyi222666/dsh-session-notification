/**
 * Durable notification preferences shared by the Host schema and the browser
 * scope. This module is deliberately free of schemastery so the browser half
 * and the test suite can import it without a Host dependency; the schemastery
 * wire schema lives in `schema.ts` (Host half only).
 */

/** Settings namespace owned by the notification plugin. */
export const NOTIFICATIONS_NS = 'dsh-session-notification'

/** The four notification kinds the plugin can raise. */
export const NOTIFICATION_TYPES = ['completed', 'failed', 'question', 'permission'] as const

/** One selectable notification kind. */
export type NotificationType = typeof NOTIFICATION_TYPES[number]

/**
 * When the currently active (viewed) session alerts:
 * - `hidden`: only when the tab is backgrounded or the window minimized (default);
 * - `unfocused`: also alerts when focus switches to another application (even if still on screen);
 * - `always`: always alerts, even while actively viewing the foreground session.
 */
export const CURRENT_NOTIFICATION_MODES = ['hidden', 'unfocused', 'always'] as const

/** One current-session notification mode. */
export type CurrentNotificationMode = typeof CURRENT_NOTIFICATION_MODES[number]

/**
 * Which sessions alert, and whether a main session waits for its subagents:
 * - `all`: every session alerts, including subagents;
 * - `main`: only the main session alerts, as soon as it goes idle;
 * - `main-wait`: only the main session alerts, held until every subagent it
 *   spawned has finished (the fan-out, not a pause between waves).
 */
export const NOTIFICATION_MODES = ['all', 'main', 'main-wait'] as const

/** One notification-scope mode. */
export type NotificationMode = typeof NOTIFICATION_MODES[number]

/** Bounds for the AI completion-summary length, in characters. */
export const AI_SUMMARY_MIN_CHARS = 5
export const AI_SUMMARY_MAX_CHARS = 60
/** Default maximum number of characters in an AI completion summary. */
export const AI_SUMMARY_DEFAULT_CHARS = 15

/**
 * The four built-in sound effects. Each notification kind defaults to one of
 * them and can be reassigned to any other (or to `none`).
 */
export const SOUND_IDS = ['chime', 'fault', 'pop', 'alert'] as const

/** A selectable sound effect; `none` mutes the kind, `custom` plays the
 *  kind's uploaded audio (resolved at dispatch time, never persisted). */
export type SoundId = typeof SOUND_IDS[number] | 'none' | 'custom'

/** Per-kind preference: whether the kind notifies and which sound it plays. */
export interface NotificationTypeSettings {
  /** Whether this kind raises notifications at all. */
  enabled: boolean
  /** Sound played for this kind; `none` plays nothing. */
  sound: SoundId
}

/** Durable notification preferences. */
export interface NotificationSettings {
  /** Master switch for browser (OS-level) notifications. */
  browserEnabled: boolean
  /** When events from the session you are currently reading also alert. */
  currentNotificationMode: CurrentNotificationMode
  /** Which sessions alert and whether the main session waits for subagents. */
  notificationMode: NotificationMode
  /** Whether a completed run's notification carries an AI summary of the final reply. */
  aiSummaryEnabled: boolean
  /** Maximum characters in that AI summary (AI_SUMMARY_MIN_CHARS..AI_SUMMARY_MAX_CHARS). */
  aiSummaryMaxChars: number
  /** Master switch for sound playback. */
  soundEnabled: boolean
  /** Master playback volume in [0, 1] (0–100%). It scales the signal after
   *  the loudness boost and limiter, so it is the whole output level: 100% is
   *  as loud as the chain plays cleanly. */
  volume: number
  /** Per-kind preferences. */
  types: Record<NotificationType, NotificationTypeSettings>
}

/** Default preferences applied when the user document holds no override. */
export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = Object.freeze({
  // Browser notifications default OFF: showing them requires the user to
  // grant the browser permission first (the settings toggle does that).
  browserEnabled: false,
  // The session you are reading stays quiet by default unless hidden or minimized.
  currentNotificationMode: 'hidden',
  // Main session only, after its subagents: a fan-out of parallel subagents
  // would otherwise alert once per subagent, and a pause between waves is not
  // a finished run.
  notificationMode: 'main-wait',
  // AI summary is on by default; users who prefer the full final reply can
  // turn it off and get the original (160-character-capped) behavior back.
  aiSummaryEnabled: true,
  aiSummaryMaxChars: AI_SUMMARY_DEFAULT_CHARS,
  soundEnabled: true,
  // The full clean level of the chain: the limiter used to pin every setting
  // above ~50% to this same output, so 1 keeps the loudness users had while the
  // slider gains real authority downward.
  volume: 1,
  types: Object.freeze({
    completed: Object.freeze({ enabled: true, sound: 'chime' }),
    failed: Object.freeze({ enabled: true, sound: 'fault' }),
    question: Object.freeze({ enabled: true, sound: 'pop' }),
    permission: Object.freeze({ enabled: true, sound: 'alert' }),
  }),
})

/** Default sound per notification kind (the "default four sound effects"). */
export const DEFAULT_SOUND: Record<NotificationType, SoundId> = Object.freeze({
  completed: 'chime',
  failed: 'fault',
  question: 'pop',
  permission: 'alert',
})

/**
 * Narrow one candidate to a sound id.
 * @param value - value crossing the settings or wire boundary.
 * @returns whether the value is a selectable sound id.
 */
export function isSoundId(value: unknown): value is SoundId {
  return value === 'none' || value === 'custom' || SOUND_IDS.some(sound => sound === value)
}

/**
 * Narrow one candidate to a current-session notification mode.
 * @param value - value crossing the settings or wire boundary.
 * @returns whether the value is a selectable current-session notification mode.
 */
export function isCurrentNotificationMode(value: unknown): value is CurrentNotificationMode {
  return CURRENT_NOTIFICATION_MODES.some(mode => mode === value)
}

/**
 * Narrow one candidate to a notification mode.
 * @param value - value crossing the settings or wire boundary.
 * @returns whether the value is a selectable notification mode.
 */
export function isNotificationMode(value: unknown): value is NotificationMode {
  return NOTIFICATION_MODES.some(mode => mode === value)
}

/**
 * Merge an unknown wire section over the defaults, dropping malformed fields
 * so a hand-edited user document degrades to the default rather than to a
 * broken player configuration.
 * @param raw - the raw user-layer section (or undefined when absent).
 * @returns a complete, valid settings object.
 */
export function resolveNotificationSettings(raw: unknown): NotificationSettings {
  const source = typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? raw as Record<string, unknown> : {}
  const typeConfig = (kind: NotificationType): NotificationTypeSettings => {
    const entry = source.types
    const own = typeof entry === 'object' && entry !== null && !Array.isArray(entry)
      ? (entry as Record<string, unknown>)[kind] : undefined
    const config = typeof own === 'object' && own !== null && !Array.isArray(own)
      ? own as Record<string, unknown> : {}
    return {
      enabled: typeof config.enabled === 'boolean' ? config.enabled : true,
      sound: isSoundId(config.sound) ? config.sound : DEFAULT_SOUND[kind],
    }
  }
  const volume = typeof source.volume === 'number' && Number.isFinite(source.volume)
    ? Math.min(1, Math.max(0, source.volume)) : DEFAULT_NOTIFICATION_SETTINGS.volume
  const aiSummaryMaxChars = typeof source.aiSummaryMaxChars === 'number'
    && Number.isInteger(source.aiSummaryMaxChars)
    && source.aiSummaryMaxChars >= AI_SUMMARY_MIN_CHARS
    && source.aiSummaryMaxChars <= AI_SUMMARY_MAX_CHARS
    ? source.aiSummaryMaxChars : DEFAULT_NOTIFICATION_SETTINGS.aiSummaryMaxChars
  // The current-session mode supersedes the legacy boolean notifyCurrent.
  const currentMode = (): CurrentNotificationMode => isCurrentNotificationMode(source.currentNotificationMode)
    ? source.currentNotificationMode
    : source.notifyCurrent === true ? 'always' : DEFAULT_NOTIFICATION_SETTINGS.currentNotificationMode
  // The mode supersedes the two legacy booleans; stored documents written
  // before the merge still resolve onto the matching mode.
  const mode = (): NotificationMode => {
    if (isNotificationMode(source.notificationMode)) return source.notificationMode
    if (source.mainOnly === false) return 'all'
    if (source.waitForSubagents === false) return 'main'
    return DEFAULT_NOTIFICATION_SETTINGS.notificationMode
  }
  return {
    browserEnabled: typeof source.browserEnabled === 'boolean'
      ? source.browserEnabled : DEFAULT_NOTIFICATION_SETTINGS.browserEnabled,
    currentNotificationMode: currentMode(),
    notificationMode: mode(),
    aiSummaryEnabled: typeof source.aiSummaryEnabled === 'boolean'
      ? source.aiSummaryEnabled : DEFAULT_NOTIFICATION_SETTINGS.aiSummaryEnabled,
    aiSummaryMaxChars,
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
