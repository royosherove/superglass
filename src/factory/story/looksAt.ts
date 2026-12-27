import { lookWritten, type ShapeDiffers } from '../../model/shapeDiffers'
import type { ID, Scenario, StepLook } from '../../model/types'
import type { Beat } from '../engine/types'

/** What the shapes of one diagram wear at a beat of a story: for each shape that wears something, its name, its state, its fill colour or several of them. */
export type LooksWorn = ReadonlyMap<ID, ShapeDiffers>

/** No shape wears anything. Always this one object, so whoever keeps the last answer sees by it that nothing is worn. */
export const NOTHING_WORN: LooksWorn = new Map()

/** The steps told up to and with a beat: a step counts from the beat that first tells it, as a shape that a step shows does. */
function toldBy(beats: readonly Beat[], beat: number): Set<ID> {
  const told = new Set<ID>()
  for (const one of beats.slice(0, beat + 1)) for (const id of stepsToldIn(one)) told.add(id)
  return told
}

/** The steps that a beat tells: the one it shows and those told with it. */
export function stepsToldIn({ steps, step }: Pick<Beat, 'steps' | 'step'>): readonly ID[] {
  return steps.length > 0 ? steps : step === undefined ? [] : [step]
}

/**
 * What a shape wears once a look is laid over what it wore before: the name, the state and the fill colour
 * that the look says, each over the one worn so far, and nothing (undefined) after `asDrawn`. The one place
 * that says what a later look does to an earlier one.
 */
export function lookLaid(worn: ShapeDiffers | undefined, look: StepLook): ShapeDiffers | undefined {
  if (look.asDrawn) return undefined
  const { label, state, style } = look
  return { ...worn, ...(label === undefined ? {} : { label }), ...(state === undefined ? {} : { state }), ...(style === undefined ? {} : { style }) }
}

/**
 * How the shapes of the diagram `open` look at a beat of a told story (`ScenarioStep.looks`). A shape wears what
 * the steps told up to and with that beat say of it, laid in the order of the steps and, within a step, in the
 * order of its list: a name stays until a later look says another name, a state until a later look says another
 * state, a fill colour until a later look says another colour, and `asDrawn` takes off whatever earlier looks
 * laid, so that the shape is not in the answer. Before the first step nothing is worn, and a step that no beat
 * has told yet lays nothing. A look that says `forThisStep` is laid only at a beat that tells its step, and is
 * passed over at every other beat: from the next beat on the shape wears what the other looks give it.
 *
 * The answer depends on the beat alone, never on the way there. Of a look only its name, its state and its fill
 * colour are read, each as a file can hold it (`lookWritten`), whatever else memory holds beside them.
 */
export function looksAt(scenario: Scenario, beats: readonly Beat[], beat: number, open: ID | null): LooksWorn {
  const steps = Array.isArray(scenario.steps) ? scenario.steps : []
  if (!Number.isFinite(beat) || beat < 0 || !steps.some((step) => Array.isArray(step.looks) && step.looks.length > 0)) return NOTHING_WORN
  const told = toldBy(beats, beat)
  const here = beats[Math.floor(beat)]
  const toldHere = new Set(here ? stepsToldIn(here) : [])
  const worn = new Map<ID, ShapeDiffers>()
  for (const step of steps) {
    if (!told.has(step.id) || !Array.isArray(step.looks)) continue
    for (const held of step.looks) {
      const look = lookWritten(held)
      if (!look || (look.diagram ?? null) !== open || (look.forThisStep && !toldHere.has(step.id))) continue
      const laid = lookLaid(worn.get(look.node), look)
      if (laid) worn.set(look.node, laid)
      else worn.delete(look.node)
    }
  }
  return worn.size > 0 ? worn : NOTHING_WORN
}
