import type { IncomingMessage, ServerResponse } from 'node:http'
import { spawn } from 'node:child_process'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-host-webserver'
import { RAISE_ROUTE } from './routes.ts'

export const RAISE_DEBOUNCE_MS = 800

export type DesktopLauncher = (execPath: string, env: NodeJS.ProcessEnv) => void

export interface DesktopRaiseDeps {
  env?: NodeJS.ProcessEnv | undefined
  execPath?: string | undefined
  now?: (() => number) | undefined
  launch?: DesktopLauncher | undefined
}

const launchApp: DesktopLauncher = (execPath, env) => {
  spawn(execPath, [], { env, detached: true, stdio: 'ignore' }).unref()
}

function appEnvironment(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const copy = { ...env }
  delete copy.ELECTRON_RUN_AS_NODE
  return copy
}

export function createRaiseHandler(deps: DesktopRaiseDeps = {}): (req: IncomingMessage, res: ServerResponse) => void {
  const { env = process.env, execPath = process.execPath, now = Date.now, launch = launchApp } = deps
  let lastRaise = Number.NEGATIVE_INFINITY
  return (req, res) => {
    if (req.method !== 'POST') {
      res.writeHead(405).end()
      return
    }
    // Relaunch only raises the running Electron app when this process is the desktop Host (not plain Node or a dev profile).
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

export function registerDesktopRaise(ctx: Context, deps: DesktopRaiseDeps = {}): void {
  ctx.inject(['webServer'], (webCtx) => {
    if (webCtx.webServer === undefined) return
    const dispose = webCtx.webServer.register({ kind: 'exact', path: RAISE_ROUTE, handler: createRaiseHandler(deps) })
    webCtx.effect(() => dispose, 'dsh-session-notification: raise route')
  })
}
