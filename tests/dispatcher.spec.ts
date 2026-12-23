import { describe, expect, it, vi } from 'vitest'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import {
  NotificationDispatcher, type NotificationDispatcherDeps, type NotificationEvent,
} from '../src/client/notification-service.ts'
import { zh } from '../src/client/locales.ts'
import { DEFAULT_NOTIFICATION_SETTINGS } from '../src/settings.ts'
import type { NotificationSettings, SoundId } from '../src/settings.ts'

const event = (kind: NotificationEvent['kind'], sessionId = 'a'): NotificationEvent => ({
  kind, sessionId: sessionId as SessionId, title: '会话 a', detail: '',
})

function makeDeps(overrides: Partial<NotificationDispatcherDeps> = {}): {
  deps: NotificationDispatcherDeps
  sounds: Array<{ sound: SoundId; customUrl?: string }>
  browser: Array<{ title: string; body: string; tag: string; sessionId: SessionId }>
  settings: NotificationSettings
} {
  const sounds: Array<{ sound: SoundId; customUrl?: string }> = []
  const browser: Array<{ title: string; body: string; tag: string; sessionId: SessionId }> = []
  const settings: NotificationSettings = structuredClone(DEFAULT_NOTIFICATION_SETTINGS)
  settings.browserEnabled = true
  return {
    deps: {
      settings: () => settings,
      t: (key: string) => (zh as Record<string, string>)[key] ?? key,
      playSound: (sound, customUrl) => { sounds.push(customUrl === undefined ? { sound } : { sound, customUrl }) },
      customSoundOf: () => undefined,
      showBrowser: (title, body, tag, sessionId) => { browser.push({ title, body, tag, sessionId }); return true },
      isCurrent: () => false,
      isHidden: () => false,
      ...overrides,
    },
    sounds,
    browser,
    settings,
  }
}

