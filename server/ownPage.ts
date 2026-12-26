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

/**
 * The page that loads a request as a picture, a script or a frame, where the browser says that the page is of
 * another site (`Sec-Fetch-Site: cross-site`): such a request names no `Origin`, so the page is the one its
 * `Referer` names, or words where the page keeps its address back. To a browser `localhost` and `127.0.0.1`
 * are two sites, so the page may be one of this computer. Undefined for every other request: a program's, a
 * page's of this site, and an address that a person opened (`Sec-Fetch-Dest: document`: a link they pressed).
 */
export function pageThatLoads(req: IncomingMessage): string | undefined {
  if (req.headers['sec-fetch-site'] !== 'cross-site' || req.headers['sec-fetch-dest'] === 'document') return undefined
  const { referer } = req.headers
  return referer !== undefined && URL.canParse(referer) ? new URL(referer).origin : 'a page of another site'
}

/** True for an address of this computer's own loopback interface, as a socket says it. */
export function isLoopback(address: string | undefined): boolean {
  return address !== undefined && (address === '::1' || /^(::ffff:)?127(\.\d{1,3}){3}$/.test(address))
}

/**
 * Whether a browser says that a page of the address asked sent a request: it writes `Sec-Fetch-Site: same-origin`
 * or an `Origin`, and that names the page. A program writes neither, and a browser writes `Sec-Fetch-Site: none`
 * and no `Origin` where somebody opened the address itself.
 */
export const browserSaysOwnPage = (req: IncomingMessage): boolean => (req.headers['sec-fetch-site'] === 'same-origin' || req.headers.origin !== undefined) && fromOwnPage(req)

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

/**
 * Why a request cannot stand for a list that the app's own page reads on the person's computer; null where it
 * can. As `pressRefusal`, for a GET: a browser writes no `Origin` on a GET to the address of its own page, so
 * the page is the one that `Sec-Fetch-Site: same-origin` or an `Origin` names.
 */
export function listRefusal(req: IncomingMessage, thisComputerOnly: boolean): PressRefusal | null {
  if (!thisComputerOnly || !isLoopback(req.socket.remoteAddress)) return 'needs-this-computer'
  return browserSaysOwnPage(req) ? null : 'needs-the-app'
}
