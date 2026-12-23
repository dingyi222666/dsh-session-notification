/**
 * Shared contract between the browser half and the host half for AI completion
 * summaries. Kept free of Node imports because the browser bundle imports it.
 */

/** Same-origin route the page calls to summarize one final assistant reply. */
export const SUMMARY_ROUTE = '/__session-notification/summarize'

/** Request header proving the call came from this plugin's page code. */
export const SUMMARY_HEADER = 'x-dsh-session-notification'
export const SUMMARY_HEADER_VALUE = 'summarize'

/** Upper bound on the reply text sent for summarization, in characters. */
export const SUMMARY_MAX_INPUT_CHARS = 8000

/** Upper bound on the task title sent as summary context, in characters. */
export const SUMMARY_MAX_TITLE_CHARS = 120
