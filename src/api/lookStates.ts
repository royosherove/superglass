import { lookWritten } from '../model/shapeDiffers'
import type { NodeRef } from '../model/types'

/** A shape that the looks of a step name, with the state that the step gives it where its looks say one. */
export interface LookState {
  ref: NodeRef
  state?: string
}

/**
 * The shapes that the looks of a step name, each once in the order it is first named, with the state that the
 * step gives it. The looks are laid in the order of the list, as a story lays them: a later look of a shape
 * that says a state says the state of the step, and `asDrawn` takes it off. Of each look only what a file can
 * hold is read (`lookWritten`); what is no list or no look is passed over.
 */
export function statesOfLooks(looks: unknown): LookState[] {
  const given = new Map<string, LookState>()
  for (const held of Array.isArray(looks) ? looks : []) {
    const look = lookWritten(held)
    if (!look) continue
    const key = JSON.stringify([look.diagram ?? null, look.node])
    const ref: NodeRef = look.diagram === undefined ? { node: look.node } : { node: look.node, diagram: look.diagram }
    const state = look.asDrawn ? undefined : (look.state ?? given.get(key)?.state)
    given.set(key, state === undefined ? { ref } : { ref, state })
  }
  return [...given.values()]
}
