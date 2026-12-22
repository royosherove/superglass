import { show } from '../src/api/fields'

/** A part of an address that a parser of addresses folds away: one dot or two, each written out or as `%2e`. */
const FOLDED_PART = /^(?:\.|%2e){1,2}$/i

/**
 * What names a server before the path of an address, as a parser of addresses reads it: a scheme and a host,
 * or a host after slashes alone. With a scheme of the web, and with none, every slash before the host is
 * skipped; with any other scheme the host follows exactly two, and a third one begins the path. A part of dots
 * after three slashes or more is not taken for a host: it stays in the parts, the part of dots that it is.
 */
const SCHEME_AND_HOST = /^(?:(?:(?:https?|wss?|ftp):)?[\\/]{3,}(?!(?:\.|%2e){1,2}(?:[\\/]|$))|(?:[a-z][a-z0-9+.-]*:)?[\\/]{2})[^\\/]*/i

/**
 * The parts of the path of an address as they were written, where one of them is a part of dots. A parser of
 * addresses folds such a part away ("/api/diagrams/./ops" is read as "/api/diagrams/ops"); read as it was
 * written, the part stays the name that it is. None for an address without such a part, which is every
 * address that a browser or a client of the app sends: they fold before they send.
 */
function partsWithDotsAsWritten(address: string): string[] | undefined {
  // As the parser reads: a tab and a line break count for nothing, the path ends at the first ? or #, and a backslash parts it as a slash does.
  const parts = address
    .replace(/[\t\n\r]/g, '')
    .split(/[?#]/, 1)[0]
    .replace(SCHEME_AND_HOST, '')
    .split(/[\\/]/)
  return parts.some((part) => FOLDED_PART.test(part)) ? parts : undefined
}

/**
 * Where an address leads: to the page's files, to a route under /api by the parts that follow `api`, or
 * nowhere.
 */
export type AddressLeads = { to: 'page' } | { to: 'route'; parts: string[] } | { to: 'nowhere' }

/**
 * Reads an address once, for whoever asks whether it is under /api and for whoever finds its route. `folded`
 * is its path as a parser of addresses gives it. An address that is not under /api once folded leads to the
 * page. One that is leads to a route by its parts as they were written, where one is a part of dots; and
 * nowhere where, written, it does not begin with `api`: no route is found from parts that only folding
 * brought under /api.
 */
export function whereAddressLeads(written: string, folded: string): AddressLeads {
  if (folded !== '/api' && !folded.startsWith('/api/')) return { to: 'page' }
  const [first, ...parts] = (partsWithDotsAsWritten(written) ?? folded.split('/')).filter(Boolean)
  return first === 'api' ? { to: 'route', parts } : { to: 'nowhere' }
}

/** Where the routes of the app are written down: what the sentence of a route that is not there ends with. */
const SEE_THE_ENDPOINTS = 'See docs/api.md for the endpoints.'

/** The sentence that says that nothing answers at an address, named as it is to stand in it, and where to look. */
const nothingThere = (method: string, named: string, see = SEE_THE_ENDPOINTS): string => `There is no ${method} ${named}. ${see}`

/**
 * What is answered where no route is found at an address. The address is named as `show` names a value: sixty
 * letters of it at the most, on one line and in letters alone, in quotation marks. An address that `show`
 * leaves as it is stands bare; unless it ends in a dot, which the marks keep apart from the full stop: two
 * dots are not read as three. `see` is where to look, where a route has a nearer place than the page of the
 * endpoints.
 */
export function noRouteSaid(method: string, address: string, see?: string): string {
  const shown = show(address)
  return nothingThere(method, shown === `"${address}"` && !address.endsWith('.') ? address : shown, see)
}

/** What is answered for an address that leads nowhere: it is named as it was written, short and in letters alone. */
export const leadsNowhereSaid = (method: string, written: string): string => nothingThere(method, show(written))
