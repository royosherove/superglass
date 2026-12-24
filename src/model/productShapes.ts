/**
 * The shapes that name a product, each with the words that are its own: a named service, a service of a cloud maker, a named always-on agent. Such
 * a shape came to lists that already answered the words it is found by, so in each list it gives way until a word of its own is typed whole, or
 * until its label of several words is typed whole where one of those words is another product's own (`aWholeLabelLeads`). The
 * list of commands (src/commands/palette/stepsAside.ts), the Library (src/ui/rail/library.ts), the search of the API (`findConcepts` of
 * src/api/catalogue.ts) and the shapes that an operation suggests for a name it does not know (`findConcept` of src/api/conceptNamed.ts) read these
 * tables and no other, and the words of a run (src/factory/observe/say.ts) read which shapes they hold (`PRODUCT_SHAPES`): one more shape that names
 * a product joins by one line here. No import: the tables are words.
 */

/**
 * The named services that have a shape of their own, each with the word that is its own: a word of its name that, typed whole, must lead with the
 * shape. On the way to that word the shape stands behind what led before it came.
 */
export const NAMED_SERVICES: ReadonlyArray<readonly [service: string, ownWord: string]> = [
  ['github-issues', 'issues'],
  ['jira', 'jira'],
  ['linear', 'linear'],
  ['notion', 'notion'],
  ['e2b', 'e2b'],
  ['docker-sandboxes', 'sandboxes'],
  ['claude-platform', 'platform'],
  ['ollama', 'ollama'],
  ['octopus-deploy', 'octopus'],
  ['datadog', 'datadog'],
]

/**
 * The shapes of the packs that name one cloud maker's services (builtin/cloudflare, builtin/azure, builtin/gcp), in each pack's own order, each with the words that are its own:
 * its label, where that word typed alone found nothing before the shape came ("pages", "r2", "d1", "queues") or found a row that no word of its
 * own names ("workers", "cdn"). The other shapes have none: a label such as "KV", "DNS", "WAF" or "Tunnel" leads with what it led with, and the shape
 * follows. Five of builtin/azure have one: "managed redis", "event hubs", "event grid", "logic apps" and "expressroute" found nothing; "Functions" found AWS Step Functions. Ten of builtin/gcp have one:
 * "firestore", "bigquery", "hyperdisk", "filestore", "spanner", "alloydb", "bigtable", "memorystore", "dataflow" and "dataproc" found nothing.
 */
export const MAKER_SHAPES: ReadonlyArray<readonly [shape: string, ownWords: readonly string[]]> = [
  ['cloudflare-workers', ['workers']],
  ['cloudflare-pages', ['pages']],
  ['cloudflare-r2', ['r2']],
  ['cloudflare-d1', ['d1']],
  ['cloudflare-kv', []],
  ['cloudflare-durable-objects', []],
  ['cloudflare-queues', ['queues']],
  ['cloudflare-dns', []],
  ['cloudflare-cdn', ['cdn']],
  ['cloudflare-load-balancing', []],
  ['cloudflare-waf', []],
  ['cloudflare-tunnel', []],
  ['cloudflare-containers', []],
  ['cloudflare-agents', []],
  ['cloudflare-vectorize', ['vectorize']],
  ['cloudflare-hyperdrive', ['hyperdrive']],
  ['cloudflare-images', []],
  ['cloudflare-stream', []],
  ['cloudflare-access', []],
  ['cloudflare-gateway', []],
  ['cloudflare-ddos-protection', []],
  ['cloudflare-argo-smart-routing', ['argo smart routing']],
  ['cloudflare-wan', []],
  ['cloudflare-network-interconnect', []],
  ['cloudflare-registrar', ['registrar']],
  ['cloudflare-spectrum', ['spectrum']],
  ['cloudflare-bot-management', []],
  ['cloudflare-api-shield', ['api shield']],
  ['cloudflare-turnstile', ['turnstile']],
  ['cloudflare-ssl-tls', ['ssl/tls']],
  ['cloudflare-magic-transit', ['magic transit']],
  ['cloudflare-network-firewall', []],
  ['cloudflare-workflows', []],
  ['cloudflare-workers-ai', []],
  ['cloudflare-ai-gateway', []],
  ['cloudflare-client-side-security', ['client-side security']],
  ['cloudflare-warp', ['warp']],
  ['cloudflare-browser-isolation', ['browser isolation']],
  ['cloudflare-email-security', ['email security']],
  ['azure-app-service', []],
  ['azure-functions', []],
  ['azure-kubernetes-service', []],
  ['azure-container-apps', []],
  ['azure-blob-storage', []],
  ['azure-sql-database', []],
  ['azure-cosmos-db', []],
  ['azure-service-bus', []],
  ['azure-front-door', []],
  ['azure-load-balancer', []],
  ['azure-api-management', []],
  ['azure-key-vault', []],
  ['azure-virtual-machines', []],
  ['azure-virtual-machine-scale-sets', []],
  ['azure-static-web-apps', []],
  ['azure-container-instances', []],
  ['azure-container-registry', []],
  ['azure-batch', []],
  ['azure-files', []],
  ['azure-queue-storage', []],
  ['azure-disk-storage', []],
  ['azure-database-for-postgresql', []],
  ['azure-database-for-mysql', []],
  ['azure-managed-redis', ['managed redis']],
  ['azure-event-hubs', ['event hubs']],
  ['azure-event-grid', ['event grid']],
  ['azure-logic-apps', ['logic apps']],
  ['azure-virtual-network', []],
  ['azure-application-gateway', []],
  ['azure-dns', []],
  ['azure-firewall', []],
  ['azure-vpn-gateway', []],
  ['azure-expressroute', ['expressroute']],
  ['azure-private-link', []],
  ['gcp-cloud-run', []],
  ['gcp-cloud-run-functions', []],
  ['gcp-kubernetes-engine', []],
  ['gcp-compute-engine', []],
  ['gcp-cloud-storage', []],
  ['gcp-cloud-sql', []],
  ['gcp-firestore', ['firestore']],
  ['gcp-bigquery', ['bigquery']],
  ['gcp-pubsub', []],
  ['gcp-cloud-load-balancing', []],
  ['gcp-cloud-cdn', []],
  ['gcp-cloud-dns', []],
  ['gcp-app-engine', []],
  ['gcp-batch', []],
  ['gcp-hyperdisk', ['hyperdisk']],
  ['gcp-filestore', ['filestore']],
  ['gcp-spanner', ['spanner']],
  ['gcp-alloydb', ['alloydb']],
  ['gcp-bigtable', ['bigtable']],
  ['gcp-memorystore', ['memorystore']],
  ['gcp-dataflow', ['dataflow']],
  ['gcp-dataproc', ['dataproc']],
]

