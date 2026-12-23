/**
 * Notification dispatcher gating: per-kind enable, sound, and browser
 * visibility rules.
 */
import { describe, expect, it, vi } from 'vitest'
import type { SessionId } from '@deepseek-ai/dsh-client-connection/client'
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
  // The shipped default keeps browser notifications off; these tests focus on
  // the browser path, so enable it unless a test flips it off explicitly.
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
    expect(browser[0].title).toBe('任务完成')
    expect(browser[0].body).toContain('会话 a')
    // One tag per kind: a same-kind burst collapses, kinds never replace
    // each other's banner.
    expect(browser[0].tag).toBe('dsh-session-notification:completed')
  })

  it('appends a short completion text directly without calling the model', () => {
    const summarize = vi.fn(async () => '不应调用')
    const { deps, browser } = makeDeps({ summarize })
    const dispatcher = new NotificationDispatcher(deps)
    dispatcher.dispatch({ ...event('completed'), detail: '  这是最终完成文本。  ' })
    expect(summarize).not.toHaveBeenCalled()
    expect(browser).toHaveLength(1)
    expect(browser[0].body).toBe('「会话 a」\n这是最终完成文本。')
  })

  it('drops a short filler reply instead of echoing it', () => {
    const summarize = vi.fn(async () => '不应调用')
    const { deps, browser } = makeDeps({ summarize })
    const dispatcher = new NotificationDispatcher(deps)
    dispatcher.dispatch({
      ...event('completed'),
      title: '回复10个字',
      detail: '好的，我这就回复你。',
    })
    expect(summarize).not.toHaveBeenCalled()
    expect(browser).toHaveLength(1)
    expect(browser[0].title).toBe('任务完成')
    expect(browser[0].body).toBe('「回复10个字」')
  })

  it('uses the AI summary for a long completed reply', async () => {
    const summarize = vi.fn(async () => '修复登录按钮')
    const { deps, browser } = makeDeps({ summarize })
    const longReply = '这是一段很长的最终回复，详细说明了登录按钮的修复过程和验证结果。'
    new NotificationDispatcher(deps).dispatch({ ...event('completed'), detail: longReply })
    await vi.waitFor(() => expect(browser).toHaveLength(1))
    expect(summarize).toHaveBeenCalledWith(longReply, 15, '会话 a')
    expect(browser[0].body).toBe('「会话 a」\n修复登录按钮')
  })

  it('falls back to the title-only body when the AI summary is unavailable', async () => {
    const summarize = vi.fn(async () => undefined)
    const { deps, browser } = makeDeps({ summarize })
    new NotificationDispatcher(deps).dispatch({ ...event('completed'), detail: '这是一段很长的最终回复，需要模型总结但没有结果。' })
    await vi.waitFor(() => expect(browser).toHaveLength(1))
    expect(browser[0].body).toBe('「会话 a」')
  })

  it('plays the sound immediately while the AI summary is pending', async () => {
    let resolve!: (summary: string | undefined) => void
    const summarize = vi.fn(() => new Promise<string | undefined>((done) => { resolve = done }))
    const { deps, browser, sounds } = makeDeps({ summarize })
    new NotificationDispatcher(deps).dispatch({ ...event('completed'), detail: '这是一段很长的最终回复，需要模型总结。' })
    expect(sounds).toEqual([{ sound: 'chime' }])
    expect(browser).toHaveLength(0)
    resolve('完成')
    await vi.waitFor(() => expect(browser).toHaveLength(1))
    expect(browser[0].body).toBe('「会话 a」\n完成')
  })

  it('clips an AI summary that exceeds the configured limit', async () => {
    const summarize = vi.fn(async () => '这是一段超过十个字的摘要内容。')
    const { deps, browser, settings } = makeDeps({ summarize })
    settings.aiSummaryMaxChars = 10
    new NotificationDispatcher(deps).dispatch({ ...event('completed'), detail: '这是一段很长的最终回复，需要被压缩到十个字以内。' })
    await vi.waitFor(() => expect(browser).toHaveLength(1))
    expect(browser[0].body).toBe('「会话 a」\n这是一段超过十个字的')
  })

  it('keeps the original capped final text when AI summary is off', () => {
    const { deps, browser, settings } = makeDeps()
    settings.aiSummaryEnabled = false
    const longReply = '很长的回复'.repeat(40)
    new NotificationDispatcher(deps).dispatch({ ...event('completed'), detail: longReply })
    expect(browser).toHaveLength(1)
    expect(browser[0].body).toBe(`「会话 a」\n${longReply.slice(0, 159)}…`)
  })

  it('falls back to the title-only body when the summarizer rejects', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const summarize = vi.fn(async () => { throw new Error('model unavailable') })
      const { deps, browser } = makeDeps({ summarize })
      new NotificationDispatcher(deps).dispatch({ ...event('completed'), detail: '这是一段很长的最终回复，需要模型总结但调用失败。' })
      await vi.waitFor(() => expect(browser).toHaveLength(1))
      expect(browser[0].body).toBe('「会话 a」')
    } finally {
      warn.mockRestore()
    }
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

  // The current session alerts only while the user is away from it: a
  // backgrounded window counts for every mode, another application in front
  // only for 'unfocused', and 'always' never stays quiet.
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
      t: (key: string) => key === 'notify.failed.body' ? '“{title}” failed: {detail}' : key,
    })
    new NotificationDispatcher(deps).dispatch({ ...event('failed'), detail: 'boom' })
    expect(browser[0].body).toContain('会话 a')
    expect(browser[0].body).toContain('boom')
  })
})