describe('NotificationDispatcher', () => {
  it('plays the kind sound and shows a browser notification when elsewhere', () => {
    const { deps, sounds, browser } = makeDeps()
    const dispatcher = new NotificationDispatcher(deps)
    dispatcher.dispatch(event('completed'))
    expect(sounds).toEqual([{ sound: 'chime' }])
    expect(browser).toHaveLength(1)
    expect(browser[0].title).toBe(zh['notify.completed.title'])
    expect(browser[0].body).toBe('「会话 a」')
    expect(browser[0].tag).toBe('dsh-session-notification:completed')
  })

  it('includes the completion detail inline when no summarizer is wired', () => {
    const { deps, browser } = makeDeps()
    const dispatcher = new NotificationDispatcher(deps)
    dispatcher.dispatch({ ...event('completed'), detail: '这是最终完成文本。' })
    expect(browser).toHaveLength(1)
    expect(browser[0].body).toBe('「会话 a」：这是最终完成文本。')
  })

  it('summarizes completed browser notifications asynchronously while playing sound immediately', async () => {
    let resolveSummary: ((value: string | null) => void) | undefined
    const summarize = vi.fn(() => new Promise<string | null>((resolve) => { resolveSummary = resolve }))
    const { deps, sounds, browser, settings } = makeDeps({
      summarize,
      locale: () => 'zh',
    })
    settings.aiSummaryMaxChars = 20

    const pending = new NotificationDispatcher(deps).dispatch({
      ...event('completed'),
      detail: '重构了摘要模块并补齐所有单元测试。',
    })

    expect(sounds).toEqual([{ sound: 'chime' }])
    expect(browser).toHaveLength(0)
    expect(summarize).toHaveBeenCalledWith({
      title: '会话 a',
      detail: '重构了摘要模块并补齐所有单元测试。',
      maxChars: 20,
      locale: 'zh',
    })

    resolveSummary?.('已重构摘要模块并补齐测试')
    await pending

    expect(browser).toHaveLength(1)
    expect(browser[0].body).toBe('「会话 a」：已重构摘要模块并补齐测试')
  })

  it('falls back to truncated raw detail when the summarizer returns null or throws', async () => {
    const { deps: depsNull, browser: browserNull } = makeDeps({
      summarize: async () => null,
    })
    await new NotificationDispatcher(depsNull).dispatch({ ...event('completed'), detail: '原始回复' })
    expect(browserNull[0].body).toBe('「会话 a」：原始回复')

    const { deps: depsErr, browser: browserErr } = makeDeps({
      summarize: async () => { throw new Error('network down') },
    })
    await new NotificationDispatcher(depsErr).dispatch({ ...event('completed'), detail: '原始回复' })
    expect(browserErr[0].body).toBe('「会话 a」：原始回复')
  })

  it('skips AI summary when disabled, non-completed, empty detail, or browser notifications are off', () => {
    const summarize = vi.fn(async () => '摘要')
    const { deps, browser, settings } = makeDeps({ summarize })
    const dispatcher = new NotificationDispatcher(deps)

    settings.aiSummaryEnabled = false
    dispatcher.dispatch({ ...event('completed'), detail: '详细内容' })
    expect(summarize).not.toHaveBeenCalled()
    expect(browser).toHaveLength(1)

    settings.aiSummaryEnabled = true
    dispatcher.dispatch({ ...event('failed'), detail: 'boom' })
    dispatcher.dispatch({ ...event('completed'), detail: '   ' })
    settings.browserEnabled = false
    dispatcher.dispatch({ ...event('completed'), detail: '详细内容' })
    expect(summarize).not.toHaveBeenCalled()
  })

  it('skips everything when the kind is disabled', () => {
    const { deps, sounds, browser, settings } = makeDeps()
    const dispatcher = new NotificationDispatcher(deps)
    settings.types.failed = { enabled: false, sound: 'fault' }
    dispatcher.dispatch(event('failed'))
    expect(sounds).toEqual([])
    expect(browser).toEqual([])
  })

  it('plays no sound when sound is disabled or the kind is muted', () => {
    const { deps, sounds, settings } = makeDeps()
    settings.soundEnabled = false
    new NotificationDispatcher(deps).dispatch(event('completed'))
    expect(sounds).toEqual([])
    settings.soundEnabled = true
    settings.types.completed = { enabled: true, sound: 'none' }
    new NotificationDispatcher(deps).dispatch(event('completed'))
    expect(sounds).toEqual([])
  })

  it('stays fully quiet while the user watches that session (default)', () => {
    const { deps, sounds, browser } = makeDeps({ isCurrent: (id) => id === 'a' })
    new NotificationDispatcher(deps).dispatch(event('completed', 'a'))
    expect(sounds).toEqual([])
    expect(browser).toEqual([])
  })

  it.each([
    ['hidden', true, false, false],
    ['hidden', true, true, true],
    ['hidden', false, false, false],
    ['unfocused', false, false, true],
    ['unfocused', true, false, false],
    ['always', true, false, true],
  ] as const)('mode %s (focused %s, hidden %s) alerts %s for the current session', (mode, focused, hidden, alerts) => {
    const { deps, sounds, browser, settings } = makeDeps({
      isCurrent: (id) => id === 'a', hasFocus: () => focused, isHidden: () => hidden,
    })
    settings.currentNotificationMode = mode
    new NotificationDispatcher(deps).dispatch(event('completed', 'a'))
    expect(sounds).toEqual(alerts ? [{ sound: 'chime' }] : [])
    expect(browser).toHaveLength(alerts ? 1 : 0)
  })

  it('hands the event session to the notification click target', () => {
    const { deps, browser } = makeDeps()
    new NotificationDispatcher(deps).dispatch(event('completed', 'a'))
    expect(browser).toHaveLength(1)
    expect(browser[0].sessionId).toBe('a')
  })

  it('shows a browser notification for a different session while visible', () => {
    const { deps, browser } = makeDeps({ isCurrent: (id) => id === 'b' })
    new NotificationDispatcher(deps).dispatch(event('completed', 'a'))
    expect(browser).toHaveLength(1)
  })

  it('shows a browser notification when hidden even for the current session', () => {
    const { deps, browser } = makeDeps({ isCurrent: (id) => id === 'a', isHidden: () => true })
    new NotificationDispatcher(deps).dispatch(event('question', 'a'))
    expect(browser).toHaveLength(1)
  })

  it('keeps sound when browser notifications are disabled', () => {
    const { deps, sounds, browser, settings } = makeDeps()
    settings.browserEnabled = false
    new NotificationDispatcher(deps).dispatch(event('permission'))
    expect(sounds).toEqual([{ sound: 'alert' }])
    expect(browser).toEqual([])
  })

  it('plays the custom audio when 自定义 is the selected sound', () => {
    const { deps, sounds, settings } = makeDeps({ customSoundOf: () => 'data:audio/wav;base64,AAA' })
    settings.types.completed = { enabled: true, sound: 'custom' }
    new NotificationDispatcher(deps).dispatch(event('completed'))
    expect(sounds).toEqual([{ sound: 'custom', customUrl: 'data:audio/wav;base64,AAA' }])
  })

  it('plays the built-in while a custom file is dormant (自定义 not selected)', () => {
    const { deps, sounds } = makeDeps({ customSoundOf: () => 'data:audio/wav;base64,AAA' })
    new NotificationDispatcher(deps).dispatch(event('completed'))
    expect(sounds).toEqual([{ sound: 'chime' }])
  })

  it('plays nothing when 自定义 is selected but no file is stored', () => {
    const { deps, sounds, settings } = makeDeps({ customSoundOf: () => undefined })
    settings.types.completed = { enabled: true, sound: 'custom' }
    new NotificationDispatcher(deps).dispatch(event('completed'))
    expect(sounds).toEqual([])
  })

  it('plays nothing for a muted kind even with a stored custom file', () => {
    const { deps, sounds, settings } = makeDeps({ customSoundOf: () => 'data:audio/wav;base64,AAA' })
    settings.types.completed = { enabled: true, sound: 'none' }
    new NotificationDispatcher(deps).dispatch(event('completed'))
    expect(sounds).toEqual([])
  })

  it('plays nothing for a disabled kind even with a custom audio', () => {
    const { deps, sounds, settings } = makeDeps({ customSoundOf: () => 'data:audio/wav;base64,AAA' })
    settings.types.completed = { enabled: false, sound: 'custom' }
    new NotificationDispatcher(deps).dispatch(event('completed'))
    expect(sounds).toEqual([])
  })

  it('plays nothing when sound is disabled even with a custom audio', () => {
    const { deps, sounds, settings } = makeDeps({ customSoundOf: () => 'data:audio/wav;base64,AAA' })
    settings.soundEnabled = false
    new NotificationDispatcher(deps).dispatch(event('completed'))
    expect(sounds).toEqual([])
  })

  it('interpolates the title and detail into the body', () => {
    const { deps, browser } = makeDeps({
      t: (key: string) => key === 'notify.body.withDetail' ? '“{title}”: {detail}' : key,
    })
    new NotificationDispatcher(deps).dispatch({ ...event('failed'), detail: 'boom' })
    expect(browser[0].body).toBe('“会话 a”: boom')
  })
})
