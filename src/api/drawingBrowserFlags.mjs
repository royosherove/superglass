/**
 * The flags that the browser of an export is started with, beside those of its graphics: what the browser asks
 * of a network by itself is switched off, and every host but the one that the app is served on is resolved to
 * nothing. No other module writes one of them.
 *
 * A plain module that starts no program and reads no environment, so that the server, a config and a script
 * load the same flags as they stand.
 */

/**
 * What the browser asks of a network by itself, switched off. Each with the words of the list of switches
 * (https://peter.sh/experiments/chromium-command-line-switches/):
 * - "Disable several subsystems which run network requests in the background."
 * - "Disables Domain Reliability Monitoring."
 * - "Don't send hyperlink auditing pings"
 * - "Don't use a proxy server, always make direct connections." (the first sentence of its line there; see also
 *   https://www.chromium.org/developers/design-documents/network-settings/). A proxy resolves a name itself,
 *   where the rule of hosts is not asked.
 */
const OWN_ASKS_OFF = Object.freeze(['--disable-background-networking', '--disable-domain-reliability', '--no-pings', '--no-proxy-server'])

/**
 * The rule that resolves every host to nothing but the one that is let through
 * (https://www.chromium.org/developers/design-documents/network-stack/socks-proxy/). It holds for a host that is
 * written in numbers as for a name.
 */
const onlyHost = (host) => `--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE ${host}`

/** A name of a host, an address of version four among them: labels of letters, digits, hyphens and underscores, none with a hyphen at an end. */
const NAME = /^(?=.{1,253}$)[a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9_])?(?:\.[a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9_])?)*\.?$/
/** An address of version six as a URL holds it, in its brackets. */
const VERSION_SIX = /^\[[0-9a-f:.]{2,45}\]$/

const NOT_READ = 'The browser that draws an export is started for the host of the app, and the address of this server names none that it can read'

/**
 * The host of an address of the app as the browser reads it: in small letters, an address of version four in
 * its four numbers, one of version six without its brackets (the rule of hosts names it so). Nothing where the
 * address is no plain `http://host:port`.
 */
function hostOfApp(address) {
  if (!URL.canParse(address)) return undefined
  const { protocol, username, password, hostname, pathname, search, hash } = new URL(address)
  if (protocol !== 'http:' || username || password || pathname !== '/' || search || hash) return undefined
  if (VERSION_SIX.test(hostname)) return hostname.slice(1, -1)
  return NAME.test(hostname) ? hostname : undefined
}

/**
 * The flags for the browser that draws the app served on this address, to stand behind every other flag (of
 * two switches of one name the browser keeps the last); or the sentence of why none is made, where the address
 * names no host that can be read. A flag holds no letter of the address but those of the host that was read.
 */
export function drawingBrowserFlags(appAddress) {
  const host = hostOfApp(appAddress)
  return host === undefined ? { refused: `${NOT_READ}.` } : { flags: [...OWN_ASKS_OFF, onlyHost(host)] }
}
