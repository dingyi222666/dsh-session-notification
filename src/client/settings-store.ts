import { defineStore, type EngineStoreHandle } from '@deepseek-ai/dsh-client-store'
import type { ConfigFormSnapshot } from '@deepseek-ai/dsh-client-ui-settings/client'
import {
  DEFAULT_NOTIFICATION_SETTINGS,
  type NotificationSettings, type NotificationType, type NotificationTypeSettings,
} from '../settings.ts'
import { browserPermission, type BrowserPermission } from './browser-notify.ts'
import { readCustomSounds, withCustomSound, type CustomSounds } from './custom-audio.ts'

export interface NotificationsState {
  status: 'loading' | 'ready' | 'unavailable'
  writable: boolean
  settings: NotificationSettings
  permission: BrowserPermission
  customSounds: CustomSounds
}

type NotificationsActions = {
  adopt: (draft: NotificationsState, snapshot: ConfigFormSnapshot<NotificationSettings>) => void
  patchSettings: (draft: NotificationsState, patch: Partial<NotificationSettings>) => void
  setType: (draft: NotificationsState, kind: NotificationType, patch: Partial<NotificationTypeSettings>) => void
  setPermission: (draft: NotificationsState, permission: BrowserPermission) => void
  setCustomSound: (draft: NotificationsState, kind: NotificationType, dataUrl: string | null) => void
}

export function createNotificationsStore(): EngineStoreHandle<NotificationsState, NotificationsActions> {
  return defineStore({
    init: (): NotificationsState => ({
      status: 'loading',
      writable: false,
      settings: DEFAULT_NOTIFICATION_SETTINGS,
      permission: browserPermission(),
      customSounds: readCustomSounds(),
    }),
    actions: {
      adopt: (draft, snapshot) => {
        draft.status = snapshot.status
        draft.writable = snapshot.writable
        if (snapshot.status === 'ready' && snapshot.value !== undefined) {
          draft.settings = snapshot.value
        }
      },
      patchSettings: (draft, patch) => {
        draft.settings = { ...draft.settings, ...patch }
      },
      setType: (draft, kind, patch) => {
        draft.settings = {
          ...draft.settings,
          types: { ...draft.settings.types, [kind]: { ...draft.settings.types[kind], ...patch } },
        }
      },
      setPermission: (draft, permission) => {
        draft.permission = permission
      },
      setCustomSound: (draft, kind, dataUrl) => {
        draft.customSounds = withCustomSound(draft.customSounds, kind, dataUrl)
      },
    },
  })
}
