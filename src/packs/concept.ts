import { PACK_LIMITS, wordsShown } from '../extend/packs/manifest'
import { cutTo } from '../model/line'
import { readCopiedShape } from './copied'
import { copiedShapeId } from './id'
import type { ShapeLists, ShapeSaid } from './shape'

/**
 * The concept of a shape that a copied pack brings, made in this one place for whoever lays such a shape. It is
 * what the app's reader of a copied shape wrote of the file's text, under the id that names the pack: nothing of
 * the text is parsed or kept beside it. A file that loads nothing of the model's catalogue: its caller hands the
 * lists that the reader takes its words from, and the pack's name as the caller shows it.
 */

/** A pack's shape under the name a person reads: its own and its pack's, so that whose it is always shows. */
export const copiedShapeName = (shape: string, pack: string): string => `${shape} · ${pack}`

/** A text of a shape's file as a label shows it: without the signs that draw nothing, as long as a pack's name at the most. */
const asLabel = (text: string): string => wordsShown(text, PACK_LIMITS.name, cutTo)

/**
 * The label that a shape of a copied pack is laid with, by a pick and by an operation alike: the label that the
 * reader wrote, as it shows; where nothing of it shows, the shape's name; and where nothing of the name shows
 * either, the name of its file, whose letters all show. Never empty, and as long as a pack's name at the most.
 */
const labelLaid = (label: string, name: string, file: string): string => asLabel(label) || asLabel(name) || cutTo(file, PACK_LIMITS.name)

/** A shape of a copied pack as it is laid. */
export interface CopiedConcept<Kind extends string, Group extends string> {
  /** What the model holds of the shape: all that its file says but its run, under the id and the name that say its pack. */
  concept: Omit<ShapeSaid<Kind, Group>, 'run'>
  /** The shape's own name, as its file says it. */
  own: string
  /** What its file says of a run; left out where the file says nothing of one. */
  run?: NonNullable<ShapeSaid<Kind, Group>['run']>
}

/**
 * The shape that one file of the pack in `folder` brings, named with `pack`: the pack's name as its caller shows
 * it. Null where the folder's name or the file's cannot stand in an id, or where the reader refuses the text.
 */
export function copiedConcept<Kind extends string, Group extends string>(folder: string, file: { id: string; text: string }, pack: string, lists: ShapeLists<Kind, Group>): CopiedConcept<Kind, Group> | null {
  const taken = readCopiedShape(file.id, file.text, lists)
  return taken.ok ? conceptOfReadShape(folder, file.id, taken.shape, pack) : null
}

/**
 * The same of a shape that the app's reader made of the file already, for a caller that was handed it read: the
 * file's name without ".json", and what the reader wrote. Null where the two names cannot stand in an id.
 */
export function conceptOfReadShape<Kind extends string, Group extends string>(folder: string, file: string, shape: ShapeSaid<Kind, Group>, pack: string): CopiedConcept<Kind, Group> | null {
  const id = copiedShapeId(folder, file)
  if (id === null) return null
  const { run, ...said } = shape
  // A size or a data flow may be the very object of the shape the file is like: the made shape holds its own.
  const concept = { ...said, ...(said.size && { size: { ...said.size } }), ...(said.sim && { sim: { ...said.sim } }), id, name: copiedShapeName(said.name, pack), label: labelLaid(said.label, said.name, file) }
  return { concept, own: said.name, ...(run && { run }) }
}
