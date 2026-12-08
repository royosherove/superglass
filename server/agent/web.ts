import { hostsOf, WEB_STANDS } from '../../src/api/webStands'
import type { WebStand } from '../../src/api/webStands'

/**
 * What a turn's agent is given of the web (docs/agent.md, "The web").
 *
 * A request names one of three stands by its id, and nothing else of the web: no address, no host and no rule
 * comes from a field of a request. At "links" the hosts are read from the person's message, each held to the
 * letters a host is written in (src/api/webStands.ts), and a recipe that is given the web makes its own
 * arguments of them (./harnesses.ts). Nothing the drawing, a file or a page says is ever read for a host.
 */

/** What one turn is given: the sites of these hosts (none: no web at all), or all of the web. */
export type WebGiven = readonly string[] | 'all'

export const NO_WEB: WebGiven = []

/** True where a turn is given any of the web. */
export function givesWeb(web: WebGiven): boolean {
  return web === 'all' || web.length > 0
}

/** What a turn at `stand` is given: at "links" the hosts of its message, which may be none. */
export function webGiven(stand: WebStand, message: string): WebGiven {
  return stand === 'web' ? 'all' : stand === 'links' ? hostsOf(message) : NO_WEB
}

/** What a request's stand is asked with: whether its turn is about a tutorial, and whether the server answers this computer alone. */
export interface WebAsk {
  tutorial: boolean
  thisComputerOnly: boolean
}

/** A stand that is refused: the answer's status, its code and its sentence. */
export interface WebRefusal {
  status: 400 | 403
  code: 'unknown-web' | 'web-needs-this-computer'
  error: string
}

const NOT_THIS_COMPUTER =
  'The agent is given the web only by a server that answers this computer alone: a page is fetched from the computer the server runs on. This one was started with --host, so other computers can reach it: start it without --host, or choose "No web".'

/**
 * The stand a request names: the one door between a request and what an agent is given of the web. Left out,
 * it is "none": a sender that does not know the field is answered as it always was. A stand that gives some
 * web is refused, in a sentence: by a server that other computers can reach (whoever reaches it could have a
 * page fetched from where the server stands in its network, and be told what it says), for a turn about a
 * tutorial, and for a recipe that is given no web.
 */
export function chooseWeb(wanted: unknown, recipe: { name: string; web?: unknown }, ask: WebAsk): { stand: WebStand } | WebRefusal {
  if (wanted === undefined || wanted === null) return { stand: 'none' }
  const stand = WEB_STANDS.find((known) => known === wanted)
  const unknown = (error: string): WebRefusal => ({ status: 400, code: 'unknown-web', error })
  if (stand === undefined) return unknown('"web" must be "links" (the addresses in the message), "web" (the whole web) or "none".')
  if (stand === 'none') return { stand }
  if (!ask.thisComputerOnly) return { status: 403, code: 'web-needs-this-computer', error: NOT_THIS_COMPUTER }
  const without = 'leave "web" out, or send "none".'
  if (ask.tutorial) return unknown(`A turn about a tutorial is answered in words, with no web: ${without}`)
  if (recipe.web === undefined) return unknown(`${recipe.name} is given no web by this server: ${without}`)
  return { stand }
}
