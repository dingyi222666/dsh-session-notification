// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { NotificationsSection, type NotificationsSectionProps } from '../src/client/NotificationsSection.tsx'
import { zh } from '../src/client/locales.ts'
import { DEFAULT_NOTIFICATION_SETTINGS, MAX_AI_SUMMARY_MAX_CHARS, MIN_AI_SUMMARY_MAX_CHARS } from '../src/settings.ts'
import type { NotificationsState } from '../src/client/settings-store.ts'

afterEach(() => { cleanup() })

const t = (key: string): string => (zh as Record<string, string>)[key] ?? String(key)

function stateOf(overrides: Partial<NotificationsState> = {}): NotificationsState {
  return {
    status: 'ready',
    writable: true,
    settings: structuredClone(DEFAULT_NOTIFICATION_SETTINGS),
    permission: 'default',
    customSounds: {},
    ...overrides,
  }
}

function renderSection(state: NotificationsState, callbacks: Partial<NotificationsSectionProps> = {}) {
  const props = {
    t: t as unknown as NotificationsSectionProps['t'],
    useStore: (() => state) as unknown as NotificationsSectionProps['useStore'],
    setBrowserEnabled: vi.fn(async () => {}),
    updateSettings: vi.fn(),
    setType: vi.fn(),
    testSound: vi.fn(),
    requestPermission: vi.fn(async () => {}),
    testBrowserNotification: vi.fn(),
    uploadCustomSound: vi.fn(async () => {}),
    close: vi.fn(),
    ...callbacks,
  } as unknown as NotificationsSectionProps
  render(<NotificationsSection {...props} />)
  return props as unknown as {
    setBrowserEnabled: ReturnType<typeof vi.fn>
    updateSettings: ReturnType<typeof vi.fn>
    setType: ReturnType<typeof vi.fn>
    testSound: ReturnType<typeof vi.fn>
    requestPermission: ReturnType<typeof vi.fn>
    testBrowserNotification: ReturnType<typeof vi.fn>
    uploadCustomSound: ReturnType<typeof vi.fn>
  }
}

