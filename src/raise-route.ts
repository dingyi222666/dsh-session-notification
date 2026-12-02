/**
 * The one name both halves of this plugin share: the host route a desktop page
 * calls to ask for a window raise. It lives apart from the host implementation
 * because the browser bundle must not pull in `node:child_process`.
 */

/** Raise route pathname; the shell serves only `/`, `/index.html` and `/assets/*` itself. */
export const RAISE_ROUTE = '/__session-notification/raise'
