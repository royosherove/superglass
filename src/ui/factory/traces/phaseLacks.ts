import { readFactory } from '../../../factory/engine'
import type { FactoryGraph } from '../../../factory/engine'
import { stillPlaced } from '../../../factory/traces'
import { docAsOf, phasesOf } from '../../../model/phases'
import type { ArchDocument, FactoryRun, ID } from '../../../model/types'
import { nameInRoom, TITLES } from '../../phases/words'

/** What the phase in hand lacks of a recorded run, for the one sentence of the Observe panel. */
export interface PhaseLacks {
  /** How many shapes of the record the drawing has and the phase in hand does not. */
  lacking: number
  /** How many shapes of the record the drawing has. */
  of: number
  /** The name of the phase in hand. */
  inHand: string
  /** The name of the first later phase that has every one of them; null where no later phase has. */
  press: string | null
}

/** The two readings of the drawing that the runtime keeps: with every phase, and as of the phase in hand. */
export interface DrawingRead {
  whole: FactoryGraph
  inHand: FactoryGraph
}

type Recorded = Pick<FactoryRun, 'spans' | 'names'>

/** Whether the drawing as of a phase has every one of the shapes, read as a run is read on it. */
function hasAll(run: Recorded, doc: ArchDocument, phase: ID, shapes: readonly string[]): boolean {
  try {
    const here = new Set(stillPlaced(run, readFactory(docAsOf(doc, phase))).here)
    return shapes.every((id) => here.has(id))
  } catch {
    // A drawing that the engine cannot read shows no run.
    return false
  }
}

/**
 * Which shapes of a recorded run the phase in hand lacks though the drawing has them, and which phase has them
 * all: the first after the one in hand. Null where nothing is to say: no phase in hand, or the phase has every
 * shape of the record that the drawing has. A shape that the whole drawing lacks is not counted.
 */
export function phaseLacks(run: Recorded, doc: ArchDocument, phase: ID | null, read: DrawingRead): PhaseLacks | null {
  const phases = phasesOf(doc)
  const at = phases.findIndex((one) => one.id === phase)
  if (at < 0) return null
  const drawn = stillPlaced(run, read.whole).here
  const here = new Set(stillPlaced(run, read.inHand).here)
  const lacking = drawn.filter((id) => !here.has(id)).length
  if (lacking === 0) return null
  const later = phases.slice(at + 1).find((one) => hasAll(run, doc, one.id, drawn))
  return { lacking, of: drawn.length, inHand: phases[at].name, press: later?.name ?? null }
}

const count = (n: number): string => n.toLocaleString('en-US')

/**
 * The sentence: "2 of its 5 shapes are not there yet in “Today”: press “Pilot” to see the whole run." Where no
 * later phase has them all it names the way to see every phase at once. A phase is named as the window "Phases"
 * names it in a sentence.
 */
export function sayPhaseLacks({ lacking, of, inHand, press }: PhaseLacks): string {
  const all = lacking === of
  const yet = press === null ? '' : ' yet'
  const what = all ? `None of its shapes is there${yet}` : `${count(lacking)} of its ${count(of)} shapes ${lacking === 1 ? 'is' : 'are'} not there${yet}`
  const run = all ? 'the run' : 'the whole run'
  const way = press === null ? `“${TITLES.everything}” shows ${run}` : `press ${nameInRoom(press)} to see ${run}`
  return `${what} in ${nameInRoom(inHand)}: ${way}.`
}
