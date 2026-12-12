import type { IncomingMessage } from 'node:http'

/**
 * Whether a request comes from the app this server serves, or from a program. A browser says which page a
 * request comes from: `Origin` (on every POST and DELETE, and on anything sent to another origin) and
 * `Sec-Fetch-Site`. The server lets in every page served from this machine; a route that asks this lets in
 * only a page that was served from the very address the request is sent to: the app itself, or a dev server
 * that passes `/api` on to this one (it keeps the page's `Host`). Programs (the CLI, a script, curl) send
 * neither header.
 */
export function fromOwnPage(req: IncomingMessage): boolean {
  const site = req.headers['sec-fetch-site']
  if (site !== undefined && site !== 'same-origin' && site !== 'none') return false
  const { origin, host } = req.headers
  if (origin === undefined) return true
  return host !== undefined && origin.replace(/^https?:\/\//i, '').toLowerCase() === host.toLowerCase()
}

/** True for an address of this computer's own loopback interface, as a socket says it. */
export function isLoopback(address: string | undefined): boolean {
  return address !== undefined && (address === '::1' || /^(::ffff:)?127(\.\d{1,3}){3}$/.test(address))
}

/** Why a request is not taken for a person's own press in the app. */
export type PressRefusal = 'needs-this-computer' | 'needs-the-app'

/**
 * Why a request cannot stand for a press that a person made in the app this server serves; null where it can.
 * For a route that does, on the person's computer, what only they should begin: the server answers this
 * computer alone, the request came from this computer, and it names the app's own page as where it comes from.
 * A program names no page. One that writes a browser's headers itself is taken for the page: no header can
 * tell the two apart, so such a route holds itself to limits of its own as well.
 */
export function pressRefusal(req: IncomingMessage, thisComputerOnly: boolean): PressRefusal | null {
  if (!thisComputerOnly || !isLoopback(req.socket.remoteAddress)) return 'needs-this-computer'
  if (req.headers.origin === undefined || !fromOwnPage(req)) return 'needs-the-app'
  return null
}
