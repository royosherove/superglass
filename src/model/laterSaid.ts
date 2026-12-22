import { anotherSort, phasesOf, ranksOf, shapeAsOf, withSortAlone } from './phases'
import { differing, laterWritten } from './shapeDiffers'
import type { ShapeDiffers } from './shapeDiffers'
import { shapesSettled } from './shapesSettled'
import { shapeThemeOf } from './themes'
import type { ArchDocument, ID, KindChoice, NodeItem, Phase } from './types'

/** What a shape changes from one phase on. */
export interface ChangeFrom {
  /** The phase from which on the shape is drawn otherwise than in the phase before it. */
  phase: Phase
  /** The shape as that phase draws it, where it is another sort of shape than in the phase before. */
  sort?: NodeItem
  /** What else it has otherwise, of what an entry of a later phase may say: where it stands, and a size that its sort there does not make by itself. */
  differs: ShapeDiffers
}

/** The sort of a shape as an entry says it. */
const sortOf = (shape: NodeItem): KindChoice => (shape.concept === undefined ? { kind: shape.kind } : { concept: shape.concept })

/**
 * THE PHASES FROM WHICH ON A SHAPE CHANGES, in the order of the phases, each with what changes there. It
 * answers what is drawn: there is an answer for a phase exactly where the shape as of that phase (`shapeAsOf`)
 * is another sort of shape, or has another value of what an entry may say, than the shape as of the phase before
 * it. What a change of sort makes by itself is not said beside it: where the sort is another, the rest is held
 * against the shape of the phase before as that sort alone makes it (`withSortAlone`), so a size is answered
 * only where an entry says one. None for a shape that says nothing of later phases, for a zone (it is one in
 * every phase), on a drawing with no phases and for an id that is no shape. Pure and total, whatever memory
 * holds as the entries.
 */
export function changesFrom(doc: ArchDocument, shapeId: ID): ChangeFrom[] {
  const shape = doc.nodes[shapeId]
  if (shape?.later === undefined) return []
  const changes: ChangeFrom[] = []
  const theme = shapeThemeOf(doc)
  let before = shape
  for (const phase of phasesOf(doc)) {
    const drawn = shapeAsOf(doc, shape, phase.id)
    const another = anotherSort(drawn, before)
    const made = another ? withSortAlone(theme, before, sortOf(drawn)) : before
    // Of everything that the two differ in, an entry as a file holds it keeps what a later phase may say.
    const { from: _from, ...differs } = laterWritten({ from: phase.id, ...differing(made, drawn).differs }) ?? { from: phase.id }
    if (another || Object.keys(differs).length > 0) changes.push({ phase, ...(another && { sort: drawn }), differs })
    before = drawn
  }
  return changes
}

/**
 * The recipe that takes back what these shapes say from one phase on: the whole entry of that phase goes from
 * each, and each is then held to what a file is held to (`shapesSettled`), so an entry of a later phase that then
 * says what the shape is already goes with it. From that phase on a shape is drawn as the phase before draws it;
 * a later phase keeps what its own entry says, and every earlier phase is as it was. It writes nothing for a
 * shape that says nothing from that phase on, for a zone, for a phase that is not there and for an id that is no shape.
 */
export function takenBackFrom(ids: readonly ID[], phaseId: ID): (draft: ArchDocument) => void {
  return (draft) => {
    if (!ranksOf(phasesOf(draft)).has(phaseId)) return
    const taken = ids.filter((id) => {
      const shape = draft.nodes[id]
      const later: unknown = shape?.later
      if (shape === undefined || shape.kind === 'zone' || !Array.isArray(later)) return false
      const kept = later.filter((entry) => laterWritten(entry)?.from !== phaseId)
      if (kept.length === later.length) return false
      shape.later = kept
      return true
    })
    shapesSettled(taken)(draft)
  }
}

/**
 * The recipe that makes these shapes the same in every phase: each becomes, in the file itself, what one phase
 * draws (`shapeAsOf`: its sort with all that a change of sort lays on it, and where it stands), and what it says
 * of later phases goes whole. With no phase, and with the first, the shape of the file stays and what it says
 * goes. It writes no connector: the bend points of the file stay as a move of one shape leaves them. It writes
 * nothing for a shape that says nothing of later phases, for a zone, for a phase that is not there and for an id
 * that is no shape.
 */
export function sameInEveryPhase(ids: readonly ID[], phaseId: ID | null): (draft: ArchDocument) => void {
  return (draft) => {
    if (phaseId !== null && !ranksOf(phasesOf(draft)).has(phaseId)) return
    for (const id of ids) {
      const shape = draft.nodes[id]
      if (shape === undefined || shape.kind === 'zone' || shape.later === undefined) continue
      const { later: _later, ...drawn } = shapeAsOf(draft, shape, phaseId)
      draft.nodes[id] = drawn
    }
  }
}
