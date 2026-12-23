/**
 * Host-half AI summary route: default-model selection, bounded prompt/output,
 * graceful failure, request validation, and route registration.
 */
import { describe, expect, it, vi } from 'vitest'
import { Readable } from 'node:stream'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Context } from '@deepseek-ai/cordis'
import { createSummaryHandler, registerSummaryRoute, summarizeReply } from '../src/summary.ts'
import { SUMMARY_HEADER, SUMMARY_HEADER_VALUE, SUMMARY_ROUTE } from '../src/summary-route.ts'
import { charLength, isFillerReply, normalizeSummary, sliceChars } from '../src/summary-text.ts'

function fakeContext(services: Record<string, unknown>): Context {
  return { get: (name: string) => services[name] } as unknown as Context
}

interface FakeResponse {
  status: number | undefined
  headers: Record<string, string> | undefined
  body: string | undefined
  writeHead: (status: number, headers?: Record<string, string>) => FakeResponse
  end: (chunk?: string) => void
}

function fakeResponse(): { res: FakeResponse; finished: Promise<void> } {
  let resolve!: () => void
  const finished = new Promise<void>((done) => { resolve = done })
  const res: FakeResponse = {
    status: undefined,
    headers: undefined,
    body: undefined,
    writeHead(status, headers) {
      res.status = status
      if (headers !== undefined) res.headers = headers
      return res
    },
    end(chunk) { res.body = chunk; resolve() },
  }
  return { res, finished }
}

function request(
  body: string,
  options: { method?: string; headers?: Record<string, string> } = {},
): IncomingMessage {
  const req = Readable.from(body.length > 0 ? [Buffer.from(body)] : []) as unknown as IncomingMessage
  const mutable = req as unknown as { method: string; headers: Record<string, string> }
  mutable.method = options.method ?? 'POST'
  mutable.headers = options.headers ?? {
    'content-type': 'application/json',
    [SUMMARY_HEADER]: SUMMARY_HEADER_VALUE,
  }
  return req
}

describe('summary text helpers', () => {
  it('counts and slices Unicode code points', () => {
    expect(charLength('你好🙂')).toBe(3)
    expect(sliceChars('你好🙂世界', 3)).toBe('你好🙂')
  })

  it('normalizes labels, quotes, punctuation, whitespace, and length', () => {
    expect(normalizeSummary('  摘要： “修复了登录按钮。”  ', 15)).toBe('修复了登录按钮')
    expect(normalizeSummary('Summary: Fixed login.', 20)).toBe('Fixed login')
    expect(normalizeSummary('这是一段超过十个字的摘要内容。', 10)).toBe('这是一段超过十个字的')
  })

  it('recognizes acknowledgement-only replies without rejecting real results', () => {
    for (const filler of [
      '好的，我这就回复你。',
      '收到，马上处理。',
      '请稍等。',
      '嗯嗯，好的。',
      "Sure, I'll reply to you now.",
      'Got it.',
    ]) {
      expect(isFillerReply(filler), filler).toBe(true)
    }
    for (const result of [
      '登录问题已修复。',
      '好的，已修复登录按钮，测试通过。',
      '收到，3 个文件已更新。',
      'Fixed login.',
    ]) {
      expect(isFillerReply(result), result).toBe(false)
    }
  })
})

describe('summarizeReply', () => {
  it('uses the default model with its lowest reasoning effort and a small token cap', async () => {
    const calls: Array<Record<string, unknown>> = []
    const llm = {
      async resolveModelInfo() {
        return { reasoning: { efforts: [{ id: 'low' }, { id: 'high' }] } }
      },
      async *stream(options: Record<string, unknown>) {
        calls.push(options)
        yield { type: 'text-delta', index: 0, text: '摘要：' }
        yield { type: 'text-delta', index: 0, text: '修复了登录按钮。' }
        yield { type: 'finish', reason: { kind: 'stop' } }
      },
    }
    const ctx = fakeContext({
      llm,
      agentDefaultModel: { currentSelection: () => ({ provider: 'p', model: 'm', reasoningEffort: 'high' }) },
    })
    const summary = await summarizeReply(ctx, '很长的回复'.repeat(50), 15, '  修复登录按钮  ')
    expect(summary).toBe('修复了登录按钮')
    expect(calls).toHaveLength(1)
    expect(calls[0].provider).toBe('p')
    expect(calls[0].model).toBe('m')
    expect(calls[0].reasoningEffort).toBe('low')
    expect(calls[0].maxTokens).toBe(512)
    expect((calls[0].system as string)).toContain('15 个字')
    expect(calls[0].system as string).toContain('不要照抄没有信息量的话')
    const messages = calls[0].messages as Array<{ content: Array<{ text: string }> }>
    expect(messages[0].content[0].text).toContain('任务标题：修复登录按钮')
    expect(messages[0].content[0].text).toContain('最终回复：\n很长的回复')
  })

  it('returns undefined when no model or default selection is available', async () => {
    expect(await summarizeReply(fakeContext({}), '一段回复', 15)).toBeUndefined()
    expect(await summarizeReply(fakeContext({ llm: { stream: async function* () {} } }), '一段回复', 15)).toBeUndefined()
  })

  it('returns undefined on a failed stream finish', async () => {
    const llm = {
      async *stream() {
        yield { type: 'finish', reason: { kind: 'error', failure: { message: 'boom' } } }
      },
    }
    const ctx = fakeContext({
      llm,
      agentDefaultModel: { currentSelection: () => ({ provider: 'p', model: 'm' }) },
    })
    expect(await summarizeReply(ctx, '一段回复', 15)).toBeUndefined()
  })

  it('returns undefined when the model throws', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const llm = {
        async *stream() {
          throw new Error('network down')
          yield { type: 'text-delta', index: 0, text: 'never' }
        },
      }
      const ctx = fakeContext({
        llm,
        agentDefaultModel: { currentSelection: () => ({ provider: 'p', model: 'm' }) },
      })
      expect(await summarizeReply(ctx, '一段回复', 15)).toBeUndefined()
    } finally {
      warn.mockRestore()
    }
  })
})

