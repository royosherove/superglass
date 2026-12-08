import type { StepSpec } from '../samples/builder'
import { nodeFactoryDefaults } from '../model/factory'
import type { ArchDocument } from '../model/types'
import { handOff, on } from '../samples/factory/kit'
import type { Street } from './street'
import type { Answers, Joints, Part } from './types'

/**
 * A row of parts: THE ONE MAKER. A pattern is its parts laid in order and joined; a block is one part laid by
 * the same lines, with nothing to join.
 */

/** A part as it was laid in a row. */
export interface Laid {
  part: Part
  ways: Joints
}

/** A row as laid: its parts with their joints, and the one story they tell together. */
export interface Row {
  laid: readonly Laid[]
  steps: readonly StepSpec[]
}

/**
 * A run number stays on a shape only where it differs from what the shape says with nothing stored on it (its
 * concept's own figure): where an answer equals it, the drawing follows the catalogue. Here, so that it holds
 * for every part, in a pattern and as a block.
 */
export function onlyWhatDiffers(doc: ArchDocument): ArchDocument {
  for (const node of Object.values(doc.nodes)) {
    if (!node.factory) continue
    const usual: Readonly<Record<string, unknown>> = { ...nodeFactoryDefaults(doc, node) }
    const own = Object.entries(node.factory).filter(([key, value]) => JSON.stringify(usual[key]) !== JSON.stringify(value))
    if (own.length > 0) node.factory = Object.fromEntries(own)
    else delete node.factory
  }
  return doc
}

/** The key the street gives a connector between two stops. */
const hopKey = (from: string, to: string): string => `${from}_to_${to}`

/** A part's arrival once it is joined: it travels the join, and points at nothing. */
function arrival(step: StepSpec, hop: string): StepSpec {
  const { at: _wayIn, ...told } = step
  return { ...told, hop }
}

/**
 * Lays the parts on the street in order. Every way on of a part is joined to the way in of the next part that
 * has one, every way back to the way in of the part it names (left open when that part is not in the row: a
 * block's ways back are joined where it lands). The story is the parts' steps in order; the arrival of a part,
 * its first step, travels the join from the last way on of the part before it.
 */
export function layRow(street: Street, parts: readonly Part[], answers: Answers): Row {
  const laid: Laid[] = []
  const steps: StepSpec[] = []
  for (const part of parts) {
    const { steps: told, ...ways } = part.lay(street, answers)
    const before = laid.findLast((one) => one.ways.outs.length > 0)
    const arrives = before && ways.in !== undefined ? before.ways.outs.map((out) => ({ ...out, to: ways.in as string })) : []
    for (const way of arrives) street.join(way.from, way.to, way.on === undefined ? handOff : on(way.on))
    const led = arrives.at(-1)
    steps.push(...told.map((step, index) => (index === 0 && led ? arrival(step, hopKey(led.from, led.to)) : step)))
    laid.push({ part, ways })
  }
  for (const { ways } of laid) {
    for (const back of ways.backs) {
      const to = laid.find((one) => one.part.id === back.to)?.ways.in
      if (to !== undefined) street.back(back.from, to, on(back.on, 'warn'))
    }
  }
  return { laid, steps }
}
