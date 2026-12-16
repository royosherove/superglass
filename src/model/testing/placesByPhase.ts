import { phasesOf, withShapesAsOf } from '../phases'
import type { ArchDocument, ID, Vec2 } from '../types'

/**
 * Where each phase draws each shape of the open diagram, by the id of the phase and then of the shape: what a
 * move made from a phase on must leave as it was for every earlier phase.
 */
export function placesByPhase(doc: ArchDocument): Record<ID, Record<ID, Vec2>> {
  const places = (phase: ID): Record<ID, Vec2> => Object.fromEntries(Object.values(withShapesAsOf(doc, phase).nodes).map(({ id, position }) => [id, { x: position.x, z: position.z }]))
  return Object.fromEntries(phasesOf(doc).map(({ id }) => [id, places(id)]))
}

/** The ids of the phases of a drawing, in their order. */
const order = (doc: ArchDocument): ID[] => phasesOf(doc).map(({ id }) => id)

/**
 * THE LAW OF A MOVE MADE FROM A PHASE ON, as a list of what breaks it (none: it holds): of the file `was` and
 * the file `now` after each moved shape went to its place of `to` with `phase` in hand, every earlier phase
 * draws every shape where it did, the phase in hand draws each moved shape at its place and every other shape
 * where it did, a later phase that says its own place of a moved shape (`keeps`, by the shape) draws it where it
 * did and one that says none draws it at its place; the place of the file is what it was, and a shape that the
 * move did not touch is the same object.
 */
export function movedShapesFromPhaseOnBreaks(was: ArchDocument, now: ArchDocument, phase: ID, to: Readonly<Record<ID, Vec2>>, keeps: Readonly<Record<ID, readonly ID[]>> = {}): string[] {
  const [before, after, phases] = [placesByPhase(was), placesByPhase(now), order(now)]
  const at = phases.indexOf(phase)
  const same = (a: Vec2, b: Vec2): boolean => a.x === b.x && a.z === b.z
  const breaks: string[] = []
  phases.forEach((id, rank) => {
    for (const shape of Object.keys(now.nodes)) {
      const expected = !(shape in to) || rank < at || keeps[shape]?.includes(id) ? before[id][shape] : to[shape]
      if (!same(after[id][shape], expected)) breaks.push(`${id} draws ${shape} at ${after[id][shape].x}, ${after[id][shape].z}, not at ${expected.x}, ${expected.z}`)
    }
  })
  for (const moved of Object.keys(to)) if (!same(now.nodes[moved].position, was.nodes[moved].position)) breaks.push(`the file has ${moved} at another place`)
  for (const shape of Object.keys(now.nodes)) if (!(shape in to) && now.nodes[shape] !== was.nodes[shape]) breaks.push(`${shape} is another object`)
  return breaks
}

/** The law for one moved shape. */
export function movedFromPhaseOnBreaks(was: ArchDocument, now: ArchDocument, phase: ID, moved: ID, to: Vec2, keeps: readonly ID[] = []): string[] {
  return movedShapesFromPhaseOnBreaks(was, now, phase, { [moved]: to }, { [moved]: keeps })
}
