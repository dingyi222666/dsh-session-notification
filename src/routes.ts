export const RAISE_ROUTE = '/__session-notification/raise'

export const SUMMARY_ROUTE = '/__session-notification/summary'

export interface CompletionSummaryRequest {
  title: string
  detail: string
  maxChars: number
  locale?: string
}

export interface CompletionSummaryResponse {
  summary: string | null
}
