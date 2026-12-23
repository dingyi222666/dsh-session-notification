/**
 * Host loader entry for the browser notification plugin.
 *
 * dsh 0.1.7-alpha.1 replaced the plugin-registered settings namespace
 * (`ctx.settings.register(ns, schema)`) with schema-derived configuration
 * forms over the profile patch document, and this plugin's preferences are
 * browser-local (localStorage), so the host half registers no settings: the
 * browser half runs on its own against the harness services. The exported
 * `NotificationSettingsSchema` stays available for a future host-config
 * adoption. The host-side jobs are the desktop window-raise route and the AI
 * completion-summary route, which a page cannot do itself (see
 * ./desktop-raise.ts and ./summary.ts).
 */
import type { Context } from '@deepseek-ai/cordis'
import { registerDesktopRaise } from './desktop-raise.ts'
import { registerSummaryRoute } from './summary.ts'

export { NOTIFICATIONS_NS, CURRENT_NOTIFICATION_MODES, AI_SUMMARY_MIN_CHARS, AI_SUMMARY_MAX_CHARS, AI_SUMMARY_DEFAULT_CHARS } from './settings.ts'
export type { CurrentNotificationMode, NotificationSettings, NotificationTypeSettings, NotificationType, SoundId } from './settings.ts'
export { DEFAULT_NOTIFICATION_SETTINGS, NOTIFICATION_TYPES, SOUND_IDS, resolveNotificationSettings } from './settings.ts'
export { NotificationSettingsSchema } from './schema.ts'

/**
 * Start the host half: the desktop window-raise route and the AI
 * completion-summary route. Settings stay browser-local.
 * @param ctx - Host context.
 */
export function apply(ctx: Context): void {
  registerDesktopRaise(ctx)
  registerSummaryRoute(ctx)
}
