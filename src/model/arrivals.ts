import { SHIPPED_PACKS } from './defaults'
import { makerSetOf } from './productShapes'
import type { MakerSet } from './productShapes'

/**
 * The packs that came to the app after its first catalogue, by their folders, in the order they came. A pack that is new is named last. The shapes of
 * the first catalogue came together: none of them is older than another.
 */
export const CAME_LATER: readonly string[] = ['c4', 'abstract', 'open-factory', 'cloud', 'cloudflare', 'azure', 'gcp', 'network', 'programs', 'data-platforms', 'threat', 'incident', 'data-parts', 'identity-parts', 'text-blocks']

/**
 * The first pack that takes no half-typed word from an older shape in the Library. The packs before it keep the beginnings that they took: the rows of
 * each name them.
 */
const WHOLE_WORDS_SINCE = 'data-platforms'

/**
 * The first pack that leaves an everyday word with the older shape that has it, where a shape of the pack only holds the word in a longer name. The
 * packs before it keep the words that they took: the rows of each name them.
 */
const EVERYDAY_WORDS_STAY_SINCE = 'threat'

/**
 * The first pack whose shapes a search of the catalogue lists under the shapes that bear a typed word themselves, where they hold the word only in the
 * letters of the id of their pack. The packs before it keep the typings that they took: the rows of each name them.
 */
const PACK_LETTERS_COUNT_LEAST_SINCE = 'text-blocks'

/**
 * The first set of a cloud maker's pack whose shapes stand, in a search of the catalogue, under what the typed words found before they came: for each
 * such pack the first shape of that set, as the table of sets names it (`MAKER_SETS` of src/model/productShapes.ts). The sets before it, and every
 * set of a pack that has no word here, keep the typings that they took: the rows of each name them.
 */
export const OLDER_LEAD_SINCE: readonly string[] = ['azure-virtual-machines', 'gcp-app-engine']

/** Whether the shapes that came at this place (`arrivalOf`) came with this pack or with a pack after it. */
const cameSince = (arrival: number, pack: string): boolean => arrival > CAME_LATER.indexOf(pack)

/**
 * When a shape that a pack of the app brings came: 0 with the first catalogue, else the place of its pack among those that came later, from 1.
 * Nothing for any other shape: a service of AWS, a shape of a copied pack.
 */
export function arrivalOf(shape: string): number | undefined {
  const pack = SHIPPED_PACKS.find((taken) => taken.shapes.some((said) => said.id === shape))
  return pack && CAME_LATER.indexOf(pack.id) + 1
}

/** Whether the shapes that came at this place (`arrivalOf`) lead in the Library only for a word typed whole: those of `WHOLE_WORDS_SINCE` and of the packs after it. */
export function leadsOnlyTypedWhole(arrival: number): boolean {
  return cameSince(arrival, WHOLE_WORDS_SINCE)
}

/**
 * Whether the shapes that came at this place (`arrivalOf`) leave a typed word with a shape that came before them and has it among its everyday words,
 * where they hold it only as one word of a longer name: those of `EVERYDAY_WORDS_STAY_SINCE` and of the packs after it.
 */
export function leavesEverydayWords(arrival: number): boolean {
  return cameSince(arrival, EVERYDAY_WORDS_STAY_SINCE)
}

/**
 * Whether the shapes that came at this place (`arrivalOf`) count a typed word least in a search of the catalogue where only the letters of the id of
 * their pack hold it: those of `PACK_LETTERS_COUNT_LEAST_SINCE` and of the packs after it.
 */
export function packLettersCountLeast(arrival: number): boolean {
  return cameSince(arrival, PACK_LETTERS_COUNT_LEAST_SINCE)
}

/**
 * Whether a shape came with a set that one of these shapes is of, or with a later set of the same pack.
 * @param setOf the pack and the set of a shape of a maker's pack, and nothing for any other id
 */
export function cameSinceASet(shape: string, since: readonly string[], setOf: (shape: string) => MakerSet | undefined): boolean {
  const came = setOf(shape)
  return came !== undefined && since.map(setOf).some((first) => first?.pack === came.pack && first.set <= came.set)
}

/**
 * Whether a shape of a cloud maker's pack stands, in a search of the catalogue, under what the typed words found before it came: a shape of a set
 * that `OLDER_LEAD_SINCE` names and of the sets of that pack after it.
 */
export function olderLeadInSearch(shape: string): boolean {
  return cameSinceASet(shape, OLDER_LEAD_SINCE, makerSetOf)
}

/**
 * The shapes that lead only where what was typed is their whole name or their whole label, in the order in which they came. Such a shape came where
 * the words of its label already found a neighbour ("Secret Manager" beside the Secrets Manager of AWS), or its label holds the short word of a
 * service of AWS ("Cloud KMS" beside KMS), or its name is made of everyday words that older shapes are found by ("Security Command Center"), or
 * its label ends in the name of a general shape ("Cloud Monitoring" beside Monitoring), or the last word of its label begins with a word that
 * older shapes are named by ("Cloud Logging" beside Audit log and Log file):
 * whatever else is typed, the Library and the search of the catalogue pass it over as the first where another shape holds every typed word. Where
 * every shape that holds the typed words is one of these, the one that came first leads (`cameFirstTypedOut`). One more such shape joins by its
 * id, after the others.
 */
const LEADS_ONLY_TYPED_OUT: readonly string[] = ['gcp-secret-manager', 'gcp-cloud-kms', 'gcp-security-command-center', 'gcp-cloud-monitoring', 'gcp-cloud-logging']

/** Whether a shape leads only where what was typed is its whole name or its whole label (`LEADS_ONLY_TYPED_OUT`). */
export function leadsOnlyTypedOut(shape: string): boolean {
  return LEADS_ONLY_TYPED_OUT.includes(shape)
}

/** Of these shapes, the one that came first among those that lead only for their whole name or label (`LEADS_ONLY_TYPED_OUT`), if any is one. */
export function cameFirstTypedOut(shapes: readonly string[]): string | undefined {
  return LEADS_ONLY_TYPED_OUT.find((shape) => shapes.includes(shape))
}
