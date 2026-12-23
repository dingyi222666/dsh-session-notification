import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Context } from '@deepseek-ai/cordis'
import { AuxiliaryModel, type AuxiliarySlot } from '@deepseek-ai/dsh-auxiliary-model'
import type {} from '@deepseek-ai/dsh-agent-default-model'
import type {} from '@deepseek-ai/dsh-host-webserver'
import { BlockAssembler, createUserMessage, type ContextFormed, type GenerateOptions, type Message } from '@deepseek-ai/dsh-llm'
import { SUMMARY_ROUTE, type CompletionSummaryRequest, type CompletionSummaryResponse } from './routes.ts'
import { normalizeAiSummaryMaxChars } from './settings.ts'

declare module '@deepseek-ai/dsh-llm/types' {
  interface LlmRequestPurposeMap {
    'session-notification-summary': true
  }
}

declare module '@deepseek-ai/dsh-llm' {
  interface MessageSourceMap {
    'dsh-session-notification': { kind: 'dsh-session-notification' } & ContextFormed
  }
}

export const SUMMARY_TASK_ID = 'session-notification-summary'
export const SUMMARY_TIMEOUT_MS = 8_000
export const SUMMARY_MAX_BODY_BYTES = 64 * 1024
export const SUMMARY_MAX_INPUT_CHARS = 3_000
export const SUMMARY_MAX_OUTPUT_TOKENS = 160

