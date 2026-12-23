import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import type {
  PropsLocale, PropsRuntime, PropsStore,
} from '@deepseek-ai/dsh-client-ui-slots/client'
import {
  Button,
  IconAgentPresetOutlineRegular,
  IconCheckOutlineRegular,
  IconChevronDownOutlineRegular,
  IconQuestionOutlineRegular,
  IconSpeakerOutlineMedium,
  IconSpeakerOutlineRegular,
  IconWarningOutlineRegular,
  Input,
  Menu,
  Switch,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { NotificationsKey } from './locales.ts'
import {
  CURRENT_NOTIFICATION_MODES,
  MAX_AI_SUMMARY_MAX_CHARS,
  MIN_AI_SUMMARY_MAX_CHARS,
  NOTIFICATION_MODES,
  SOUND_IDS,
  normalizeAiSummaryMaxChars,
} from '../settings.ts'
import type {
  CurrentNotificationMode,
  NotificationMode,
  NotificationSettings,
  NotificationType,
  NotificationTypeSettings,
  SoundId,
} from '../settings.ts'
import type { createNotificationsStore } from './settings-store.ts'
import css from './NotificationsSection.module.css'

export interface NotificationsSectionInjected {
  setBrowserEnabled: (enabled: boolean) => Promise<void>
  updateSettings: (patch: Partial<NotificationSettings>) => void
  setType: (kind: NotificationType, patch: Partial<NotificationTypeSettings>) => void
  testSound: (sound: SoundId, customUrl?: string) => void
  requestPermission: () => Promise<void>
  testBrowserNotification: () => void
  uploadCustomSound: (kind: NotificationType, file: File) => Promise<void>
}

export type NotificationsSectionProps =
  PropsRuntime<'settings.section'>
  & PropsStore<ReturnType<typeof createNotificationsStore>>
  & PropsLocale<'notifications'>
  & NotificationsSectionInjected

const KIND_ROWS: readonly {
  kind: NotificationType
  Icon: typeof IconCheckOutlineRegular
  size?: number
  title: NotificationsKey
  desc: NotificationsKey
}[] = [
  { kind: 'completed', Icon: IconCheckOutlineRegular, title: 'type.completed.title', desc: 'type.completed.desc' },
  { kind: 'failed', Icon: IconWarningOutlineRegular, size: 14, title: 'type.failed.title', desc: 'type.failed.desc' },
  { kind: 'question', Icon: IconQuestionOutlineRegular, title: 'type.question.title', desc: 'type.question.desc' },
  { kind: 'permission', Icon: IconAgentPresetOutlineRegular, title: 'type.permission.title', desc: 'type.permission.desc' },
]

const SOUND_OPTIONS: readonly SoundId[] = [...SOUND_IDS, 'custom', 'none']

const SOUND_KEY: Record<SoundId, NotificationsKey> = {
  chime: 'sound.chime',
  fault: 'sound.fault',
  pop: 'sound.pop',
  alert: 'sound.alert',
  none: 'sound.none',
  custom: 'sound.custom',
}

const CURRENT_MODE_KEY: Record<CurrentNotificationMode, NotificationsKey> = {
  hidden: 'current.mode.hidden',
  unfocused: 'current.mode.unfocused',
  always: 'current.mode.always',
}

const MODE_KEY: Record<NotificationMode, NotificationsKey> = {
  all: 'mode.all',
  main: 'mode.main',
  'main-wait': 'mode.wait',
}

export function NotificationsSectionIcon({ size, active }: PropsRuntime<'settings.section.icon'>) {
  return active
    ? <IconSpeakerOutlineMedium size={size} aria-hidden="true" />
    : <IconSpeakerOutlineRegular size={size} aria-hidden="true" />
}

function VolumeSlider({ value, label, onChange }: {
  value: number
  label: string
  onChange: (volume: number) => void
}) {
  const trackRef = useRef<HTMLDivElement>(null)
  const [dragging, setDragging] = useState(false)

  const valueFromClientX = (clientX: number): number => {
    const rect = trackRef.current?.getBoundingClientRect()
    if (rect === undefined || rect.width === 0) return value
    const ratio = (clientX - rect.left) / rect.width
    return Math.min(1, Math.max(0, ratio))
  }
  const commit = (clientX: number): void => {
    onChange(Math.round(valueFromClientX(clientX) * 20) / 20)
  }
  const onPointerDown = (event: PointerEvent<HTMLDivElement>): void => {
    setDragging(true)
    event.currentTarget.setPointerCapture(event.pointerId)
    commit(event.clientX)
  }
  const onPointerMove = (event: PointerEvent<HTMLDivElement>): void => {
    if (dragging) commit(event.clientX)
  }
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const step = 0.05
    if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
      event.preventDefault()
      onChange(Math.min(1, value + step))
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
      event.preventDefault()
      onChange(Math.max(0, value - step))
    } else if (event.key === 'Home') {
      event.preventDefault()
      onChange(0)
    } else if (event.key === 'End') {
      event.preventDefault()
      onChange(1)
    }
  }
  const percent = Math.round(value * 100)
  return (
    <div className={css.volumeControl}>
      <div
        ref={trackRef}
        className={css.slider}
        role="slider"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        tabIndex={0}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={() => { setDragging(false) }}
        onPointerCancel={() => { setDragging(false) }}
        onKeyDown={onKeyDown}
      >
        <span className={css.sliderRail} aria-hidden="true" />
        <span className={css.sliderFill} style={{ width: `${percent}%` }} aria-hidden="true" />
        <span className={css.sliderThumb} style={{ left: `${percent}%` }} aria-hidden="true" />
      </div>
      <span className={css.volumeValue}>{percent}%</span>
    </div>
  )
}

