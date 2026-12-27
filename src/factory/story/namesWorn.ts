import { lookWritten } from '../../model/shapeDiffers'
import type { ID, Scenario, ScenarioStep, StepLook } from '../../model/types'
import type { Beat, Station } from '../engine/types'
import { lookLaid, stepsToldIn } from './looksAt'

/**
 * The name that each shape of a story wears at one place of it (`ScenarioStep.looks`): the name that a step
 * gave it there, else its name as drawn. For the shapes of every diagram of the story: a shape of the factory
 * says its diagram and its node.
 */
export type NamesWorn = (shape: Pick<Station, 'nodeId' | 'diagram' | 'label'>) => string

/** Every shape under its name as drawn. Always this one function, so whoever asks sees by it that no name is worn. */
export const NAMES_AS_DRAWN: NamesWorn = (shape) => shape.label

/** From a place of the walk on a shape wears `name`; undefined: its name as drawn again. `walked`: the look's number in the walk. */
interface Turn {
  from: number
  name: string | undefined
  walked: number
}

/**
 * The turns of one shape's name in the order of the walk; `ascending` while no turn came from an earlier place
 * than the one before it. `once`: the turns of its looks for one step (`forThisStep`), each under every place
 * that wears it, of several at one place the last of the walk.
 */
interface Turns {
  turns: Turn[]
  ascending: boolean
  once?: Map<number, Turn>
}

/** The looks of a list of steps, laid once: the turns of each shape's name by its diagram (null: the main one) and its node. */
interface Laying {
  /** What the list held when it was laid: place by place the id of the step and its list of looks. */
  ids: readonly ID[]
  looks: readonly unknown[]
  shapes: Map<ID | null, Map<ID, Turns>>
}

/**
 * What a look does to the name worn before it, asked of the one laying (`lookLaid`): the name it leaves on the
 * shape whatever was worn (undefined: the drawn one), or null where it leaves the name that was worn.
 */
function nameAfter(look: StepLook): { name: string | undefined } | null {
  const one = lookLaid({ label: 'a' }, look)?.label
  const other = lookLaid({ label: 'b' }, look)?.label
  return one === other ? { name: one } : null
}

/**
 * Walks the steps once, in the order of the story, and keeps every turn of a name. `placesOf`: the places of
 * the story that tell a step, in their order: its looks are worn from the first of them on, and a look for one
 * step at each of them and nowhere else; none for a step that is never worn.
 */
function lay(steps: readonly ScenarioStep[], placesOf: (step: ScenarioStep, at: number) => readonly number[]): Laying {
  const shapes: Laying['shapes'] = new Map()
  let walked = 0
  steps.forEach((step, at) => {
    const places = placesOf(step, at)
    if (places.length === 0 || !Array.isArray(step.looks)) return
    for (const held of step.looks) {
      const look = lookWritten(held)
      const turn = look ? nameAfter(look) : null
      if (!look || !turn) continue
      const diagram = look.diagram ?? null
      const inDiagram = shapes.get(diagram) ?? new Map<ID, Turns>()
      const own: Turns = inDiagram.get(look.node) ?? { turns: [], ascending: true }
      const mine: Turn = { from: places[0], name: turn.name, walked: walked++ }
      if (look.forThisStep) {
        own.once ??= new Map()
        for (const place of places) own.once.set(place, mine)
      } else {
        const last = own.turns[own.turns.length - 1]
        if (last && last.from > mine.from) own.ascending = false
        own.turns.push(mine)
      }
      inDiagram.set(look.node, own)
      shapes.set(diagram, inDiagram)
    }
  })
  return { ids: steps.map((step) => step.id), looks: steps.map((step) => step.looks), shapes }
}

/** True while the list of steps holds what it held when it was laid. */
function holds(laying: Laying, steps: readonly ScenarioStep[]): boolean {
  return laying.ids.length === steps.length && steps.every((step, at) => step.id === laying.ids[at] && step.looks === laying.looks[at])
}

