/**
 * What a chat's agent may be given of the web (docs/agent.md, "The web"): the three stands by the ids a turn's
 * request names, and the hosts a person's message names, which is all of the web the first stand gives. The
 * server reads both (server/agent/web.ts); the page sends the id (src/ui/agent/webReach.ts).
 */

/** The three stands: the pages whose addresses stand in the person's own message, the whole web, none of it. */
export const WEB_STANDS = ['links', 'web', 'none'] as const
export type WebStand = (typeof WEB_STANDS)[number]

/** The most sites one message names for its turn: the first ones. */
export const MOST_HOSTS = 20

/** An address as a person pastes it, up to where its host and port end: at a stroke, a question, a mark, a space, a bracket or a quote. */
const ADDRESS = /https?:\/\/([^\s/?#<>"'`()[\]{}\\|^]+)/gi

/** What a sentence puts after an address that ends it. */
const SENTENCE_END = /[.,;:!]+$/

/**
 * A host as it may stand in a program's rule: labels of letters, digits and hyphens with dots between them,
 * two labels at the least. So no star (a rule reads one as "every site"), no bracket, comma or space (they end
 * a rule), no leading dash (an option), and no name that only this computer knows.
 */
const HOST = /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/

/**
 * An address by its numbers, as the network writes every spelling of one (`0x7f.1` is `127.0.0.1`): its last
 * label is digits alone, which no site's name is. Such an address names a computer, not a site: this one, one
 * of its own network, or the service a cloud machine keeps its keys behind. A pasted link never opens one.
 */
const BY_ITS_NUMBERS = /(?:^|\.)\d+$/

/**
 * A name that only a person's own network answers: this computer by another name, a router, a printer, the
 * service a cloud machine keeps its keys behind. A pasted link never opens one. A machine of that network may
 * still have a name of the web's own: nothing here can tell such a name from a site's.
 */
const OF_ONES_OWN_NETWORK = /(?:^|\.)(?:localhost|local|localdomain|lan|internal|home\.arpa)$/

/** The host an address would be asked of, as the network writes it (lower case, another alphabet in its ASCII form), or null where it is none a rule may hold. */
function hostOf(authority: string): string | null {
  try {
    const host = new URL(`https://${authority.replace(SENTENCE_END, '')}`).hostname.replace(/\.$/, '')
    return HOST.test(host) && !BY_ITS_NUMBERS.test(host) && !OF_ONES_OWN_NETWORK.test(host) ? host : null
  } catch {
    return null
  }
}

/**
 * The hosts of the `http://` and `https://` addresses that stand in a person's message, each once, in the
 * order they stand, `MOST_HOSTS` at the most. The message alone is read: it is the one text of a turn that is
 * the person's own word.
 */
export function hostsOf(message: string): string[] {
  const hosts: string[] = []
  for (const [, authority] of message.matchAll(ADDRESS)) {
    const host = hostOf(authority)
    if (host !== null && !hosts.includes(host)) hosts.push(host)
    if (hosts.length === MOST_HOSTS) break
  }
  return hosts
}

/** Where an address begins, as `ADDRESS` reads one. */
const ADDRESS_START = /(https?):\/\//gi

/**
 * A text with every address in it broken by a space after its colon ("https: //example.com"): a person still
 * reads the address, and `hostsOf` takes no host of it. For words the app writes into a message for the person
 * (a suggestion, a question that quotes a shape's name): only an address the person wrote, or mended,
 * themselves gives the agent a site.
 */
export function addressesBroken(text: string): string {
  return text.replace(ADDRESS_START, '$1: //')
}

/**
 * Whatever reads as an address, from where it begins to the white space that ends it, so that its path, its
 * question and its mark go with its host: one with a scheme of any kind, together with what is written against
 * it ("https://…", "ftp://…"), and an `http(s)` one with white space after its colon, as `addressesBroken`
 * leaves one and as a line break in a pasted link does, with every further address that is broken so inside
 * it (an address that carries another in its question); one that begins "www."; and a dotted name with a path
 * ("example.com/tips"). Each alternative begins a try only where a run begins (of anything but white space
 * for the first; of letters, digits, dots and hyphens for the last) and reads that run once: a long text takes
 * time by its length, never by the square of it.
 */
const WHOLE_ADDRESS = /(?:^|\s)\S*(?::|https?:\s)\/\/\S*(?:(?<=https?:)\s\/\/\S*)*|\bwww\.\S+|(?:^|[^\w.-])\.*[\w-]+(?:\.+[\w-]+)+\/\S*/gi

/**
 * A text without its addresses, a space where each stood (never nothing: the words on its two sides must not
 * join into one). What is left is the words a person wrote around their links.
 */
export function withoutAddresses(text: string): string {
  return text.replace(WHOLE_ADDRESS, ' ')
}
