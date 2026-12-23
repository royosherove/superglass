import { phasesOf, withShapesAsOf } from '../phases'
import type { ArchDocument, ID, Size3, Vec2 } from '../types'

/** How a phase draws a shape: its size and its place. */
export interface DrawnSized {
  size: Size3
  position: Vec2
}

/** How that phase draws that shape of the open diagram, as values of its own. */
export function drawnSized(doc: ArchDocument, phase: ID, shape: ID): DrawnSized {
  const { size, position } = withShapesAsOf(doc, phase).nodes[shape]
  return { size: { ...size }, position: { ...position } }
}

const said = (drawn: DrawnSized): string => JSON.stringify(drawn)

/**
 * THE LAW OF A SIZE MADE FROM A PHASE ON, as a list of what breaks it (none: it holds): of the file `was` and
 * the file `now` after the shapes `sized` were resized with `phase` in hand, every earlier phase draws every
 * shape in the size and at the place that it did, the file has each resized shape in the size and at the place
 * that it had, the phase in hand draws each of them otherwise than it did, and a shape that the act did not
 * touch is the same object.
 */
export function sizedFromPhaseOnBreaks(was: ArchDocument, now: ArchDocument, phase: ID, sized: readonly ID[]): string[] {
  const phases = phasesOf(now).map(({ id }) => id)
  const breaks: string[] = []
  for (const earlier of phases.slice(0, phases.indexOf(phase))) {
    for (const shape of Object.keys(now.nodes)) {
      const [before, after] = [said(drawnSized(was, earlier, shape)), said(drawnSized(now, earlier, shape))]
      if (before !== after) breaks.push(`${earlier} draws ${shape} as ${after}, not as ${before}`)
    }
  }
  for (const shape of sized) {
    const [own, had] = [now.nodes[shape], was.nodes[shape]]
    if (said({ size: own.size, position: own.position }) !== said({ size: had.size, position: had.position })) breaks.push(`the file has ${shape} in another size or place`)
    if (said(drawnSized(now, phase, shape)) === said(drawnSized(was, phase, shape))) breaks.push(`${phase} draws ${shape} as it did`)
  }
  for (const shape of Object.keys(now.nodes)) if (!sized.includes(shape) && now.nodes[shape] !== was.nodes[shape]) breaks.push(`${shape} is another object`)
  return breaks
}
