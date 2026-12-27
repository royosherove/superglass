/**
 * The shapes that name a product, each with the words that are its own: a named service, a service of a cloud maker, a named always-on agent. Such
 * a shape came to lists that already answered the words it is found by, so in each list it gives way until a word of its own is typed whole, or
 * until its label of several words is typed whole where one of those words is another product's own (`aWholeLabelLeads`). The
 * list of commands (src/commands/palette/stepsAside.ts), the Library (src/ui/rail/library.ts), the search of the API (`findConcepts` of
 * src/api/catalogue.ts) and the shapes that an operation suggests for a name it does not know (`findConcept` of src/api/conceptNamed.ts) read these
 * tables and no other, and the words of a run (src/factory/observe/say.ts) read which shapes they hold (`PRODUCT_SHAPES`): a named service or a named agent joins by one
 * line here, and a service of a cloud maker by its shape file.
 */
import { OWN_WORDS_FILE, readOwnWords } from '../packs/ownWords'
import { shippedOwnWords } from '../packs/shipped'
import { SHIPPED_PACKS } from './defaults'
import { MAKER_SETS, setsOfMakers } from './makerSets'
import type { MakerSet, MakerShapes } from './makerSets'

export { MAKER_SETS, setsOfMakers }
export type { MakerSet }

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
 * The shapes of the packs that name one cloud maker's services (builtin/cloudflare, builtin/azure, builtin/gcp), pack by pack in the order of the
 * rows of `MAKER_SETS` and in each pack's own order, each with the words that are its own. The list is read from the folders as the catalogue took
 * them: a shape of such a pack is its shape file, and no row is typed for it here. A word of its own is a row of the file of own words in the folder
 * of its pack (src/packs/ownWords.ts): the label of the shape in small letters, where that word typed alone found nothing before the shape came
 * ("pages", "r2", "d1", "queues") or found a row that no word of its own names ("workers", "cdn"). The other shapes have none: a label such as
 * "KV", "DNS", "WAF" or "Tunnel" leads with what it led with, and the shape follows.
 *
 * Nothing throws where a pack cannot be read: a file of own words that is not there, holds a fault or names a shape that the folder does not hold
 * gives no shape of that pack a word of its own, and a pack whose sets cannot be read against its shapes gives its shapes no set. Each is said in
 * one sentence (`makerTableFaults`).
 */
const FAULTS: string[] = []

/** The shapes of one maker's pack as the catalogue took them of its folder, each with the words that the pack's file says for it, else none. */
function shapesOfMaker(pack: string): MakerShapes {
  const shapes = (SHIPPED_PACKS.find((taken) => taken.id === pack)?.shapes ?? []).map((said) => said.id)
  const { rows, fault } = readOwnWords(shippedOwnWords(pack), pack)
  const stray = rows.findIndex(([shape]) => !shapes.includes(shape))
  const why = fault ?? (stray < 0 ? undefined : `${OWN_WORDS_FILE}: row ${stray + 1} ("${rows[stray][0].slice(0, 60)}") names no shape of the pack.`)
  if (why !== undefined) FAULTS.push(`The pack "${pack}": ${why} No shape of the pack has a word of its own.`)
  const own = new Map(why === undefined ? rows : [])
  return shapes.map((shape) => [shape, own.get(shape) ?? []])
}

export const MAKER_SHAPES: MakerShapes = MAKER_SETS.flatMap(([pack]) => shapesOfMaker(pack))

/** The pack and the set of each shape of the makers, pack by pack: a pack whose sets cannot be read gives none, and says why. */
function setsRead(): ReadonlyMap<string, MakerSet> {
  const found = new Map<string, MakerSet>()
  for (const row of MAKER_SETS) {
    try {
      for (const [shape, of] of setsOfMakers([row], MAKER_SHAPES)) found.set(shape, of)
    } catch (fault) {
      FAULTS.push(`${fault instanceof Error ? fault.message : String(fault)} No shape of the pack is of a set.`)
    }
  }
  return found
}

const SET_OF_A_MAKER_SHAPE = setsRead()

/** The pack and the set (`MAKER_SETS`) with which a shape of a maker's pack came. Nothing for any other id. */
export function makerSetOf(shape: string): MakerSet | undefined {
  return SET_OF_A_MAKER_SHAPE.get(shape)
}

/** Why a pack of a cloud maker was not read whole, a sentence each; no sentence where the three packs were. */
export function makerTableFaults(): readonly string[] {
  return [...FAULTS]
}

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
