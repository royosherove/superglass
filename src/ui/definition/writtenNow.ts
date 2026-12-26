import { quoted } from '../../api/labelSaid'
import type { DefinitionMap } from '../../definition/map'
import { writeDefinition } from '../../definition/write'
import { inReadingOrder } from '../../factory/engine/readingOrder'
import { flattenToRoot } from '../../model/diagrams'
import type { ArchDocument, ID } from '../../model/types'

/**
 * THE ONE ASKING of the writer of a definition file by the app. The save and the panel both come here, so the
 * sentences under the rows of a slot are those that a save of the same drawing says.
 */

/**
 * The definition file of the drawing as it stands: written from its main diagram, whichever diagram is open. A
 * word of the drawing is said in quotes, and the shapes are read in reading order.
 */
export const writtenNow = (doc: ArchDocument, map: DefinitionMap): ReturnType<typeof writeDefinition> => writeDefinition(flattenToRoot(doc), map, { say: quoted, inReadingOrder })

/** The sentences of what the file leaves out, each with the slot that it is about. */
type LeftOut = readonly (readonly [about: ID | null, sentence: string])[]
const NOTHING: LeftOut = []

/** The last answer, kept for the drawing and the map that it was asked for: every part that shows that drawing reads it, and the writer is asked once. */
let last: { readonly doc: ArchDocument; readonly map: DefinitionMap; readonly leftOut: LeftOut } | undefined

/** What the file leaves out; nothing where no file is written, and nothing while an inner diagram is open: the file is written from the main diagram, and the shapes in sight are not in it. */
function leftOutOf(doc: ArchDocument, map: DefinitionMap): LeftOut {
  if (flattenToRoot(doc) !== doc) return NOTHING
  try {
    const written = writtenNow(doc, map)
    return 'refused' in written ? NOTHING : written.leftOut.map((sentence, place) => [written.leftOutAbout[place], sentence])
  } catch {
    // A drawing that the writer cannot read: the save says so when a person asks for it.
    return NOTHING
  }
}

/** The sentences of what the definition file leaves out of these slots, in the order and in the words in which a save says them. */
export function leftOutUnder(doc: ArchDocument, map: DefinitionMap, ids: readonly ID[]): string[] {
  if (last?.doc !== doc || last.map !== map) last = { doc, map, leftOut: leftOutOf(doc, map) }
  const slots = new Set(ids)
  return last.leftOut.flatMap(([about, sentence]) => (about !== null && slots.has(about) ? sentence : []))
}
