import { EventEmitter } from 'node:events'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { Readable } from 'node:stream'
import type { Context } from '@deepseek-ai/cordis'
import { AuxiliaryModel, type AuxiliarySlot } from '@deepseek-ai/dsh-auxiliary-model'
import type { StreamChunk } from '@deepseek-ai/dsh-llm'
import { describe, expect, it, vi } from 'vitest'
import { SUMMARY_ROUTE } from '../src/routes.ts'
import {
  SUMMARY_TASK_ID,
  countSummaryUnits,
  createSummaryHandler,
  normalizeSummaryText,
  registerCompletionSummary,
  summarizeCompletion,
} from '../src/summary.ts'

interface FakeResponse extends EventEmitter {
  status: number | undefined
  headers: Record<string, string> | undefined
  body: string | undefined
  writableEnded: boolean
  writeHead: (status: number, headers?: Record<string, string>) => FakeResponse
  end: (chunk?: string) => void
}

function fakeResponse(): FakeResponse {
  const res = new EventEmitter() as FakeResponse
  res.status = undefined
  res.headers = undefined
  res.body = undefined
  res.writableEnded = false
  res.writeHead = (status, headers) => {
    res.status = status
    if (headers !== undefined) res.headers = headers
    return res
  }
  res.end = (chunk) => {
    res.body = chunk
    res.writableEnded = true
  }
  return res
}

function fakeRequest(method: string, body?: string): IncomingMessage {
  const stream = Readable.from(body === undefined ? [] : [Buffer.from(body, 'utf8')]) as IncomingMessage
  stream.method = method
  return stream
}

describe('summary text normalization', () => {
  it('counts CJK characters and non-CJK words as individual units', () => {
    expect(countSummaryUnits('已修复登录超时')).toBe(7)
    expect(countSummaryUnits('Fixed login timeout bug')).toBe(4)
    expect(countSummaryUnits('已升级 dsh 0.4 接口')).toBe(7)
  })

  it('strips markdown, quotes, and collapses whitespace', () => {
    expect(normalizeSummaryText('  "已修复 **登录** `timeout` 问题"\n', 20)).toBe('已修复 登录 timeout 问题')
    expect(normalizeSummaryText('   ', 15)).toBeNull()
  })

  it('truncates cleanly at the unit boundary without breaking words', () => {
    expect(normalizeSummaryText('Fixed the login timeout across all services cleanly', 5)).toBe('Fixed the login timeout across…')
    expect(normalizeSummaryText('已经修复了所有服务的登录超时问题并且通过了测试', 8)).toBe('已经修复了所有服…')
  })
})

describe('summarizeCompletion', () => {
  it('resolves the bound auxiliary slot, streams via ctx.llm, and normalizes the result', async () => {
    const prepareCall = vi.fn(async () => ({
      config: { model: 'fast-model' },
      async *stream(): AsyncGenerator<StreamChunk> {
        yield { type: 'text-delta', index: 0, text: '“已修复登录超时并补齐测试”' }
        yield { type: 'finish', reason: { kind: 'stop' } }
      },
    }))
    const resolve = vi.fn(async (fallback: () => Promise<unknown>) => {
      await fallback()
      return { route: { model: 'fast-model' }, configure: undefined }
    })
    const currentSelection = vi.fn(() => ({ model: 'default-model' }))
    const ctx = {
      get: (key: string) => {
        if (key === 'llm') return { prepareCall }
        if (key === 'agentDefaultModel') return { currentSelection }
        return undefined
      },
    } as unknown as Context
    const slot = { resolve } as unknown as AuxiliarySlot

    const summary = await summarizeCompletion(
      ctx,
      slot,
      { title: '修复登录', detail: '已经定位到根因并补齐单测。', maxChars: 15, locale: 'zh' },
      new AbortController().signal,
    )

    expect(summary).toBe('已修复登录超时并补齐测试')
    expect(currentSelection).toHaveBeenCalledTimes(1)
    expect(prepareCall).toHaveBeenCalledTimes(1)
  })

  it('returns null when llm is absent or detail is empty', async () => {
    const ctx = { get: () => undefined } as unknown as Context
    const slot = { resolve: vi.fn() } as unknown as AuxiliarySlot
    const signal = new AbortController().signal

    expect(await summarizeCompletion(ctx, slot, { title: 't', detail: '   ', maxChars: 15 }, signal)).toBeNull()
    expect(await summarizeCompletion(ctx, slot, { title: 't', detail: 'done', maxChars: 15 }, signal)).toBeNull()
    expect(slot.resolve).not.toHaveBeenCalled()
  })
})

