/**
 * Host loader entry for the browser notification plugin.
 *
 * dsh 0.1.7-alpha.1 replaced the plugin-registered settings namespace
 * (`ctx.settings.register(ns, schema)`) with schema-derived configuration
 * forms over the profile patch document, and this plugin's preferences are
 * browser-local (localStorage), so the host half registers no settings: the
 * browser half runs on its own against the harness services. The exported
 * `NotificationSettingsSchema` stays available for a future host-config
 * adoption. The one host-side job is the desktop window-raise route, which a
 * page cannot do itself (see ./desktop-raise.ts).
 */
import type { Context } from '@deepseek-ai/cordis'
import { registerDesktopRaise } from './desktop-raise.ts'

export { NOTIFICATIONS_NS, CURRENT_NOTIFICATION_MODES } from './settings.ts'
export type { CurrentNotificationMode, NotificationSettings, NotificationTypeSettings, NotificationType, SoundId } from './settings.ts'
export { DEFAULT_NOTIFICATION_SETTINGS, NOTIFICATION_TYPES, SOUND_IDS, resolveNotificationSettings } from './settings.ts'
export { NotificationSettingsSchema } from './schema.ts'

/**
 * Start the host half: only the desktop window-raise route. Settings stay
 * browser-local, so nothing else runs host-side.
 * @param ctx - Host context.
 */
export function apply(ctx: Context): void {
  registerDesktopRaise(ctx)
}
