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

/** The drawing as of each phase that was asked of it, read once for a drawing: null where the engine cannot read it. */
const readAsOf = new WeakMap<ArchDocument, Map<ID, FactoryGraph | null>>()

function graphAsOf(doc: ArchDocument, phase: ID): FactoryGraph | null {
  let read = readAsOf.get(doc)
  if (!read) readAsOf.set(doc, (read = new Map()))
  let graph = read.get(phase)
  if (graph === undefined) {
    try {
      graph = readFactory(docAsOf(doc, phase))
    } catch {
      graph = null
    }
    read.set(phase, graph)
  }
  return graph
}

/** Whether the drawing as of a phase has every one of the shapes, read as a run is read on it. */
function hasAll(run: Recorded, doc: ArchDocument, phase: ID, shapes: readonly string[]): boolean {
  const graph = graphAsOf(doc, phase)
  // A drawing that the engine cannot read shows no run.
  if (graph === null) return false
  const here = new Set(stillPlaced(run, graph).here)
  return shapes.every((id) => here.has(id))
}

/**
 * The one reading of a record under a phase: the shapes of it that the drawing has, and those of them that the
 * phase in hand lacks, each with the name the record has for it. A shape that the whole drawing lacks is in neither.
 */
function lackedOf(run: Recorded, read: DrawingRead): { drawn: string[]; lacked: { id: string; name: string }[] } {
  const drawn = stillPlaced(run, read.whole).here
  const whole = new Set(drawn)
  return { drawn, lacked: stillPlaced(run, read.inHand).gone.filter((one) => whole.has(one.id)) }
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
  const { drawn, lacked } = lackedOf(run, read)
  const lacking = lacked.length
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

/**
 * What the card on the stage and "Worth a look" call each shape of a recorded run that the phase in hand lacks
 * though the drawing has it, by the shape's id: "Reviewer agent (not there yet in “Today”)", and "(not there in
 * “Scale”)" where no later phase has it. A shape that the whole drawing lacks is not among them: it is no longer
 * in the drawing. Empty with no phase in hand.
 */
export function notThereNames(run: Recorded, doc: ArchDocument, phase: ID | null, read: DrawingRead): ReadonlyMap<string, string> {
  const names = new Map<string, string>()
  const phases = phasesOf(doc)
  const at = phases.findIndex((one) => one.id === phase)
  if (at < 0) return names
  for (const { id, name } of lackedOf(run, read).lacked) {
    const yet = phases.slice(at + 1).some((one) => hasAll(run, doc, one.id, [id])) ? ' yet' : ''
    names.set(id, `${read.whole.stations.get(id)?.label.trim() || name} (not there${yet} in ${nameInRoom(phases[at].name)})`)
  }
  return names
}