describe('createSummaryHandler', () => {
  it('returns 405 for non-POST requests, 400 for invalid JSON, and 413 for oversized payloads', async () => {
    const summarize = vi.fn(async () => 'ok')
    const handler = createSummaryHandler(summarize, { maxBodyBytes: 32 })

    const getRes = fakeResponse()
    await handler(fakeRequest('GET'), getRes as unknown as ServerResponse)
    expect(getRes.status).toBe(405)

    const badJson = fakeResponse()
    await handler(fakeRequest('POST', '{bad'), badJson as unknown as ServerResponse)
    expect(badJson.status).toBe(400)

    const big = fakeResponse()
    await handler(fakeRequest('POST', JSON.stringify({ detail: 'x'.repeat(100) })), big as unknown as ServerResponse)
    expect(big.status).toBe(413)
    expect(summarize).not.toHaveBeenCalled()
  })

  it('returns normalized summary JSON on success and degrades to null on error', async () => {
    const okHandler = createSummaryHandler(async () => '**Fixed the auth bug cleanly**')
    const okRes = fakeResponse()
    await okHandler(
      fakeRequest('POST', JSON.stringify({ title: 'Auth', detail: 'Resolved auth issue', maxChars: 10 })),
      okRes as unknown as ServerResponse,
    )
    expect(okRes.status).toBe(200)
    expect(JSON.parse(okRes.body ?? '')).toEqual({ summary: 'Fixed the auth bug cleanly' })

    const errHandler = createSummaryHandler(async () => { throw new Error('boom') })
    const errRes = fakeResponse()
    await errHandler(
      fakeRequest('POST', JSON.stringify({ title: 'Auth', detail: 'Resolved auth issue', maxChars: 10 })),
      errRes as unknown as ServerResponse,
    )
    expect(errRes.status).toBe(200)
    expect(JSON.parse(errRes.body ?? '')).toEqual({ summary: null })
  })
})

describe('registerCompletionSummary', () => {
  it('binds the auxiliary model slot and registers the exact summary route', () => {
    const bindSpy = vi.spyOn(AuxiliaryModel, 'bindSlot').mockReturnValue({
      resolve: vi.fn(),
    } as unknown as AuxiliarySlot)
    const disposeRoute = vi.fn()
    const register = vi.fn(() => disposeRoute)
    const effects: Array<() => void> = []
    const ctx = {
      inject: (_deps: unknown, cb: (sub: unknown) => void) => {
        cb({
          webServer: { register },
          effect: (fn: () => () => void) => { effects.push(fn()) },
        })
      },
    } as unknown as Context

    registerCompletionSummary(ctx)

    expect(bindSpy).toHaveBeenCalledWith(
      ctx,
      expect.objectContaining({
        id: SUMMARY_TASK_ID,
        defaultModel: 'auxiliary',
        defaultEffort: 'lowest',
      }),
      'bundle',
    )
    expect(register).toHaveBeenCalledWith(expect.objectContaining({
      kind: 'exact',
      path: SUMMARY_ROUTE,
    }))
    effects[0]()
    expect(disposeRoute).toHaveBeenCalledTimes(1)
    bindSpy.mockRestore()
  })
})
