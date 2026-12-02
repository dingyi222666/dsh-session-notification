/**
 * Host-half desktop raise route: when a relaunch is safe, a POST spawns the
 * application binary with Node mode turned off, which the shell's
 * single-instance lock turns into a window raise. The launch, the method and
 * the two environment gates are asserted without spawning anything.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Context } from '@deepseek-ai/cordis'
import { RAISE_ROUTE } from '../src/raise-route.ts'
import { RAISE_DEBOUNCE_MS, createRaiseHandler, registerDesktopRaise } from '../src/desktop-raise.ts'

/** Desktop Host environment: the app executable, in Electron Node mode. */
const DESKTOP_ENV = { ELECTRON_RUN_AS_NODE: '1', PATH: '/usr/bin' }

interface FakeResponse {
  status: number | undefined
  headers: Record<string, string> | undefined
  body: string | undefined
  writeHead: (status: number, headers?: Record<string, string>) => FakeResponse
  end: (chunk?: string) => void
}

function fakeResponse(): FakeResponse {
  const res: FakeResponse = {
    status: undefined,
    headers: undefined,
    body: undefined,
    writeHead(status: number, headers?: Record<string, string>) {
      res.status = status
      if (headers !== undefined) res.headers = headers
      return res
    },
    end(chunk?: string) { res.body = chunk },
  }
  return res
}

function request(method: string): IncomingMessage {
  return { method } as unknown as IncomingMessage
}

function respond(handler: (req: IncomingMessage, res: ServerResponse) => void, method = 'POST'): FakeResponse {
  const res = fakeResponse()
  handler(request(method), res as unknown as ServerResponse)
  return res
}

describe('desktop raise handler', () => {
  it('relaunches the app binary outside Node mode', () => {
    const launch = vi.fn()
    let now = 1000
    const handler = createRaiseHandler({ env: DESKTOP_ENV, execPath: '/apps/dsh.app/Contents/MacOS/dsh', launch, now: () => now })
    const res = respond(handler)
    expect(launch).toHaveBeenCalledWith('/apps/dsh.app/Contents/MacOS/dsh', { PATH: '/usr/bin' })
    expect(res.status).toBe(200)
    expect(res.headers).toEqual({ 'content-type': 'application/json' })
    now += RAISE_DEBOUNCE_MS
    respond(handler)
    expect(launch).toHaveBeenCalledTimes(2)
  })

  it('coalesces relaunch requests inside the debounce window', () => {
    const launch = vi.fn()
    let now = 0
    const handler = createRaiseHandler({ env: DESKTOP_ENV, execPath: 'dsh', launch, now: () => now })
    respond(handler)
    now += RAISE_DEBOUNCE_MS - 1
    respond(handler)
    expect(launch).toHaveBeenCalledTimes(1)
  })

  it('answers nothing but a method error for other verbs', () => {
    const launch = vi.fn()
    const handler = createRaiseHandler({ env: DESKTOP_ENV, execPath: 'dsh', launch, now: () => 0 })
    expect(respond(handler, 'GET').status).toBe(405)
    expect(respond(handler, 'OPTIONS').status).toBe(405)
    expect(launch).not.toHaveBeenCalled()
  })

  it('refuses outside the desktop Host, where the executable is plain Node', () => {
    const launch = vi.fn()
    const handler = createRaiseHandler({ env: { PATH: '/usr/bin' }, execPath: '/usr/local/bin/node', launch, now: () => 0 })
    expect(respond(handler).status).toBe(503)
    expect(launch).not.toHaveBeenCalled()
  })

  it('refuses a development app, whose private user-data dir would start a second app', () => {
    const launch = vi.fn()
    const handler = createRaiseHandler({ env: { ...DESKTOP_ENV, DSH_DESKTOP_DEV_APP: '1' }, execPath: 'dsh', launch, now: () => 0 })
    expect(respond(handler).status).toBe(503)
    expect(launch).not.toHaveBeenCalled()
  })
})

describe('desktop raise registration', () => {
  interface RegisterCall { route: { kind: string; path: string; handler: (req: IncomingMessage, res: ServerResponse) => void }, dispose: ReturnType<typeof vi.fn> }

  let calls: RegisterCall[] = []
  let effects: Array<() => void> = []
  let deps: unknown[] = []

  beforeEach(() => {
    calls = []
    effects = []
    deps = []
  })

  /** A context whose `inject` runs its callback against a fake webServer seam. */
  function fakeContext(): Context {
    const webServer = {
      register: (route: RegisterCall['route']) => {
        const dispose = vi.fn()
        calls.push({ route, dispose })
        return dispose
      },
    }
    return {
      inject: (requested: unknown, callback: (sub: unknown) => void) => {
        deps.push(requested)
        callback({ webServer, effect: (execute: () => () => void) => { effects.push(execute()) } })
      },
    } as unknown as Context
  }

  it('registers the route once the web server exists', () => {
    registerDesktopRaise(fakeContext(), { env: DESKTOP_ENV, execPath: 'dsh', launch: vi.fn(), now: () => 0 })
    expect(deps).toEqual([['webServer']])
    expect(calls).toHaveLength(1)
    expect(calls[0].route.kind).toBe('exact')
    expect(calls[0].route.path).toBe(RAISE_ROUTE)
    expect(typeof calls[0].route.handler).toBe('function')
  })

  it('removes the route when the effect scope is disposed', () => {
    registerDesktopRaise(fakeContext(), { env: DESKTOP_ENV, execPath: 'dsh', launch: vi.fn(), now: () => 0 })
    expect(effects).toHaveLength(1)
    effects[0]()
    expect(calls[0].dispose).toHaveBeenCalledTimes(1)
  })

  it('registers nothing on a host without the web server seam', () => {
    const ctx = {
      inject: (_deps: unknown, callback: (sub: unknown) => void) => { callback({ effect: (execute: () => () => void) => { effects.push(execute()) } }) },
    } as unknown as Context
    expect(() => registerDesktopRaise(ctx)).not.toThrow()
    expect(calls).toHaveLength(0)
    expect(effects).toHaveLength(0)
  })
})
