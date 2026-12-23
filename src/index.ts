import type { Context } from '@deepseek-ai/cordis'
import { registerDesktopRaise } from './desktop-raise.ts'
import { registerCompletionSummary } from './summary.ts'

export {
  CURRENT_NOTIFICATION_MODES,
  DEFAULT_AI_SUMMARY_MAX_CHARS,
  DEFAULT_NOTIFICATION_SETTINGS,
  MAX_AI_SUMMARY_MAX_CHARS,
  MIN_AI_SUMMARY_MAX_CHARS,
  NOTIFICATION_MODES,
  NOTIFICATION_TYPES,
  NOTIFICATIONS_NS,
  SOUND_IDS,
  normalizeAiSummaryMaxChars,
  resolveNotificationSettings,
} from './settings.ts'
export type {
  CurrentNotificationMode,
  NotificationMode,
  NotificationSettings,
  NotificationType,
  NotificationTypeSettings,
  SoundId,
} from './settings.ts'

export function apply(ctx: Context): void {
  registerDesktopRaise(ctx)
  registerCompletionSummary(ctx)
}
