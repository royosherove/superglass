/**
 * The sets in which the shapes of the packs of the cloud makers came (builtin/cloudflare, builtin/azure, builtin/gcp), typed by hand: one more
 * set is one more word at the end of the row of its pack. The table of the shapes that name a product (./productShapes.ts) reads the shapes of
 * the folders against it and hands these three names on. No import: the table is words, and whoever reads it loads nothing else.
 */

/** The shapes of the makers' packs, in each pack's own order, each with the words that are its own. */
export type MakerShapes = ReadonlyArray<readonly [shape: string, ownWords: readonly string[]]>

/**
 * The sets in which the shapes of each maker's pack came, by the folder of the pack: the first shape of each set, in the order in which the sets of
 * that pack came. A set holds the shapes of its pack from its first shape up to the first shape of the next set of the same row,
 * and the last set up to the last shape of the pack. A shape that joins the end of a pack joins its last set; a new set is one more word at the end
 * of the row of its pack, and no row names a shape of another pack.
 */
export const MAKER_SETS: ReadonlyArray<readonly [pack: string, firstOfEachSet: readonly string[]]> = [
  ['cloudflare', ['cloudflare-workers', 'cloudflare-containers', 'cloudflare-registrar', 'cloudflare-workflows', 'cloudflare-client-side-security']],
  ['azure', ['azure-app-service', 'azure-virtual-machines', 'azure-managed-redis', 'azure-entra-id']],
  ['gcp', ['gcp-cloud-run', 'gcp-app-engine', 'gcp-cloud-tasks', 'gcp-cloud-armor']],
]

/** The pack of a maker that brings a shape, and the number of the set of that pack with which the shape came, from 1. */
export type MakerSet = { readonly pack: string; readonly set: number }

/**
 * The pack and the set of each shape of a table of makers' shapes, by a table of sets. A shape is of the pack whose folder and a hyphen begin its
 * id. A table of sets that cannot be read is refused, never guessed at: the first word of a row is the first shape of its pack, and every word
 * after it is a later shape of that pack than the word before it.
 */
export function setsOfMakers(sets: typeof MAKER_SETS, shapes: MakerShapes): ReadonlyMap<string, MakerSet> {
  const found = new Map<string, MakerSet>()
  for (const [pack, firsts] of sets) {
    const ofPack = shapes.map(([shape]) => shape).filter((shape) => shape.startsWith(`${pack}-`))
    const places = firsts.map((first) => ofPack.indexOf(first))
    const misplaced = ofPack[0] === firsts[0] ? firsts.find((_first, at) => at > 0 && places[at] <= places[at - 1]) : (firsts[0] ?? pack)
    if (misplaced !== undefined) throw new Error(`The sets of the pack "${pack}" cannot be read at "${misplaced}": each word is a shape of the pack, in the order of its shapes, and the first word is its first shape.`)
    ofPack.forEach((shape, at) => found.set(shape, { pack, set: places.filter((place) => place <= at).length }))
  }
  return found
}
