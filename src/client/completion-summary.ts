/**
 * Browser-side client for the plugin's host summary route. Every failure
 * (offline host, missing model, timeout, malformed response) resolves to
 * `undefined`; the dispatcher then shows the concise title-only notification.
 */
import {
  SUMMARY_HEADER, SUMMARY_HEADER_VALUE, SUMMARY_MAX_INPUT_CHARS, SUMMARY_MAX_TITLE_CHARS, SUMMARY_ROUTE,
} from '../summary-route.ts'
import { collapseWhitespace, sliceChars } from '../summary-text.ts'

/** Abort a summary request slightly after the host's own 8-second deadline. */
export const SUMMARY_CLIENT_TIMEOUT_MS = 9500

/**
 * Ask the host to summarize one final assistant reply.
 * @param text - final assistant reply text.
 * @param maxChars - inclusive character limit.
 * @param title - task title, used as context so a vague reply still maps to the task.
 * @returns the summary, or undefined when it could not be produced.
 */
export async function summarizeCompletion(text: string, maxChars: number, title = ''): Promise<string | undefined> {
  if (typeof fetch !== 'function' || text.trim().length === 0) return undefined
  const controller = new AbortController()
  const timer = setTimeout(() => { controller.abort() }, SUMMARY_CLIENT_TIMEOUT_MS)
  try {
    const taskTitle = sliceChars(collapseWhitespace(title), SUMMARY_MAX_TITLE_CHARS)
    const response = await fetch(SUMMARY_ROUTE, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        [SUMMARY_HEADER]: SUMMARY_HEADER_VALUE,
      },
      body: JSON.stringify({
        text: sliceChars(text, SUMMARY_MAX_INPUT_CHARS),
        maxChars,
        ...(taskTitle.length > 0 ? { title: taskTitle } : {}),
      }),
      signal: controller.signal,
    })
    if (!response.ok) return undefined
    const data = await response.json() as { summary?: unknown }
    return typeof data.summary === 'string' && data.summary.length > 0 ? data.summary : undefined
  } catch {
    return undefined
  } finally {
    clearTimeout(timer)
  }
}