describe('NotificationsSection', () => {
  it('renders the section title, intro, and the four kind rows', () => {
    renderSection(stateOf())
    expect(screen.getByText(zh['section.title'])).toBeTruthy()
    expect(screen.getByText(zh['section.intro'])).toBeTruthy()
    expect(screen.getByText(zh['type.completed.title'])).toBeTruthy()
    expect(screen.getByText(zh['type.failed.title'])).toBeTruthy()
    expect(screen.getByText(zh['type.question.title'])).toBeTruthy()
    expect(screen.getByText(zh['type.permission.title'])).toBeTruthy()
  })

  it('renders seven switches: browser, AI summary, sound, and one per kind', () => {
    renderSection(stateOf())
    expect(screen.getAllByRole('switch')).toHaveLength(7)
  })

  it('picks a current-session alert mode from the official menu', () => {
    const callbacks = renderSection(stateOf())
    fireEvent.click(screen.getByLabelText(zh['current.title']))
    fireEvent.click(screen.getByTestId('menu-item-unfocused'))
    expect(callbacks.updateSettings).toHaveBeenCalledWith({ currentNotificationMode: 'unfocused' })
  })

  it('picks a notification mode from the official menu', () => {
    const callbacks = renderSection(stateOf())
    fireEvent.click(screen.getByLabelText(zh['mode.title']))
    fireEvent.click(screen.getByTestId('menu-item-all'))
    expect(callbacks.updateSettings).toHaveBeenCalledWith({ notificationMode: 'all' })
  })

  it('toggles AI completion summary and shows/commits its length limit', () => {
    const callbacks = renderSection(stateOf())
    const toggle = screen.getByRole('switch', { name: zh['aiSummary.title'] })
    fireEvent.click(toggle)
    expect(callbacks.updateSettings).toHaveBeenCalledWith({ aiSummaryEnabled: false })

    const input = screen.getByLabelText(zh['aiSummary.maxChars.label']) as HTMLInputElement
    expect(input.value).toBe(String(DEFAULT_NOTIFICATION_SETTINGS.aiSummaryMaxChars))

    fireEvent.change(input, { target: { value: '24' } })
    fireEvent.blur(input)
    expect(callbacks.updateSettings).toHaveBeenCalledWith({ aiSummaryMaxChars: 24 })

    fireEvent.change(input, { target: { value: '999' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(callbacks.updateSettings).toHaveBeenCalledWith({ aiSummaryMaxChars: MAX_AI_SUMMARY_MAX_CHARS })

    fireEvent.change(input, { target: { value: '1' } })
    fireEvent.blur(input)
    expect(callbacks.updateSettings).toHaveBeenCalledWith({ aiSummaryMaxChars: MIN_AI_SUMMARY_MAX_CHARS })
  })

  it('hides the AI summary length input when AI summary is disabled', () => {
    const state = stateOf()
    state.settings.aiSummaryEnabled = false
    renderSection(state)
    expect(screen.queryByLabelText(zh['aiSummary.maxChars.label'])).toBeNull()
  })

  it('renders the sound pickers with the current sound label', () => {
    renderSection(stateOf())
    expect(screen.getAllByLabelText(zh['sound.title'])).toHaveLength(5)
    expect(screen.getAllByText(zh['sound.chime'])).toHaveLength(1)
    expect(screen.getAllByText(zh['sound.alert'])).toHaveLength(1)
  })

  it('picks a sound from the menu and writes it through setType', () => {
    const callbacks = renderSection(stateOf())
    const pickers = screen.getAllByLabelText(zh['sound.title'])
    fireEvent.click(pickers[2])
    expect(screen.getByTestId('menu-items')).toBeTruthy()
    fireEvent.click(screen.getByTestId('menu-item-fault'))
    expect(callbacks.setType).toHaveBeenCalledWith('failed', { sound: 'fault' })
  })

  it('toggles a kind enable switch through setType', () => {
    const callbacks = renderSection(stateOf())
    fireEvent.click(screen.getByRole('switch', { name: zh['type.failed.title'] }))
    expect(callbacks.setType).toHaveBeenCalledWith('failed', { enabled: false })
  })

  it('previews the kind sound', () => {
    const callbacks = renderSection(stateOf())
    fireEvent.click(screen.getAllByText(zh['test.play'])[0])
    expect(callbacks.testSound).toHaveBeenCalledWith('chime')
  })

  it('hides the preview button for a muted kind', () => {
    const state = stateOf()
    state.settings.types.completed = { enabled: true, sound: 'none' }
    renderSection(state)
    expect(screen.queryAllByText(zh['test.play'])).toHaveLength(3)
  })

  it('writes the volume slider through updateSettings', () => {
    const state = stateOf()
    state.settings.volume = 0.6
    const callbacks = renderSection(state)
    const slider = screen.getByRole('slider')
    expect(slider.getAttribute('aria-valuenow')).toBe('60')
    expect(slider.getAttribute('aria-valuemax')).toBe('100')
    fireEvent.keyDown(slider, { key: 'ArrowRight' })
    expect(callbacks.updateSettings).toHaveBeenCalledWith({ volume: 0.65 })
    fireEvent.keyDown(slider, { key: 'End' })
    expect(callbacks.updateSettings).toHaveBeenCalledWith({ volume: 1 })
    fireEvent.keyDown(slider, { key: 'Home' })
    expect(callbacks.updateSettings).toHaveBeenCalledWith({ volume: 0 })
  })

  it('offers the 自定义 option in every sound picker', () => {
    renderSection(stateOf())
    const pickers = screen.getAllByLabelText(zh['sound.title'])
    fireEvent.click(pickers[2])
    expect(screen.getByTestId('menu-item-custom')).toBeTruthy()
    expect(screen.getByTestId('menu-item-none')).toBeTruthy()
  })

  it('selecting 自定义 with no file opens the file picker instead of persisting', () => {
    const callbacks = renderSection(stateOf())
    const pickers = screen.getAllByLabelText(zh['sound.title'])
    fireEvent.click(pickers[2])
    fireEvent.click(screen.getByTestId('menu-item-custom'))
    expect(callbacks.setType).not.toHaveBeenCalled()
    expect(screen.getAllByLabelText(zh['sound.custom'])).toHaveLength(4)
  })

  it('shows replace only while 自定义 is selected with a stored file', () => {
    const state = stateOf()
    state.settings.types.failed = { enabled: true, sound: 'custom' }
    state.customSounds.failed = 'data:audio/wav;base64,AAA'
    renderSection(state)
    expect(screen.getByText(zh['custom.replace'])).toBeTruthy()
  })

  it('hides replace while a stored file is dormant (自定义 not selected)', () => {
    const state = stateOf()
    state.customSounds.failed = 'data:audio/wav;base64,AAA'
    renderSection(state)
    expect(screen.queryByText(zh['custom.replace'])).toBeNull()
  })

  it('previews the custom audio when 自定义 is selected', () => {
    const state = stateOf()
    state.settings.types.failed = { enabled: true, sound: 'custom' }
    state.customSounds.failed = 'data:audio/wav;base64,BBB'
    const callbacks = renderSection(state)
    fireEvent.click(screen.getAllByText(zh['test.play'])[1])
    expect(callbacks.testSound).toHaveBeenCalledWith('custom', 'data:audio/wav;base64,BBB')
  })

  it('shows the permission request button while permission is default', () => {
    const callbacks = renderSection(stateOf())
    fireEvent.click(screen.getByText(zh['permission.request']))
    expect(callbacks.requestPermission).toHaveBeenCalled()
  })

  it('shows no status text or request button once granted', () => {
    renderSection(stateOf({ permission: 'granted' }))
    expect(screen.queryByText(zh['permission.granted'])).toBeNull()
    expect(screen.queryByText(zh['permission.request'])).toBeNull()
  })

  it('shows the denied state once denied', () => {
    renderSection(stateOf({ permission: 'denied' }))
    expect(screen.getByText(zh['permission.denied'])).toBeTruthy()
  })

  it('shows the unsupported state when the environment lacks notifications', () => {
    renderSection(stateOf({ permission: 'unsupported' }))
    expect(screen.getByText(zh['permission.unsupported'])).toBeTruthy()
  })

  it('shows the paused hint while enabled but permission is default', () => {
    renderSection(stateOf({
      permission: 'default',
      settings: { ...structuredClone(DEFAULT_NOTIFICATION_SETTINGS), browserEnabled: true },
    }))
    expect(screen.getByText(zh['permission.paused'])).toBeTruthy()
  })

  it('shows the paused hint while enabled but permission is denied', () => {
    renderSection(stateOf({
      permission: 'denied',
      settings: { ...structuredClone(DEFAULT_NOTIFICATION_SETTINGS), browserEnabled: true },
    }))
    expect(screen.getByText(zh['permission.paused'])).toBeTruthy()
  })

  it('shows no paused hint while the switch is off', () => {
    renderSection(stateOf())
    expect(screen.queryByText(zh['permission.paused'])).toBeNull()
  })

  it('sends a test notification once granted and enabled', () => {
    const callbacks = renderSection(stateOf({
      permission: 'granted',
      settings: { ...structuredClone(DEFAULT_NOTIFICATION_SETTINGS), browserEnabled: true },
    }))
    fireEvent.click(screen.getByText(zh['test.send']))
    expect(callbacks.testBrowserNotification).toHaveBeenCalled()
  })

  it('hides the test button while disabled or permission is missing', () => {
    renderSection(stateOf({ permission: 'granted' }))
    expect(screen.queryByText(zh['test.send'])).toBeNull()
    renderSection(stateOf({
      permission: 'default',
      settings: { ...structuredClone(DEFAULT_NOTIFICATION_SETTINGS), browserEnabled: true },
    }))
    expect(screen.queryByText(zh['test.send'])).toBeNull()
  })

  it('requests permission when the browser switch is turned on without permission', () => {
    const callbacks = renderSection(stateOf())
    fireEvent.click(screen.getByRole('switch', { name: zh['browser.title'] }))
    expect(callbacks.setBrowserEnabled).toHaveBeenCalledWith(true)
  })
})
