// @vitest-environment jsdom
/**
 * Browser notification wrapper: page-icon resolution, icon fallback when the
 * constructor rejects the icon, permission gating, and the desktop click path
 * (shell window entry, else the plugin's host raise route, else page focus).
 * The global Notification is stubbed because jsdom does not implement it.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { RAISE_ROUTE } from '../src/raise-route.ts'
import { browserPermission, showBrowserNotification } from '../src/client/browser-notify.ts'

interface FakeNotificationInstance {
  onclick: (() => void) | null
  close: ReturnType<typeof vi.fn>
}

interface FakeNotification {
  staticPermission: NotificationPermission
  created: Array<{ title: string; options: NotificationOptions }>
  instances: FakeNotificationInstance[]
}

function stubNotification(): FakeNotification {
  const created: Array<{ title: string; options: NotificationOptions }> = []
  const instances: FakeNotificationClass[] = []
  let staticPermission: NotificationPermission = 'granted'
  class FakeNotificationClass {
    static get permission(): NotificationPermission { return staticPermission }
    static set permission(value: NotificationPermission) { staticPermission = value }
    onclick: (() => void) | null = null
    close = vi.fn()
    constructor(title: string, options: NotificationOptions) {
      created.push({ title, options })
      instances.push(this)
    }
  }
  vi.stubGlobal('Notification', FakeNotificationClass)
  return { get staticPermission() { return staticPermission }, set staticPermission(v) { staticPermission = v }, created, instances }
}

function stubFetch(): { calls: Array<{ url: string; init: RequestInit }> } {
  const calls: Array<{ url: string; init: RequestInit }> = []
  vi.stubGlobal('fetch', (url: string | URL, init?: RequestInit) => {
    calls.push({ url: url.toString(), init: init ?? {} })
    return Promise.resolve(undefined as unknown as Response)
  })
  return { calls }
}

function addIconLink(rel: string, href: string): void {
  const link = document.createElement('link')
  link.rel = rel
  link.href = href
  document.head.appendChild(link)
}

afterEach(() => {
  document.head.querySelectorAll('link').forEach(link => link.remove())
  vi.unstubAllGlobals()
})

describe('page icon in browser notifications', () => {
  it('uses the page favicon as the notification icon', () => {
    addIconLink('icon', '/favicon.svg')
    const { created } = stubNotification()
    expect(showBrowserNotification('t', 'b')).toBe(true)
    expect(created[0].options.icon).toMatch(/\/favicon\.svg$/)
  })

  it('focuses the page, runs the click action, then closes the card', () => {
    const focus = vi.spyOn(window, 'focus').mockImplementation(() => {})
    const raised = stubFetch()
    const activated = vi.fn()
    const { instances } = stubNotification()
    expect(showBrowserNotification('t', 'b', 'tag', activated)).toBe(true)
    const notification = instances[0]
    notification.onclick?.()
    expect(focus).toHaveBeenCalledTimes(1)
    expect(activated).toHaveBeenCalledTimes(1)
    expect(notification.close).toHaveBeenCalledTimes(1)
    expect(raised.calls).toHaveLength(0)
    focus.mockRestore()
  })

  it('closes the card even when the click action throws', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { instances } = stubNotification()
    const activated = vi.fn(() => { throw new Error('navigation failed') })
    showBrowserNotification('t', 'b', 'tag', activated)
    const notification = instances[0]
    notification.onclick?.()
    expect(activated).toHaveBeenCalledTimes(1)
    expect(notification.close).toHaveBeenCalledTimes(1)
    warn.mockRestore()
  })

  it('waits for the desktop shell to raise the window before navigating', async () => {
    const focus = vi.spyOn(window, 'focus').mockImplementation(() => {})
    const raised = stubFetch()
    const order: string[] = []
    vi.stubGlobal('dshDesktop', {
      protocolVersion: 1,
      window: {
        focus: () => new Promise<void>(resolve => setTimeout(() => { order.push('focus'); resolve() }, 0)),
        restore: () => { order.push('restore') },
      },
    })
    const { instances } = stubNotification()
    expect(showBrowserNotification('t', 'b', 'tag', () => { order.push('activate') })).toBe(true)
    const notification = instances[0]
    notification.onclick?.()
    await vi.waitFor(() => expect(order).toEqual(['restore', 'focus', 'activate']))
    expect(focus).not.toHaveBeenCalled()
    expect(notification.close).toHaveBeenCalledTimes(1)
    expect(raised.calls).toHaveLength(0)
    focus.mockRestore()
  })

  it('raises through the host when the shell entry only focuses', async () => {
    const focus = vi.spyOn(window, 'focus').mockImplementation(() => {})
    const raised = stubFetch()
    const shellFocus = vi.fn()
    vi.stubGlobal('dshDesktop', { protocolVersion: 1, window: { focus: shellFocus } })
    const { instances } = stubNotification()
    const activated = vi.fn()
    expect(showBrowserNotification('t', 'b', 'tag', activated)).toBe(true)
    instances[0].onclick?.()
    await vi.waitFor(() => expect(activated).toHaveBeenCalledTimes(1))
    expect(shellFocus).not.toHaveBeenCalled()
    expect(raised.calls).toHaveLength(1)
    expect(focus).toHaveBeenCalledTimes(1)
    focus.mockRestore()
  })

  it('asks the host half for the raise when the shell exposes no window entry', async () => {
    const focus = vi.spyOn(window, 'focus').mockImplementation(() => {})
    const raised = stubFetch()
    vi.stubGlobal('dshDesktop', { protocolVersion: 1 })
    const { instances } = stubNotification()
    const order: string[] = []
    expect(showBrowserNotification('t', 'b', 'tag', () => { order.push('activate') })).toBe(true)
    instances[0].onclick?.()
    await vi.waitFor(() => expect(order).toEqual(['activate']))
    expect(raised.calls).toEqual([{ url: RAISE_ROUTE, init: { method: 'POST', keepalive: true } }])
    expect(focus).toHaveBeenCalledTimes(1)
    expect(instances[0].close).toHaveBeenCalledTimes(1)
    focus.mockRestore()
  })

  it('skips the host raise when the page already has the focus', async () => {
    const focus = vi.spyOn(window, 'focus').mockImplementation(() => {})
    const hasFocus = vi.spyOn(document, 'hasFocus').mockReturnValue(true)
    const raised = stubFetch()
    vi.stubGlobal('dshDesktop', { protocolVersion: 1 })
    const { instances } = stubNotification()
    const activated = vi.fn()
    expect(showBrowserNotification('t', 'b', 'tag', activated)).toBe(true)
    instances[0].onclick?.()
    await vi.waitFor(() => expect(activated).toHaveBeenCalledTimes(1))
    expect(raised.calls).toHaveLength(0)
    expect(focus).not.toHaveBeenCalled()
    focus.mockRestore()
    hasFocus.mockRestore()
  })

  it('runs every raise method the shell exposes, restore before focus', async () => {
    const focus = vi.spyOn(window, 'focus').mockImplementation(() => {})
    const raised = stubFetch()
    const order: string[] = []
    vi.stubGlobal('dshDesktop', {
      protocolVersion: 1,
      window: {
        focus: () => { order.push('focus') },
        show: () => { order.push('show') },
        restore: () => { order.push('restore') },
      },
    })
    const { instances } = stubNotification()
    expect(showBrowserNotification('t', 'b', 'tag', () => { order.push('activate') })).toBe(true)
    instances[0].onclick?.()
    await vi.waitFor(() => expect(order).toEqual(['restore', 'show', 'focus', 'activate']))
    expect(focus).not.toHaveBeenCalled()
    expect(instances[0].close).toHaveBeenCalledTimes(1)
    expect(raised.calls).toHaveLength(0)
    focus.mockRestore()
  })

  it('uses a self-contained raise entry when the shell offers one', async () => {
    const focus = vi.spyOn(window, 'focus').mockImplementation(() => {})
    const raised = stubFetch()
    const order: string[] = []
    vi.stubGlobal('dshDesktop', { protocolVersion: 1, window: { raise: () => { order.push('raise') } } })
    const { instances } = stubNotification()
    expect(showBrowserNotification('t', 'b', 'tag', () => { order.push('activate') })).toBe(true)
    instances[0].onclick?.()
    await vi.waitFor(() => expect(order).toEqual(['raise', 'activate']))
    expect(focus).not.toHaveBeenCalled()
    expect(raised.calls).toHaveLength(0)
    focus.mockRestore()
  })

  it('falls back to the host raise when no window member is callable', async () => {
    const focus = vi.spyOn(window, 'focus').mockImplementation(() => {})
    const raised = stubFetch()
    vi.stubGlobal('dshDesktop', { protocolVersion: 1, window: { focus: true } })
    const { instances } = stubNotification()
    const activated = vi.fn()
    expect(showBrowserNotification('t', 'b', 'tag', activated)).toBe(true)
    instances[0].onclick?.()
    await vi.waitFor(() => expect(activated).toHaveBeenCalledTimes(1))
    expect(raised.calls).toHaveLength(1)
    expect(focus).toHaveBeenCalledTimes(1)
    focus.mockRestore()
  })

  it('navigates and dismisses when the shell raise rejects', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.stubGlobal('dshDesktop', { protocolVersion: 1, window: { restore: () => Promise.reject(new Error('ipc failed')) } })
    const { instances } = stubNotification()
    const activated = vi.fn()
    expect(showBrowserNotification('t', 'b', 'tag', activated)).toBe(true)
    instances[0].onclick?.()
    await vi.waitFor(() => expect(activated).toHaveBeenCalledTimes(1))
    expect(instances[0].close).toHaveBeenCalledTimes(1)
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
  })

  it('navigates and dismisses when the host raise request fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const focus = vi.spyOn(window, 'focus').mockImplementation(() => {})
    vi.stubGlobal('dshDesktop', { protocolVersion: 1 })
    vi.stubGlobal('fetch', () => Promise.reject(new Error('route not registered')))
    const { instances } = stubNotification()
    const activated = vi.fn()
    expect(showBrowserNotification('t', 'b', 'tag', activated)).toBe(true)
    instances[0].onclick?.()
    await vi.waitFor(() => expect(activated).toHaveBeenCalledTimes(1))
    expect(instances[0].close).toHaveBeenCalledTimes(1)
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
    focus.mockRestore()
  })

  it('marks desktop notifications silent so the OS sound does not double ours', () => {
    vi.stubGlobal('dshDesktop', { protocolVersion: 1 })
    const { created } = stubNotification()
    expect(showBrowserNotification('t', 'b')).toBe(true)
    expect((created[0].options as { silent?: boolean }).silent).toBe(true)
  })

  it('leaves the silent flag to the browser outside the desktop shell', () => {
    const { created } = stubNotification()
    showBrowserNotification('t', 'b')
    expect((created[0].options as { silent?: boolean }).silent).toBeUndefined()
  })

  it('ignores a data: SVG icon the native layer cannot rasterize', () => {
    addIconLink('icon', 'data:image/svg+xml,%3Csvg%3E%3C/svg%3E')
    const { created } = stubNotification()
    expect(showBrowserNotification('t', 'b')).toBe(true)
    expect(created[0].options.icon).toBeUndefined()
  })

  it('keeps a raster data: icon', () => {
    addIconLink('icon', 'data:image/png;base64,AAAA')
    const { created } = stubNotification()
    expect(showBrowserNotification('t', 'b')).toBe(true)
    expect(created[0].options.icon).toMatch(/^data:image\/png/)
  })

  it('ignores a custom-scheme (desktop dsh-app:) page icon', () => {
    addIconLink('icon', 'dsh-app://app/favicon.svg')
    const { created } = stubNotification()
    expect(showBrowserNotification('t', 'b')).toBe(true)
    // No icon passed: the native layer falls back to the app icon instead of
    // trying to fetch a URL it cannot rasterize.
    expect(created[0].options.icon).toBeUndefined()
  })

  it('re-alerts when a same-tag notification is replaced (renotify + tag)', () => {
    const { created } = stubNotification()
    showBrowserNotification('t', 'b')
    // Without renotify, Windows/Chromium replace a same-tag card silently.
    expect((created[0].options as { renotify?: boolean }).renotify).toBe(true)
    expect(created[0].options.tag).toBe('dsh-session-notification')
  })

  it('collapses per kind through the caller-supplied tag', () => {
    const { created } = stubNotification()
    showBrowserNotification('t', 'b', 'dsh-session-notification:failed')
    expect(created[0].options.tag).toBe('dsh-session-notification:failed')
  })

  it('prefers the apple-touch-icon over the plain icon', () => {
    addIconLink('icon', '/favicon.svg')
    addIconLink('apple-touch-icon', '/icon-180.png')
    const { created } = stubNotification()
    showBrowserNotification('t', 'b')
    expect(created[0].options.icon).toMatch(/\/icon-180\.png$/)
  })

  it('shows without an icon when the page declares none', () => {
    const { created } = stubNotification()
    showBrowserNotification('t', 'b')
    expect(created[0].options.icon).toBeUndefined()
  })

  it('retries without the icon when the constructor rejects it', () => {
    addIconLink('icon', '/favicon.svg')
    const { created } = stubNotification()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    class RejectingIcon {
      static permission = 'granted'
      onclick: (() => void) | null = null
      constructor(title: string, options: NotificationOptions) {
        if (options.icon !== undefined) throw new Error('icon rejected')
        created.push({ title, options })
      }
      close(): void {}
    }
    vi.stubGlobal('Notification', RejectingIcon)
    expect(showBrowserNotification('t', 'b')).toBe(true)
    expect(created).toHaveLength(1)
    expect(created[0].options.icon).toBeUndefined()
    expect(warn).toHaveBeenCalled()
  })

  it('returns false without granted permission', () => {
    addIconLink('icon', '/favicon.svg')
    const stub = stubNotification()
    stub.staticPermission = 'denied'
    expect(showBrowserNotification('t', 'b')).toBe(false)
  })

  it('reports unsupported when the Notification API is absent', () => {
    vi.stubGlobal('Notification', undefined)
    expect(browserPermission()).toBe('unsupported')
    expect(showBrowserNotification('t', 'b')).toBe(false)
  })
})