const CJK_CHAR = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u
const TOKEN_PATTERN = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]|[^\s\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]+/gu
const SURROUNDING_QUOTES = /^["'`「『“‘]+|["'`」』”’]+$/g
const TRAILING_NOISE = /[\s,;:，；：、\-—–/]+$/

export type CompletionSummarizer = (
  input: CompletionSummaryRequest,
  signal: AbortSignal,
) => Promise<string | null>

export interface SummaryHandlerOptions {
  timeoutMs?: number
  maxBodyBytes?: number
}

function isCjk(text: string): boolean {
  return CJK_CHAR.test(text)
}

/** Count summary units: 1 per CJK character, 1 per non-CJK word. */
export function countSummaryUnits(text: string): number {
  const matches = text.match(TOKEN_PATTERN)
  return matches === null ? 0 : matches.length
}

/** Clean model output into a single plain-text line bounded by maxChars units. */
export function normalizeSummaryText(raw: string, maxChars: number): string | null {
  const limit = normalizeAiSummaryMaxChars(maxChars)
  const cleaned = raw
    .replace(/```[\s\S]*?```/g, match => match.replace(/```[^\n]*\n?|```/g, ' '))
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/^[\s>#*\-•·]+/gm, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(SURROUNDING_QUOTES, '')
    .trim()
  if (cleaned.length === 0) return null

  const matches = [...cleaned.matchAll(TOKEN_PATTERN)]
  if (matches.length <= limit) return cleaned

  const last = matches[limit - 1]
  const end = (last.index ?? 0) + last[0].length
  const truncated = cleaned.slice(0, end).replace(TRAILING_NOISE, '').trim()
  return truncated.length > 0 ? `${truncated}…` : null
}

function clipInput(text: string, maxChars: number): string {
  const collapsed = text.replace(/\r\n/g, '\n').trim()
  return collapsed.length <= maxChars ? collapsed : collapsed.slice(0, maxChars)
}

function buildPrompts(input: CompletionSummaryRequest): { system: string; user: string } {
  const limit = normalizeAiSummaryMaxChars(input.maxChars)
  const preferCjk = isCjk(`${input.title} ${input.detail}`) || input.locale?.toLowerCase().startsWith('zh') === true
  const unit = preferCjk ? `${limit} Chinese characters` : `${limit} words`
  const system = [
    'Summarize the completed agent task for an OS notification.',
    `Output ONE concise plain-text line within ${unit} stating the concrete result or key finding.`,
    'Match the language of the input. No markdown, quotes, labels, prefixes, or filler.',
    'State only facts present in the input.',
  ].join(' ')
  const title = clipInput(input.title, 200)
  const detail = clipInput(input.detail, SUMMARY_MAX_INPUT_CHARS)
  const user = title.length > 0 ? `Task: ${title}\n\nFinal reply:\n${detail}` : `Final reply:\n${detail}`
  return { system, user }
}

/** Execute one completion-summary LLM call using the bound dsh 0.4 auxiliary slot. */
export async function summarizeCompletion(
  ctx: Context,
  slot: AuxiliarySlot,
  input: CompletionSummaryRequest,
  signal: AbortSignal,
): Promise<string | null> {
  const detail = input.detail.trim()
  if (detail.length === 0) return null
  const llm = ctx.get('llm')
  if (llm === undefined) return null

  signal.throwIfAborted()
  const { route, configure } = await slot.resolve(
    async () => ctx.get('agentDefaultModel')?.currentSelection(),
    signal,
  )
  const { system, user } = buildPrompts({ ...input, detail })
  const call = await llm.prepareCall({ ...route, maxTokens: SUMMARY_MAX_OUTPUT_TOKENS }, signal, configure)
  const messages: Message[] = [createUserMessage({
    content: [{ type: 'text', text: user }],
    source: { kind: 'dsh-session-notification' },
  })]
  const options: GenerateOptions = {
    ...call.config,
    messages,
    system,
    purpose: 'session-notification-summary',
    signal,
  }

  const assembler = new BlockAssembler()
  for await (const chunk of call.stream(options)) {
    signal.throwIfAborted()
    assembler.push(chunk)
  }
  signal.throwIfAborted()
  if (assembler.finish.kind !== 'stop' && assembler.finish.kind !== 'max-tokens') return null

  const text = assembler.blocks()
    .filter((block): block is Extract<typeof block, { type: 'text' }> => block.type === 'text')
    .map(block => block.text)
    .join('')
  return normalizeSummaryText(text, input.maxChars)
}

async function readJsonBody(req: IncomingMessage, maxBytes: number): Promise<unknown> {
  const chunks: Buffer[] = []
  let total = 0
  for await (const chunk of req) {
    const buf = typeof chunk === 'string' ? Buffer.from(chunk) : chunk as Buffer
    total += buf.length
    if (total > maxBytes) {
      const error = new Error('payload too large') as Error & { status?: number }
      error.status = 413
      throw error
    }
    chunks.push(buf)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown
  } catch {
    const error = new Error('invalid json') as Error & { status?: number }
    error.status = 400
    throw error
  }
}

function sendJson(res: ServerResponse, status: number, payload: CompletionSummaryResponse): void {
  if (res.writableEnded) return
  res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(payload))
}

export function createSummaryHandler(
  summarize: CompletionSummarizer,
  options: SummaryHandlerOptions = {},
): (req: IncomingMessage, res: ServerResponse) => Promise<void> {
  const timeoutMs = options.timeoutMs ?? SUMMARY_TIMEOUT_MS
  const maxBodyBytes = options.maxBodyBytes ?? SUMMARY_MAX_BODY_BYTES

  return async (req, res) => {
    if (req.method !== 'POST') {
      res.writeHead(405).end()
      return
    }
    let raw: unknown
    try {
      raw = await readJsonBody(req, maxBodyBytes)
    } catch (error) {
      const status = (error as { status?: number }).status ?? 400
      res.writeHead(status).end()
      return
    }
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      res.writeHead(400).end()
      return
    }
    const body = raw as Record<string, unknown>
    const detail = typeof body.detail === 'string' ? body.detail.trim() : ''
    if (detail.length === 0) {
      sendJson(res, 200, { summary: null })
      return
    }

    const request: CompletionSummaryRequest = {
      title: typeof body.title === 'string' ? body.title : '',
      detail,
      maxChars: normalizeAiSummaryMaxChars(body.maxChars),
      ...(typeof body.locale === 'string' ? { locale: body.locale } : {}),
    }

    const clientClosed = new AbortController()
    const onClose = () => {
      if (!res.writableEnded) clientClosed.abort()
    }
    res.on('close', onClose)
    try {
      const signal = AbortSignal.any([clientClosed.signal, AbortSignal.timeout(timeoutMs)])
      const summary = await summarize(request, signal)
      sendJson(res, 200, { summary: summary === null ? null : normalizeSummaryText(summary, request.maxChars) })
    } catch {
      sendJson(res, 200, { summary: null })
    } finally {
      res.off('close', onClose)
    }
  }
}

export function registerCompletionSummary(ctx: Context): void {
  const slot = AuxiliaryModel.bindSlot(ctx, {
    id: SUMMARY_TASK_ID,
    defaultModel: 'auxiliary',
    defaultEffort: 'lowest',
    label: {
      en: 'Notification summaries',
      zh: '通知摘要',
    },
  }, 'bundle')

  ctx.inject(['webServer'], (webCtx) => {
    if (webCtx.webServer === undefined) return
    const handler = createSummaryHandler((input, signal) => summarizeCompletion(webCtx, slot, input, signal))
    const dispose = webCtx.webServer.register({ kind: 'exact', path: SUMMARY_ROUTE, handler })
    webCtx.effect(() => dispose, 'dsh-session-notification: summary route')
  })
}
