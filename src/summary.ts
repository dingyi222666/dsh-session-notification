/**
 * Host-half AI completion summary.
 *
 * The notification dispatcher lives in the page, where no model service is
 * available. On completion it asks this same-origin route for a short summary
 * of the final assistant reply. The route uses the current default model and
 * `ctx.llm.stream` with a tight output-token cap and a low reasoning effort;
 * any missing service, timeout, or model failure degrades to no summary so the
 * notification itself is never blocked.
 */
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Context } from '@deepseek-ai/cordis'
import { AI_SUMMARY_MAX_CHARS, AI_SUMMARY_MIN_CHARS } from './settings.ts'
import { collapseWhitespace, normalizeSummary, sliceChars } from './summary-text.ts'
import {
  SUMMARY_HEADER, SUMMARY_HEADER_VALUE, SUMMARY_MAX_INPUT_CHARS, SUMMARY_MAX_TITLE_CHARS, SUMMARY_ROUTE,
} from './summary-route.ts'

/** End-to-end deadline for one summary request. */
export const SUMMARY_TIMEOUT_MS = 8000
/** Largest accepted JSON request body. */
export const SUMMARY_MAX_BODY_BYTES = 32 * 1024

/** Minimal structural view of one `llm.stream` chunk. */
interface SummaryStreamChunk {
  type: string
  text?: string
  reason?: { kind?: string; failure?: { message?: string } }
}

/** Minimal structural view of the host `llm` service used here. */
interface SummaryLlm {
  stream(options: {
    provider: string
    model: string
    reasoningEffort?: string
    system?: string
    messages: Array<{ role: 'user'; content: Array<{ type: 'text'; text: string }> }>
    maxTokens?: number
    signal?: AbortSignal
  }): AsyncIterable<SummaryStreamChunk>
  resolveModelInfo?(
    provider: string,
    model: string,
    signal?: AbortSignal,
  ): Promise<{ reasoning?: { efforts?: readonly { id: string }[] } } | undefined>
}

/** The default-model selection shape the route needs. */
interface DefaultModelSelection {
  provider: string
  model: string
  reasoningEffort?: string
}

/** Minimal structural view of `agentDefaultModel`. */
interface DefaultModelService {
  currentSelection(): DefaultModelSelection
}

/** Optional access to another Cordis service. */
interface ServiceGetter {
  get(name: string): unknown
}

/** Read an optional service without declaring it as a hard dependency. */
function serviceOf<T>(ctx: Context, name: string): T | undefined {
  const getter = (ctx as unknown as Partial<ServiceGetter>).get
  if (typeof getter !== 'function') return undefined
  try {
    return getter.call(ctx, name) as T | undefined
  } catch {
    return undefined
  }
}

/** System instruction: an explicit, result-only one-liner in the reply's language. */
export function summarySystemPrompt(maxChars: number): string {
  return [
    '你是一个极简的任务完成通知摘要助手。',
    `根据用户给出的任务标题和最终回复，用不超过 ${maxChars} 个字的一句话说明结果，使用最终回复的主要语言。`,
    '直接写用户需要知道的结果、结论、已完成的具体事项或下一步；保留关键对象、数字和结论，不要重复“任务完成”或任务标题。',
    '删掉寒暄、客套、复述指令、过程描述和空泛承诺（如“好的”“收到”“我这就回复你”“请稍等”），不要照抄没有信息量的话。',
    '只提取最终回复里真实出现的结果，不要编造未出现的结果、数字或结论。',
    '只输出摘要本身，不要引号、Markdown、前缀、编号或解释，不要以句号结尾。',
  ].join('\n')
}

/** Read one request body up to a hard byte limit. */
function readBody(req: IncomingMessage, limit: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    let done = false
    req.on('data', (chunk: Buffer) => {
      if (done) return
      size += chunk.length
      if (size > limit) {
        done = true
        reject(Object.assign(new Error('summary request body too large'), { code: 'TOO_LARGE' }))
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => { if (!done) resolve(Buffer.concat(chunks).toString('utf8')) })
    req.on('error', (error) => { if (!done) { done = true; reject(error) } })
  })
}

/** Pick the model's least reasoning effort so a 15-character summary stays fast. */
async function lowestReasoningEffort(
  llm: SummaryLlm,
  selection: DefaultModelSelection,
  signal: AbortSignal,
): Promise<string | undefined> {
  if (typeof llm.resolveModelInfo !== 'function') return selection.reasoningEffort
  try {
    const info = await llm.resolveModelInfo(selection.provider, selection.model, signal)
    return info?.reasoning?.efforts?.[0]?.id ?? selection.reasoningEffort
  } catch {
    return selection.reasoningEffort
  }
}

/**
 * Summarize one assistant reply with the current default model. Returns
 * `undefined` when no model is available, the deadline expires, the stream
 * fails, or the model returns no usable text.
 * @param ctx - host context carrying optional `llm` and `agentDefaultModel`.
 * @param text - final assistant reply text.
 * @param maxChars - inclusive character limit for the returned summary.
 * @param title - task title used as context for a result-oriented summary.
 */
