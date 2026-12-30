import { currentDoc, toast } from '../../commands/context'
import { layDrawing } from '../../commands/layDrawing'
import { shortcutLabel } from '../../commands/registry'
import { levelsOfCopy } from '../../model/copyNote'
import type { ChangedHere } from '../../model/copyNote'
import { flattenToRoot, subDiagramsOf } from '../../model/diagrams'
import { followOriginal } from '../../model/followCopy'
import type { Followed, Stays } from '../../model/followCopy'
import type { ArchDocument, ID, NodeItem, SubDiagram } from '../../model/types'
import { useRemote } from '../../remote/status'
import { shapeName } from '../wrap/words'
import type { CopyInHand } from './copyInHand'
import { broughtSaid, COPY_GONE, goesToo, holdsThis, isItself, NOT_BROUGHT, originalGone, originalUnread, phaseGone } from './updateCopySaid'
import type { InsideGone } from './updateCopySaid'
import { originalNow, originalsOf } from './workspaceToCopy'

/**
 * Brings a copy inside a shape up to date by the operation updateFromOriginal, as one step of Undo. What it would do
 * is asked first of the function that the operation merges by (`followOriginal`), on a drawing that is thrown away,
 * so that the person reads it before anything is written.
 */

/** What an update does in one of its two ways, with the names of the shapes. */
export interface UpdateSide {
  did: Followed
  came: string[]
  went: string[]
  taken: string[]
  /** The diagrams that were made or changed here and that no shape opens any more. */
  inside: InsideGone[]
}

export interface UpdatePlan {
  original: ArchDocument
  /** What was changed in both stays as it is here. */
  keep: UpdateSide
  /** The original is taken for it; the same as `keep` where nothing was changed in both. */
  take: UpdateSide
  /** What was changed in both, in the order the merge met it. */
  both: Stays[]
  /** Changed here alone, and lost where the original is taken. */
  lost: ChangedHere
}

export type Planned = { plan: UpdatePlan } | { says: string }

type Shapes = ReadonlyMap<ID, Readonly<Record<ID, NodeItem>>>

const shapesOf = (levels: Iterable<SubDiagram>): Shapes => new Map([...levels].map(({ id, nodes }) => [id, { ...nodes }]))

/** The names of the shapes of `these` that `those` has not, in the diagrams that both have. */
const namesOnlyIn = (these: Shapes, those: Shapes): string[] =>
  [...these].flatMap(([diagram, nodes]) => {
    const other = those.get(diagram)
    return other ? Object.values(nodes).flatMap((shape) => (Object.hasOwn(other, shape.id) ? [] : [shapeName(shape)])) : []
  })

/** Merges into a drawing that is thrown away. Null where the copy cannot follow; the reason is in `says`. */
function sideOf(flat: ArchDocument, id: ID, original: ArchDocument, overwrite: boolean): UpdateSide | { says: string } {
  const draft = structuredClone(flat)
  const copy = subDiagramsOf(draft)[id]
  if (copy?.copyOf === undefined) return { says: COPY_GONE }
  const before = shapesOf(levelsOfCopy(draft, copy).values())
  const did = followOriginal(draft, copy, original, { overwrite })
  if (!did.ok) return { says: did.why === 'noPhase' ? phaseGone(original.name, copy.copyPhase ?? '') : did.why === 'tooMany' ? `Nothing was changed: ${did.say}` : NOT_BROUGHT }
  const after = shapesOf(levelsOfCopy(draft, copy).values())
  const taken = [...did.touched].flatMap(([diagram, shapes]) => shapes.filter((shape) => Object.hasOwn(before.get(diagram.id) ?? {}, shape.id)).map(shapeName))
  return { did, came: namesOnlyIn(after, before), went: namesOnlyIn(before, after), taken, inside: did.freedChanged.map((gone) => subDiagramsOf(flat)[gone]).map(({ name, nodes }) => ({ name, shapes: Object.keys(nodes).length })) }
}

const less = (all: ChangedHere, some: ChangedHere): ChangedHere => ({ shapes: Math.max(0, all.shapes - some.shapes), connectors: Math.max(0, all.connectors - some.connectors), others: Math.max(0, all.others - some.others) })

/** What bringing the copy up to date would do to the drawing as it stands. `named`: what the original is called where it cannot be read. */
export function planUpdate(doc: ArchDocument, copy: CopyInHand, original: ArchDocument | 'gone' | null, named: string): Planned {
  if (original === 'gone') return { says: originalGone(named) }
  if (original === null) return { says: originalUnread(named) }
  const itself = useRemote.getState().documentId
  if (copy.of === itself) return { says: isItself(original.name) }
  if (itself !== null && Object.values(subDiagramsOf(original)).some(({ copyOf }) => copyOf === itself)) return { says: holdsThis(original.name) }
  const flat = flattenToRoot(doc)
  const keep = sideOf(flat, copy.id, original, false)
  if ('says' in keep) return keep
  const both = keep.did.stays
  const take = both.length === 0 ? keep : sideOf(flat, copy.id, original, true)
  if ('says' in take) return take
  return { plan: { original, keep, take, both, lost: less(keep.did.changedHere, take.did.changedHere) } }
}

export const readOriginal = (copy: CopyInHand): Promise<ArchDocument | 'gone' | null> => originalNow(copy.of)

/** Whether anything would be written: a thing that comes, goes or changes, or a choice that is then made. */
export const bringsSomething = ({ keep: { did }, both }: UpdatePlan): boolean =>
  both.length > 0 || [did.came, did.went, did.taken].some(({ shapes, connectors, others }) => shapes + connectors + others > 0) || did.wentAlong.length > 0

/** What is said once a side of the plan was written. */
export function broughtBy(original: ArchDocument, { did, inside }: UpdateSide): string {
  const { came, went, taken, filesLeft, picturesLeft } = did
  return broughtSaid({ original: original.name, came, went, taken, onAnother: did.onAnother.map(({ shape, on }) => [shapeName(shape), shapeName(on)]), goneToo: goesToo(did.wentAlong, inside, true), filesLeft, picturesLeft, undo: shortcutLabel('edit.undo') })
}

/** Writes what the plan says, from the original that it was made from. Answers why nothing was written, where nothing was. `asShown`: asked once the code that writes is here; false, and nothing is written, where the window is closed or shows something else by then. */
export async function updateCopyHere(copy: CopyInHand, { original, keep, take }: UpdatePlan, overwrite: boolean, asShown: () => boolean = () => true): Promise<string | false | undefined> {
  const { applyOps } = await import('../../api/ops')
  if (!asShown()) return false
  const drawing = currentDoc()
  if (subDiagramsOf(drawing)[copy.id]?.copyOf !== copy.of) return COPY_GONE
  let answer: ArchDocument
  try {
    answer = applyOps(drawing, [{ op: 'updateFromOriginal', diagram: copy.id, ...(overwrite && { overwrite }) }], { originals: originalsOf(copy.of, original) }).doc
  } catch {
    return NOT_BROUGHT
  }
  if (layDrawing(answer)) toast(broughtBy(original, overwrite ? take : keep), 'success')
  return undefined
}