function SummaryMaxCharsInput({ value, label, unit, onCommit }: {
  value: number
  label: string
  unit: string
  onCommit: (next: number) => void
}) {
  const [draft, setDraft] = useState(String(value))

  useEffect(() => {
    setDraft(String(value))
  }, [value])

  const commit = (): void => {
    const trimmed = draft.trim()
    if (trimmed.length === 0) {
      setDraft(String(value))
      return
    }
    const parsed = Number(trimmed)
    if (!Number.isFinite(parsed)) {
      setDraft(String(value))
      return
    }
    const normalized = normalizeAiSummaryMaxChars(parsed)
    setDraft(String(normalized))
    if (normalized !== value) onCommit(normalized)
  }

  return (
    <div className={css.maxCharsControl}>
      <Input
        className={css.maxCharsInput}
        type="number"
        inputMode="numeric"
        min={MIN_AI_SUMMARY_MAX_CHARS}
        max={MAX_AI_SUMMARY_MAX_CHARS}
        step={1}
        aria-label={label}
        value={draft}
        onChange={(event) => { setDraft(event.currentTarget.value) }}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            commit()
            event.currentTarget.blur()
          }
        }}
      />
      <span className={css.maxCharsUnit}>{unit}</span>
    </div>
  )
}

export function NotificationsSection({
  t, useStore, setBrowserEnabled, updateSettings, setType, testSound,
  requestPermission, testBrowserNotification, uploadCustomSound,
}: NotificationsSectionProps) {
  const { settings, permission, customSounds } = useStore(state => state)
  const deniedLabel = permission === 'denied' ? t('permission.denied') : undefined

  return (
    <div className={css.section}>
      <h3 className={css.title}>{t('section.title')}</h3>
      <p className={css.intro}>{t('section.intro')}</p>

      <ul className={css.rows}>
        <li className={css.row}>
          <div className={css.rowText}>
            <div className={css.rowTitle}>{t('browser.title')}</div>
            <div className={css.desc}>{t('browser.desc')}</div>
          </div>
          <div className={css.rowActions}>
            {permission === 'granted' && settings.browserEnabled && (
              <Button variant="outline" size="sm" onClick={testBrowserNotification}>
                {t('test.send')}
              </Button>
            )}
            {deniedLabel !== undefined && <span className={css.permissionState}>{deniedLabel}</span>}
            {permission === 'unsupported' && <span className={css.permissionState}>{t('permission.unsupported')}</span>}
            {permission === 'default' && (
              <Button variant="outline" size="sm" onClick={() => { void requestPermission() }}>
                {t('permission.request')}
              </Button>
            )}
            {settings.browserEnabled && permission !== 'granted' && (
              <span className={css.permissionState}>{t('permission.paused')}</span>
            )}
            <Switch
              checked={settings.browserEnabled}
              label={t('browser.title')}
              onChange={(next) => { void setBrowserEnabled(next) }}
            />
          </div>
        </li>

        <li className={css.row}>
          <div className={css.rowText}>
            <div className={css.rowTitle}>{t('current.title')}</div>
            <div className={css.desc}>{t('current.desc')}</div>
          </div>
          <div className={css.rowActions}>
            <SelectMenu
              t={t}
              label={t('current.title')}
              value={settings.currentNotificationMode}
              options={CURRENT_NOTIFICATION_MODES}
              labels={CURRENT_MODE_KEY}
              onSelect={(currentNotificationMode) => { updateSettings({ currentNotificationMode }) }}
            />
          </div>
        </li>

        <li className={css.row}>
          <div className={css.rowText}>
            <div className={css.rowTitle}>{t('mode.title')}</div>
            <div className={css.desc}>{t('mode.desc')}</div>
          </div>
          <div className={css.rowActions}>
            <SelectMenu
              t={t}
              label={t('mode.title')}
              value={settings.notificationMode}
              options={NOTIFICATION_MODES}
              labels={MODE_KEY}
              onSelect={(notificationMode) => { updateSettings({ notificationMode }) }}
            />
          </div>
        </li>

        <li className={css.row}>
          <div className={css.rowText}>
            <div className={css.rowTitle}>{t('aiSummary.title')}</div>
            <div className={css.desc}>{t('aiSummary.desc')}</div>
          </div>
          <div className={css.rowActions}>
            {settings.aiSummaryEnabled && (
              <SummaryMaxCharsInput
                value={settings.aiSummaryMaxChars}
                label={t('aiSummary.maxChars.label')}
                unit={t('aiSummary.maxChars.unit')}
                onCommit={(aiSummaryMaxChars) => { updateSettings({ aiSummaryMaxChars }) }}
              />
            )}
            <Switch
              checked={settings.aiSummaryEnabled}
              label={t('aiSummary.title')}
              onChange={(aiSummaryEnabled) => { updateSettings({ aiSummaryEnabled }) }}
            />
          </div>
        </li>

        <li className={css.row}>
          <div className={css.rowText}>
            <div className={css.rowTitle}>{t('sound.title')}</div>
            <div className={css.desc}>{t('sound.desc')}</div>
          </div>
          <div className={css.rowActions}>
            <Switch
              checked={settings.soundEnabled}
              label={t('sound.title')}
              onChange={(soundEnabled) => { updateSettings({ soundEnabled }) }}
            />
          </div>
        </li>

        <li className={css.row}>
          <div className={css.rowText}>
            <div className={css.rowTitle}>{t('volume.title')}</div>
            <div className={css.desc}>{t('volume.desc')}</div>
          </div>
          <div className={css.rowActions}>
            <VolumeSlider
              value={settings.volume}
              label={t('volume.title')}
              onChange={(volume) => { updateSettings({ volume }) }}
            />
          </div>
        </li>

        {KIND_ROWS.map(({ kind, Icon, size, title, desc }) => (
          <TypeRow
            key={kind}
            Icon={Icon}
            iconSize={size}
            title={t(title)}
            desc={t(desc)}
            type={settings.types[kind]}
            customUrl={customSounds[kind]}
            t={t}
            onTypeChange={(patch) => { setType(kind, patch) }}
            onTest={() => {
              const customUrl = customSounds[kind]
              if (settings.types[kind].sound === 'custom' && customUrl !== undefined && customUrl.length > 0) {
                testSound('custom', customUrl)
              } else if (settings.types[kind].sound !== 'none') {
                testSound(settings.types[kind].sound)
              }
            }}
            onUpload={(file) => { void uploadCustomSound(kind, file) }}
          />
        ))}
      </ul>
    </div>
  )
}