/**
 * The named always-on agents that have a shape of their own, each with the word that is its own: the word of its name that, typed whole, must lead with
 * the shape. On the way to that word the shape stands behind what led before it came.
 */
export const NAMED_AGENTS: ReadonlyArray<readonly [agent: string, ownWord: string]> = [
  ['openclaw', 'openclaw'],
  ['nemoclaw', 'nemoclaw'],
  ['nanoclaw', 'nanoclaw'],
  ['hermes-agent', 'hermes'],
  ['instinct', 'instinct'],
  ['claude-duet', 'duet'],
  ['grok-bot', 'grok'],
  ['meta-muse', 'muse'],
  ['openai-dots', 'dots'],
]

/** Each shape that names a product (a named service, a service of a cloud maker, a named agent) with the words that are its own. */
const OWN_WORDS_OF_A_PRODUCT: ReadonlyMap<string, readonly string[]> = new Map([...NAMED_SERVICES, ...MAKER_SHAPES, ...NAMED_AGENTS].map(([shape, own]) => [shape, [own].flat()]))
/** The id of each shape that names a product, in the order of the three tables. */
export const PRODUCT_SHAPES: readonly string[] = [...OWN_WORDS_OF_A_PRODUCT.keys()]

/**
 * True where a shape that names a product gives way for a typed word: for every word but one of its own, typed whole. Such a shape came to lists that
 * already answered the words it is found by: in the list of commands it stands behind until a word of its own is typed, and in the Library it follows every shape that
 * names no product and is found by the same word.
 */
export function aProductGivesWay(shape: string, word: string): boolean {
  const own = OWN_WORDS_OF_A_PRODUCT.get(shape)
  return own !== undefined && !own.includes(word)
}

/** The words of a label or of what was typed, in small letters, whatever blanks stand around and between them. */
const wordsOf = (text: string): string[] => text.toLowerCase().split(/\s+/).filter(Boolean)

/** True where a word is the own word of a product that is not this shape. */
const isOwnWordOfAnother = (word: string, shape: string): boolean => [...OWN_WORDS_OF_A_PRODUCT].some(([other, own]) => other !== shape && own.includes(word))

/**
 * For what was typed, the question whether a product leads by its label: true where the typing is, whole, the label that the shape starts with, a
 * label of several words of which one is another product's own. "cloud cdn" is the label of Google Cloud CDN and "cdn" is Cloudflare CDN's own
 * word: with the label typed whole, the shape whose label it is does not give way and comes before the product that the one word finds. A typing
 * on the way to the label or with a word more, a label of one word and a label that holds no other product's own word change nothing.
 *
 * The typing is read once, here, and the answer is then asked for each shape: a typing of one word is answered without a look at any label.
 * @param labelOf the label that a shape starts with, as the reader's catalogue has it
 */
export function aWholeLabelLeads(typed: string, labelOf: (shape: string) => string | undefined): (shape: string) => boolean {
  const words = wordsOf(typed)
  if (words.length < 2) return () => false
  const whole = words.join(' ')
  return (shape) => OWN_WORDS_OF_A_PRODUCT.has(shape) && wordsOf(labelOf(shape) ?? '').join(' ') === whole && words.some((word) => isOwnWordOfAnother(word, shape))
}