export async function summarizeReply(ctx: Context, text: string, maxChars: number, title = ''): Promise<string | undefined> {
  const llm = serviceOf<SummaryLlm>(ctx, 'llm')
  const defaultModel = serviceOf<DefaultModelService>(ctx, 'agentDefaultModel')
  const selection = defaultModel?.currentSelection()
  if (llm === undefined || typeof llm.stream !== 'function' || selection === undefined) return undefined
  if (typeof selection.provider !== 'string' || selection.provider.length === 0
    || typeof selection.model !== 'string' || selection.model.length === 0) return undefined

  const controller = new AbortController()
  const timer = setTimeout(() => { controller.abort() }, SUMMARY_TIMEOUT_MS)
  timer.unref?.()
  try {
    const effort = await lowestReasoningEffort(llm, selection, controller.signal)
    if (controller.signal.aborted) return undefined
    const input = sliceChars(text, SUMMARY_MAX_INPUT_CHARS)
    const taskTitle = sliceChars(collapseWhitespace(title), SUMMARY_MAX_TITLE_CHARS)
    const promptText = taskTitle.length > 0
      ? `任务标题：${taskTitle}\n\n最终回复：\n${input}`
      : `最终回复：\n${input}`
    let raw = ''
    for await (const chunk of llm.stream({
      provider: selection.provider,
      model: selection.model,
      ...(effort === undefined ? {} : { reasoningEffort: effort }),
      system: summarySystemPrompt(maxChars),
      messages: [{ role: 'user', content: [{ type: 'text', text: promptText }] }],
      // Reasoning models spend tokens on hidden reasoning even at the lowest
      // effort; a 128-token cap left no room for the summary itself in a
      // real DeepSeek-V4.1-Flash test, so keep a generous budget.
      maxTokens: Math.max(512, maxChars * 16),
      signal: controller.signal,
    })) {
      if (chunk.type === 'text-delta' && typeof chunk.text === 'string') raw += chunk.text
      else if (chunk.type === 'finish' && (chunk.reason?.kind === 'error' || chunk.reason?.kind === 'aborted')) return undefined
    }
    const summary = normalizeSummary(raw, maxChars)
    return summary.length > 0 ? summary : undefined
  } catch (error) {
    console.warn('[dsh-session-notification] AI completion summary failed', error)
    return undefined
  } finally {
    clearTimeout(timer)
  }
}

/** Injectable summarizer for route tests. */
export type SummaryFunction = (text: string, maxChars: number, title?: string) => Promise<string | undefined>

/** Route dependencies; the real handler defaults to {@link summarizeReply}. */
export interface SummaryRouteDeps {
  summarize?: SummaryFunction
}

/**
 * Build the summary route handler. Requests must be POST JSON carrying the
 * plugin header; bodies are bounded, and any summarizer failure still answers
 * 200 with `summary: null` so the page can show its concise fallback.
 * @param ctx - host context for the default summarizer.
 * @param deps - injectable summarizer for tests.
 */
export function createSummaryHandler(
  ctx: Context,
  deps: SummaryRouteDeps = {},
): (req: IncomingMessage, res: ServerResponse) => void {
  const summarize = deps.summarize ?? ((text: string, maxChars: number, title?: string) => summarizeReply(ctx, text, maxChars, title ?? ''))
  const respond = (res: ServerResponse, status: number, payload?: unknown): void => {
    if (payload === undefined) { res.writeHead(status).end(); return }
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' }).end(JSON.stringify(payload))
  }
  return (req, res) => {
    void (async () => {
      if (req.method !== 'POST') { respond(res, 405); return }
      if (req.headers[SUMMARY_HEADER] !== SUMMARY_HEADER_VALUE) { respond(res, 403); return }
      const contentType = req.headers['content-type'] ?? ''
      if (!contentType.toLowerCase().startsWith('application/json')) { respond(res, 415); return }
      let body: string
      try {
        body = await readBody(req, SUMMARY_MAX_BODY_BYTES)
      } catch (error) {
        respond(res, (error as { code?: string }).code === 'TOO_LARGE' ? 413 : 400)
        return
      }
      let parsed: unknown
      try {
        parsed = JSON.parse(body)
      } catch {
        respond(res, 400)
        return
      }
      const record = typeof parsed === 'object' && parsed !== null ? parsed as Record<string, unknown> : {}
      const text = typeof record.text === 'string' ? record.text.trim() : ''
      const title = typeof record.title === 'string'
        ? sliceChars(collapseWhitespace(record.title), SUMMARY_MAX_TITLE_CHARS)
        : ''
      const maxChars = typeof record.maxChars === 'number' ? record.maxChars : Number.NaN
      if (text.length === 0 || text.length > SUMMARY_MAX_INPUT_CHARS
        || !Number.isInteger(maxChars) || maxChars < AI_SUMMARY_MIN_CHARS || maxChars > AI_SUMMARY_MAX_CHARS) {
        respond(res, 400)
        return
      }
      let summary: string | undefined
      try {
        summary = await summarize(text, maxChars, title)
      } catch (error) {
        console.warn('[dsh-session-notification] AI completion summary failed', error)
      }
      const normalized = summary === undefined ? '' : normalizeSummary(summary, maxChars)
      respond(res, 200, { summary: normalized.length > 0 ? normalized : null })
    })()
  }
}

/** The host web-server seam narrowed to exact route registration. */
interface SummaryRouteHost {
  register: (route: { kind: 'exact'; path: string; handler: (req: IncomingMessage, res: ServerResponse) => void }) => () => void
}

/**
 * Register the summary route once the host web server exists.
 * @param ctx - host context.
 * @param deps - injectable summarizer for tests.
 */
export function registerSummaryRoute(ctx: Context, deps: SummaryRouteDeps = {}): void {
  ctx.inject(['webServer'], (webCtx) => {
    const { webServer } = webCtx as unknown as { webServer?: SummaryRouteHost }
    if (webServer === undefined) return
    const dispose = webServer.register({ kind: 'exact', path: SUMMARY_ROUTE, handler: createSummaryHandler(ctx, deps) })
    webCtx.effect(() => dispose, 'dsh-session-notification: summary route')
  })
}