function TypeRow({ Icon, iconSize, title, desc, type, customUrl, t, onTypeChange, onTest, onUpload }: {
  Icon: typeof IconCheckOutlineRegular
  iconSize?: number
  title: string
  desc: string
  type: NotificationTypeSettings
  customUrl: string | undefined
  t: (key: NotificationsKey) => string
  onTypeChange: (patch: Partial<NotificationTypeSettings>) => void
  onTest: () => void
  onUpload: (file: File) => void
}) {
  const fileRef = useRef<HTMLInputElement>(null)
  const hasCustom = customUrl !== undefined && customUrl.length > 0
  const customSelected = type.sound === 'custom'
  const audible = (customSelected && hasCustom) || (type.sound !== 'none' && type.sound !== 'custom')

  const handleSoundSelect = (sound: SoundId): void => {
    if (sound === 'custom' && !hasCustom) {
      fileRef.current?.click()
      return
    }
    onTypeChange({ sound })
  }

  return (
    <li className={css.row}>
      <Icon className={css.rowIcon} size={iconSize} aria-hidden="true" />
      <div className={css.rowText}>
        <div className={css.rowTitle}>{title}</div>
        <div className={css.desc}>{desc}</div>
      </div>
      <div className={css.rowActions}>
        {customSelected && hasCustom && (
          <Button variant="outline" size="sm" onClick={() => { fileRef.current?.click() }}>
            {t('custom.replace')}
          </Button>
        )}
        {audible && (
          <Button variant="outline" size="sm" onClick={onTest}>
            {t('test.play')}
          </Button>
        )}
        <SelectMenu
          t={t}
          label={t('sound.title')}
          value={type.sound}
          options={SOUND_OPTIONS}
          labels={SOUND_KEY}
          onSelect={handleSoundSelect}
        />
        <Switch
          checked={type.enabled}
          label={title}
          onChange={(enabled) => { onTypeChange({ enabled }) }}
        />
      </div>
      <input
        ref={fileRef}
        className={css.fileInput}
        type="file"
        accept="audio/*"
        aria-label={t('sound.custom')}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0]
          if (file !== undefined) onUpload(file)
          event.currentTarget.value = ''
        }}
      />
    </li>
  )
}

function SelectMenu<Mode extends string>({ t, label, value, options, labels, onSelect }: {
  t: (key: NotificationsKey) => string
  label: string
  value: Mode
  options: readonly Mode[]
  labels: Record<Mode, NotificationsKey>
  onSelect: (mode: Mode) => void
}) {
  const [open, setOpen] = useState(false)
  return (
    <Menu
      open={open}
      onClose={() => { setOpen(false) }}
      items={options.map(option => ({ id: option, label: t(labels[option]) }))}
      selectedId={value}
      onSelect={(id) => {
        setOpen(false)
        onSelect(id as Mode)
      }}
      align="end"
      portal
      anchor={(
        <button
          type="button"
          className={css.selector}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label={label}
          onClick={() => { setOpen(current => !current) }}
        >
          {t(labels[value])}
          <IconChevronDownOutlineRegular className={css.chevron} />
        </button>
      )}
    />
  )
}
