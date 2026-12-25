import { SHIPPED_PACKS } from './defaults'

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
