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
 * One clause consisting only of an acknowledgement, greeting, or a promise to
 * answer/act later. Such clauses carry no result and must not become the tail
 * of a completion notification.
 */
const FILLER_CLAUSE = new RegExp(
  '^(?:'
  + '(?:好的?|好呀|好嘞|嗯+|哦+|收到|明白(?:了)?|知道了|了解(?:了)?|没问题|可以|当然(?:可以)?|行)'
  + '|(?:请)?稍等(?:一下|片刻)?'
  + '|(?:我|这边)?(?:这就|马上|立刻|现在|尽快)?(?:来|过去|回来)'
  + '|(?:我|这边)?(?:这就|马上|立刻|现在|尽快)?(?:来|去)?(?:回复你|回答你|告诉你|回复一下|处理(?:一下)?|处理这件事|给你回复|为你处理|帮你(?:处理|看看|看一下))'
  + '|(?:我|这边)?(?:会|将)(?:尽快|马上|立刻)?(?:回复你|回答你|告诉你|处理)'
  + '|正在(?:处理|生成|准备|回复)(?:中)?'
  + '|ok(?:ay)?|sure|alright|got it|understood|certainly|of course|sounds good'
  + '|(?:please )?wait(?: a moment)?|one moment|just a moment'
  + '|(?:i(?:\'ll| will)|let me|i am going to|i\'m going to)\\s+(?:reply|respond|answer|tell you|handle (?:it|that)|take care of (?:it|that)|do (?:it|that))(?: to you)?(?: now| shortly| right away| in a moment)?'
  + ')$',
  'i',
)

/**
 * Whether a reply consists solely of conversational filler — acknowledgements
 * and/or promises to reply later — with no actual result to report.
 * Examples: `好的，我这就回复你。`, `收到，马上处理。`, `Sure, I'll answer now.`
 */
export function isFillerReply(text: string): boolean {
  const cleaned = collapseWhitespace(text).replace(/^["'“”‘’`]+|["'“”‘’`]+$/g, '').trim()
  if (cleaned.length === 0) return true
  const clauses = cleaned.split(/[，,。.!！?？~～、;；:：]+/u).map(clause => clause.trim()).filter(Boolean)
  return clauses.length > 0 && clauses.every(clause => FILLER_CLAUSE.test(clause))
}

/**
 * Turn raw model output into a one-line notification summary: strip common
 * labels and wrapping quotes, drop trailing sentence punctuation, collapse
 * whitespace, and enforce the character limit.
 */
export function normalizeSummary(raw: string, maxChars: number): string {
  let text = collapseWhitespace(raw)
  text = text.replace(/^(?:摘要|总结|概括|结果|结论|任务完成|summary|result)\s*[:：]\s*/i, '')
  text = text.replace(/^["'“”‘’`]+|["'“”‘’`]+$/g, '').trim()
  text = text.replace(/[。.!！?？…]+$/g, '').trim()
  return sliceChars(text, maxChars).trim()
}