/** The last turn of the walk that came from `place` or before it. */
function turnAt({ turns, ascending }: Turns, place: number): Turn | undefined {
  if (!ascending) return turns.findLast((turn) => turn.from <= place)
  let low = 0
  let high = turns.length
  while (low < high) {
    const middle = (low + high) >> 1
    if (turns[middle].from <= place) low = middle + 1
    else high = middle
  }
  return turns[low - 1]
}

/**
 * The names at a place of the walk: of each shape the last turn of the walk among those that came from the
 * place or before it and those of its looks for one step that the places `toldHere` wear.
 */
function namesAt(laying: Laying, place: number, toldHere: readonly number[] = [place]): NamesWorn {
  if (laying.shapes.size === 0) return NAMES_AS_DRAWN
  return (shape) => {
    const own = laying.shapes.get(shape.diagram ?? null)?.get(shape.nodeId)
    if (!own) return shape.label
    let turn = turnAt(own, place)
    for (const here of own.once ? toldHere : []) {
      const once = own.once?.get(here)
      if (once && (!turn || once.walked > turn.walked)) turn = once
    }
    return turn?.name ?? shape.label
  }
}

/*
 * The layings are kept by the list object of the steps and, for the beats, by the list object of the beats,
 * never by an id: a story that is given another list of steps is laid anew, and a list that is written in
 * place is seen by `holds` at every ask.
 */
const byStep = new WeakMap<readonly ScenarioStep[], Laying>()
const byBeat = new WeakMap<readonly ScenarioStep[], WeakMap<readonly Beat[], Laying>>()

function stepsIn(scenario: Scenario): readonly ScenarioStep[] {
  return Array.isArray(scenario.steps) ? scenario.steps : []
}

/**
 * The names that the shapes of a story wear at a beat of it: for each shape what `looksAt` answers for its
 * diagram at that beat (the looks of the steps told up to and with the beat, in the order of the steps, a look
 * for one step only at a beat that tells its step), for all diagrams at once. Before the first step no name is
 * worn.
 *
 * The looks are laid once for a list of steps and a list of beats, not once a beat.
 */
export function namesWornAt(scenario: Scenario, beats: readonly Beat[], beat: number): NamesWorn {
  const steps = stepsIn(scenario)
  if (!Number.isFinite(beat) || beat < 0 || steps.length === 0) return NAMES_AS_DRAWN
  const kept = byBeat.get(steps) ?? new WeakMap<readonly Beat[], Laying>()
  byBeat.set(steps, kept)
  let laying = kept.get(beats)
  if (!laying || !holds(laying, steps)) {
    const toldAt = new Map<ID, number[]>()
    beats.forEach((one, at) => {
      for (const id of stepsToldIn(one)) toldAt.set(id, [...(toldAt.get(id) ?? []), at])
    })
    laying = lay(steps, (step) => toldAt.get(step.id) ?? [])
    kept.set(beats, laying)
  }
  return namesAt(laying, beat)
}

/**
 * The names that the shapes of a story wear at a step that no beat tells: the looks of the steps count in the
 * order of the story up to and with that step. `told`: the step, or several that are told together: the last
 * of them in the story decides, and the looks for one step of each of them count, and of no other step. A step
 * that the story does not have wears nothing.
 */
export function namesWornAtStep(scenario: Scenario, told: readonly ID[]): NamesWorn {
  const steps = stepsIn(scenario)
  const toldHere = steps.flatMap((step, at) => (told.includes(step.id) ? [at] : []))
  const place = toldHere[toldHere.length - 1]
  if (place === undefined) return NAMES_AS_DRAWN
  let laying = byStep.get(steps)
  if (!laying || !holds(laying, steps)) {
    laying = lay(steps, (_, at) => [at])
    byStep.set(steps, laying)
  }
  return namesAt(laying, place, toldHere)
}
