import type { ID } from '../model/types'

/**
 * What is peeked at now (./rule.ts), for whoever draws or holds something for it: the stage marks the shape and
 * lights its connectors, a card keeps its place while the view is out. One fact for the whole page, written by
 * the small map's driver alone. It is NOT the pointer's shape and not the selection: nothing that reads those
 * is told of a peek.
 */
export interface Peeked {
  /** The neighbour the small map points at. */
  shape: ID
  /** The connectors that join it and the shape whose card the map is in. */
  connectors: readonly ID[]
}

let peeked: Peeked | null = null
let out = false
const listeners = new Set<() => void>()

/** What the small map points at now; null while it points at nothing. The same object until it changes. */
export const peekedNow = (): Peeked | null => peeked

/** True while the view is out at a neighbour or on its way home: the camera's moves are the peek's then, not the person's. */
export const viewIsOut = (): boolean => out

/** Calls `listener` whenever what is peeked at changes. Answers the function that stops it. */
export function onPeeked(listener: () => void): () => void {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

const same = (a: Peeked | null, b: Peeked | null): boolean =>
  a === b || (a !== null && b !== null && a.shape === b.shape && a.connectors.length === b.connectors.length && a.connectors.every((id, at) => id === b.connectors[at]))

/** Says what is peeked at now; the listeners are told where it changed. */
export function sayPeeked(next: Peeked | null): void {
  if (same(peeked, next)) return
  peeked = next
  listeners.forEach((listener) => listener())
}

/** Says whether the view is out. */
export function sayViewOut(is: boolean): void {
  out = is
}
