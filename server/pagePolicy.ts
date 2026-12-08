/**
 * What the app's page may load, whom it may call and who may show it in a frame. The server sends these headers
 * with every page and every file of the built app (static.ts). The browser holds the page to them, and a worker
 * that is fetched by its address to the ones its own file came with.
 *
 * What the policy closes:
 * - Loading and calling. The page gets its own address, and what it already holds (`data:` and `blob:`
 *   addresses): no fetch, picture, font, film, script, style sheet, frame or worker of another host. The text
 *   renderer of the 3D scene, for one, asks a public CDN for a font when it is handed a character its font
 *   lacks (src/scene/fonts.ts).
 * - A `<base>` element and a form's post, which the line above does not cover. The app has neither.
 * - Being framed. Only a page of the app's own address may show the app in a frame, so no other site can lay
 *   it unseen over its own buttons and have a person press the app's. `X-Frame-Options` says the same to a
 *   browser that reads the older header alone.
 *
 * What it leaves open:
 * - A WebSocket to any address, on purpose: the live feed connects to the address a person types
 *   (src/sim/liveFeed.ts).
 * - Scripts. Inline scripts, inline styles and `eval` are allowed as they were. So it is no guard against a
 *   script that has got into the page: such a script can still send out what it reads, through that WebSocket
 *   for one, or by sending the window to another address.
 */
const LINES = [
  "default-src 'self' data: blob: 'unsafe-inline' 'unsafe-eval'",
  "connect-src 'self' data: blob: ws: wss:",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'self'",
]

/** The headers that carry the policy. */
export const POLICY_HEADERS = { 'Content-Security-Policy': LINES.join('; '), 'X-Frame-Options': 'SAMEORIGIN' }
