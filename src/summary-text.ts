/**
 * Pure text helpers shared by the browser dispatcher and the host summary
 * route. No DOM, Node, or harness imports so both bundles can use them.
 */

/** Number of Unicode code points in one string. */
export function charLength(text: string): number {
  return Array.from(text).length
}

/** Keep at most `max` Unicode code points. */
export function sliceChars(text: string, max: number): string {
  const chars = Array.from(text)
  return chars.length <= max ? text : chars.slice(0, max).join('')
}

/** Collapse every whitespace run (including newlines) into one space and trim. */
export function collapseWhitespace(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

/**
 * Turn raw model output into a one-line notification summary: strip common
 * labels and wrapping quotes, drop trailing sentence punctuation, collapse
 * whitespace, and enforce the character limit.
 */
export function normalizeSummary(raw: string, maxChars: number): string {
  let text = collapseWhitespace(raw)
  text = text.replace(/^(?:摘要|总结|概括|summary)\s*[:：]\s*/i, '')
  text = text.replace(/^["'“”‘’`]+|["'“”‘’`]+$/g, '').trim()
  text = text.replace(/[。.!！?？…]+$/g, '').trim()
  return sliceChars(text, maxChars).trim()
}
