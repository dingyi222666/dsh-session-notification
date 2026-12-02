/**
 * Host-half window raise for the dsh desktop shell (issue #18).
 *
 * A minimized Electron window ignores the renderer's `window.focus()`, and the
 * shell exposes no raise entry to pages, but it does claim Electron's
 * single-instance lock and routes every later launch to its own
 * `focusPrimaryWindow` (restore, show, focus). The desktop Host runs as the
 * application's own executable in Node mode, so re-launching `process.execPath`
 * without `ELECTRON_RUN_AS_NODE` *is* such a later launch: the lock hands it to
 * the running app, that app raises its window, and the spawned process quits
 * without opening anything.
 *
 * Two environment facts decide whether a relaunch raises instead of
 * duplicating, so the route only answers when both hold:
 *  - `ELECTRON_RUN_AS_NODE` set — this is the desktop Host, not a CLI `dsh web`
 *    whose `process.execPath` is plain Node;
 *  - `DSH_DESKTOP_DEV_APP` unset — a development app runs with a private
 *    `--user-data-dir`, and the lock is keyed to that directory, so a bare
 *    relaunch would start a second full app rather than raise the first.
 *
 * The page reaches this through {@link RAISE_ROUTE}; the request is same-origin
 * and carries the shell's own session cookie, which the host's route
 * authorization requires, so a page from elsewhere cannot trigger it.
 */
import type { IncomingMessage, ServerResponse } from 'node:http'
import { spawn } from 'node:child_process'
import type { Context } from '@deepseek-ai/cordis'
import { RAISE_ROUTE } from './raise-route.ts'

/** Relaunch requests closer than this are coalesced into one spawn. */
export const RAISE_DEBOUNCE_MS = 800

/** Launches the application binary once, as an Electron relaunch attempt. */
export type DesktopLauncher = (execPath: string, env: NodeJS.ProcessEnv) => void

/** Injectable parts of the raise route, so the spawn is testable. */
export interface DesktopRaiseDeps {
  /** Environment deciding whether a relaunch raises; defaults to this process's. */
  env?: NodeJS.ProcessEnv | undefined
  /** Executable to relaunch; defaults to this process's (the app binary in the desktop Host). */
  execPath?: string | undefined
  /** Clock for the debounce window; defaults to wall time. */
  now?: (() => number) | undefined
  /** Process launch; defaults to a detached, silent spawn. */
  launch?: DesktopLauncher | undefined
}

/** The host web server seam, narrowed to the registration this route needs. */
interface RaiseRouteHost {
  register: (route: { kind: 'exact'; path: string; handler: (req: IncomingMessage, res: ServerResponse) => void }) => () => void
}

/** Launch detached and silent: the process exists only to lose the instance lock. */
const launchApp: DesktopLauncher = (execPath, env) => {
  spawn(execPath, [], { env, detached: true, stdio: 'ignore' }).unref()
}

/** Environment for a relaunch: the app binary, but no longer in Node mode. */
function appEnvironment(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const copy = { ...env }
  delete copy.ELECTRON_RUN_AS_NODE
  return copy
}

/**
 * Build the raise route handler.
 * @param deps - injectable environment, executable, clock and launcher.
 * @returns a handler that answers one request and raises at most once per debounce window.
 */
export function createRaiseHandler(deps: DesktopRaiseDeps = {}): (req: IncomingMessage, res: ServerResponse) => void {
  const { env = process.env, execPath = process.execPath, now = Date.now, launch = launchApp } = deps
  let lastRaise = Number.NEGATIVE_INFINITY
  return (req, res) => {
    if (req.method !== 'POST') {
      res.writeHead(405).end()
      return
    }
    if (env.ELECTRON_RUN_AS_NODE === undefined || env.DSH_DESKTOP_DEV_APP === '1') {
      res.writeHead(503).end()
      return
    }
    const at = now()
    if (at - lastRaise >= RAISE_DEBOUNCE_MS) {
      lastRaise = at
      launch(execPath, appEnvironment(env))
    }
    res.writeHead(200, { 'content-type': 'application/json' }).end('{"ok":true}')
  }
}

/**
 * Register the raise route on the host web server, once that service exists.
 * @param ctx - Host context.
 * @param deps - injectable parts of the handler, for tests.
 */
export function registerDesktopRaise(ctx: Context, deps: DesktopRaiseDeps = {}): void {
  ctx.inject(['webServer'], (webCtx) => {
    const { webServer } = webCtx as unknown as { webServer?: RaiseRouteHost }
    if (webServer === undefined) return
    const dispose = webServer.register({ kind: 'exact', path: RAISE_ROUTE, handler: createRaiseHandler(deps) })
    webCtx.effect(() => dispose, 'dsh-session-notification: raise route')
  })
}
