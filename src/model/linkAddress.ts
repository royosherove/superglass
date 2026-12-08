/**
 * The web address of a linked diagram, read by its text alone.
 *
 * A diagram may be linked by an address of the web, and the server downloads it for the person. Before anything
 * is asked of the network the address is held to the rules below. The page reads it to say early, in plain
 * words, why an address is not taken; the server reads it again and takes only the spelling kept here. Where a
 * host's name leads is not known from its text: the server looks that up before it connects (server/outside.ts).
 */

import { NAME } from '../name.mjs'

/** The longest address taken, in characters, as it was typed and as it is kept. */
export const LINK_ADDRESS_MOST = 2000

/** Why an address is not taken, in the order the rules are asked. */
export type LinkAddressRule = 'too-long' | 'unseen' | 'not-https' | 'unreadable' | 'credentials' | 'port' | 'number' | 'trailing-dot' | 'local-name' | 'no-dot' | 'host-letters'

/** Each rule in a sentence for the person who typed the address. */
export const LINK_ADDRESS_SAYS: Record<LinkAddressRule, string> = {
  'too-long': 'The address is longer than 2,000 characters.',
  unseen: 'The address has a space, a line break or a character that cannot be seen.',
  'not-https': 'The address of a linked diagram begins with https://.',
  unreadable: 'This is not an address that can be opened.',
  credentials: `The address carries a name or a password before its host. ${NAME.display} sends neither.`,
  port: 'The address names a port. A linked diagram is asked for on the usual port of https alone.',
  number: 'The address names its host by numbers. The host of a linked diagram has a name.',
  'trailing-dot': 'The name of the host ends in a dot. Write it without the dot.',
  'local-name': 'The host is this computer or one of a private network. A linked diagram comes from the web.',
  'no-dot': 'The name of the host has no dot, so it is no name of the web.',
  'host-letters': 'The name of the host is not one a host can have. Each part between its dots is 1 to 63 letters, digits, hyphens or underscores, and the whole name is 253 characters at the most.',
}

export interface LinkAddress {
  /** The address in the URL parser's own spelling, without a fragment: what is shown, asked for and compared. */
  address: string
  /** Its host as the parser spells it: lower case and ASCII, so a letter that looks like another shows as `xn--…`. */
  host: string
}

/** Typed as https before any parser reads it: a parser takes `https:/x` and `https:\\x` for addresses too. */
const TYPED_HTTPS = /^https:\/\//i

/** A space, a line break, or a character nobody sees: a control or a format character, one with no meaning yet, one of private use, half of a pair. */
const UNSEEN = /[\s\p{Cc}\p{Cf}\p{Cn}\p{Co}\p{Cs}]/u

/** Names that never leave this computer or its own network: each by itself, and every host under it. */
const LOCAL_NAMES = ['localhost', 'local', 'localdomain', 'lan', 'internal', 'home.arpa']

/**
 * The parser writes every address given by numbers in one of two ways, however it was typed (decimal,
 * hexadecimal, octal, fewer than four parts, full-width digits): IPv6 in brackets, IPv4 as parts of digits.
 */
const isNumber = (host: string): boolean => host.startsWith('[') || /(^|\.)\d+$/.test(host)

const isLocalName = (host: string): boolean => LOCAL_NAMES.some((name) => host === name || host.endsWith(`.${name}`))

/**
 * A host's name as the web writes one: parts of 1 to 63 letters, digits, hyphens or underscores between its
 * dots, and 253 characters in all. The parser lets more through: a part with nothing in it, a quote, a brace,
 * and `*`, which a certificate for every host under a name would answer to.
 */
const HOST_NAME = /^(?=.{1,253}$)[a-z0-9_-]{1,63}(\.[a-z0-9_-]{1,63})*$/

function hostRefusal(host: string): LinkAddressRule | null {
  if (isNumber(host)) return 'number'
  if (host.endsWith('.')) return 'trailing-dot'
  if (isLocalName(host)) return 'local-name'
  if (!host.includes('.')) return 'no-dot'
  return HOST_NAME.test(host) ? null : 'host-letters'
}

/**
 * The address as it is kept, or the first rule that refuses it. It never throws. Taken: `https` typed as such,
 * on its usual port, with no name or password, to a host that has a name of the web. The fragment is cut: it is
 * never sent to a host.
 */
export function readLinkAddress(typed: string): LinkAddress | { refused: LinkAddressRule } {
  if (typed.length > LINK_ADDRESS_MOST) return { refused: 'too-long' }
  if (UNSEEN.test(typed)) return { refused: 'unseen' }
  if (!TYPED_HTTPS.test(typed)) return { refused: 'not-https' }
  let url: URL
  try {
    url = new URL(typed)
  } catch {
    return { refused: 'unreadable' }
  }
  if (url.username !== '' || url.password !== '') return { refused: 'credentials' }
  if (url.port !== '') return { refused: 'port' }
  const refused = hostRefusal(url.hostname)
  if (refused) return { refused }
  url.hash = ''
  return url.href.length > LINK_ADDRESS_MOST ? { refused: 'too-long' } : { address: url.href, host: url.hostname }
}