describe('summary route handler', () => {
  it('returns the normalized summary for a valid POST', async () => {
    const summarize = vi.fn(async () => '摘要：修好了。')
    const handler = createSummaryHandler(fakeContext({}), { summarize })
    const { res, finished } = fakeResponse()
    handler(request(JSON.stringify({ text: '很长的回复内容', maxChars: 15, title: '  修复登录按钮  ' })), res as unknown as ServerResponse)
    await finished
    expect(res.status).toBe(200)
    expect(res.headers?.['content-type']).toContain('application/json')
    expect(JSON.parse(res.body ?? '{}')).toEqual({ summary: '修好了' })
    expect(summarize).toHaveBeenCalledWith('很长的回复内容', 15, '修复登录按钮')
  })

  it('answers null when the summarizer is unavailable or throws', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const handler = createSummaryHandler(fakeContext({}), {
        summarize: async () => { throw new Error('model down') },
      })
      const { res, finished } = fakeResponse()
      handler(request(JSON.stringify({ text: '很长的回复内容', maxChars: 15 })), res as unknown as ServerResponse)
      await finished
      expect(res.status).toBe(200)
      expect(JSON.parse(res.body ?? '{}')).toEqual({ summary: null })
    } finally {
      warn.mockRestore()
    }
  })

  it('rejects wrong methods, missing headers, wrong content types, and invalid bodies', async () => {
    const summarize = vi.fn(async () => 'ok')
    const handler = createSummaryHandler(fakeContext({}), { summarize })

    const method = fakeResponse()
    handler(request('', { method: 'GET' }), method.res as unknown as ServerResponse)
    await method.finished
    expect(method.res.status).toBe(405)

    const header = fakeResponse()
    handler(request('{}', { headers: { 'content-type': 'application/json' } }), header.res as unknown as ServerResponse)
    await header.finished
    expect(header.res.status).toBe(403)

    const type = fakeResponse()
    handler(request('{}', { headers: { 'content-type': 'text/plain', [SUMMARY_HEADER]: SUMMARY_HEADER_VALUE } }), type.res as unknown as ServerResponse)
    await type.finished
    expect(type.res.status).toBe(415)

    for (const body of ['not json', JSON.stringify({ text: '', maxChars: 15 }), JSON.stringify({ text: 'x', maxChars: 4 }), JSON.stringify({ text: 'x', maxChars: 61 })]) {
      const bad = fakeResponse()
      handler(request(body), bad.res as unknown as ServerResponse)
      await bad.finished
      expect(bad.res.status).toBe(400)
    }
    expect(summarize).not.toHaveBeenCalled()
  })

  it('rejects a body over the byte limit', async () => {
    const handler = createSummaryHandler(fakeContext({}), { summarize: async () => 'ok' })
    const { res, finished } = fakeResponse()
    handler(request(JSON.stringify({ text: 'x'.repeat(40000), maxChars: 15 })), res as unknown as ServerResponse)
    await finished
    expect(res.status).toBe(413)
  })
})

describe('summary route registration', () => {
  it('registers one exact route and disposes it with the effect scope', () => {
    const calls: Array<{ route: { kind: string; path: string; handler: unknown }; dispose: ReturnType<typeof vi.fn> }> = []
    const effects: Array<() => void> = []
    const ctx = {
      get: () => undefined,
      inject: (requested: unknown, callback: (sub: unknown) => void) => {
        expect(requested).toEqual(['webServer'])
        const dispose = vi.fn()
        const webServer = {
          register: (route: { kind: string; path: string; handler: unknown }) => { calls.push({ route, dispose }); return dispose },
        }
        callback({ webServer, effect: (execute: () => () => void) => { effects.push(execute()) } })
      },
    } as unknown as Context
    registerSummaryRoute(ctx)
    expect(calls).toHaveLength(1)
    expect(calls[0].route.kind).toBe('exact')
    expect(calls[0].route.path).toBe(SUMMARY_ROUTE)
    expect(typeof calls[0].route.handler).toBe('function')
    expect(effects).toHaveLength(1)
    effects[0]()
    expect(calls[0].dispose).toHaveBeenCalledTimes(1)
  })
})
