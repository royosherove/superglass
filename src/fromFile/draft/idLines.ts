/** A shape as the lines of ids say it: its id, the family it stands in and what the catalogue says it is. */
export type ListedShape = { readonly id: string; readonly group: string; readonly hint: string }

/** A pack whose shapes get one line together: its folder and the name that its own file says. */
export type NamedPack = readonly [pack: string, name: string]

/** What stands between the name of a pack and its ids, the same for every pack. */
export const PACK_HEAD = ', each only where the file names that service itself: '

/**
 * The lines of ids, read from the shapes at the call: one line for each family, then one line for each named pack that has a shape in those
 * families. A shape of a named pack stands in the line of its pack, by its id alone: the id says the maker and the service. Every other shape
 * stands in the line of its family with what the catalogue says it is. So every shape of the families stands in one line, once.
 * @param packs the packs that get a line, in the order of their lines
 * @param packOf the pack that a shape is of; nothing, or a pack that `packs` does not name, leaves the shape in the line of its family
 */
export function idLines(groups: readonly string[], shapes: readonly ListedShape[], packs: readonly NamedPack[], packOf: (id: string) => string | undefined): string[] {
  const named = new Set(packs.map(([pack]) => pack))
  /** The pack in whose line a shape stands; nothing where it stands in the line of its family. */
  const packLineOf = (shape: ListedShape): string | undefined => {
    const pack = packOf(shape.id)
    return pack !== undefined && named.has(pack) ? pack : undefined
  }
  const listed = groups.flatMap((group) => shapes.filter((shape) => shape.group === group))
  const ofFamilies = groups.map((group) => `  ${group}: ${listed.filter((shape) => shape.group === group && packLineOf(shape) === undefined).map((shape) => `${shape.id} (${shape.hint})`).join('; ')}`)
  const ofPacks = packs.flatMap(([pack, name]) => {
    const ids = listed.filter((shape) => packLineOf(shape) === pack).map((shape) => shape.id)
    return ids.length === 0 ? [] : [`  ${name}${PACK_HEAD}${ids.join('; ')}`]
  })
  return [...ofFamilies, ...ofPacks]
}
