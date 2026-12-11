import type { ContentBuilder, LinkSpec, Point } from '../../builder'
import { layerTint } from '../../palette'
import { boxed, CALLS, CAST } from '../cast'
import type { ContainerKey } from '../cast'
import { uses } from '../insides'

/** How far apart two neighbours of a task's row stand: the room between them holds the words of their line. */
export const PITCH = 360

/** A line that runs straight from a shape to its neighbour east of it. */
export const EAST: LinkSpec = { from: 'e', to: 'w' }

/** What a task is drawn with, after its person. */
export interface Task {
  /** A container that the task goes through, drawn and worded as the cast has it. */
  container: (key: ContainerKey, at: Point) => void
  /** What the person does at a container: a line from the person with its words. */
  does: (to: ContainerKey, words: string, route: LinkSpec) => void
  /** A call from one container to another, with the words that the cast has for it. */
  call: (from: ContainerKey, to: ContainerKey, route: LinkSpec) => void
}

/** What goes over the call between two containers, as the cast says it. */
function goesOver(from: ContainerKey, to: ContainerKey): string {
  const call = CALLS.find((one) => one.from === from && one.to === to)
  if (!call) throw new Error(`the cast of the bike share has no call from "${from}" to "${to}"`)
  return call.what
}

/**
 * One task of a person, step by step through the containers: a sheet of its own with the person on it. Every
 * line is solid: one thing uses the other. A line between two containers says what the cast says goes over
 * that call; how it goes stands on the sheet of the containers.
 * The list of the diagrams inside imports the files that call this, so the line's look is read from that list
 * only while a diagram is drawn, never when a file loads.
 */
export function task(d: ContentBuilder, person: string, name: string, at: Point): Task {
  d.layer('steps', { name: 'Steps', color: layerTint('blue') })
  d.shape('steps', person, { concept: 'c4-person', label: boxed(name, 'Person'), at })
  return {
    container: (key, where) => d.shape('steps', key, { concept: CAST[key].concept, label: CAST[key].label, at: where }),
    does: (to, words, route) => d.link(person, to, { ...uses, label: words, ...route }),
    call: (from, to, route) => d.link(from, to, { ...uses, label: goesOver(from, to), ...route }),
  }
}
