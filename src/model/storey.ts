import type { Layer } from './types'

/**
 * The storeys of a stack of layers. A storey is one height of the stack: a layer, and the layers after it in the
 * list that say that they stand beside it (`Layer.beside`). So the layers of one storey are a run of the list,
 * the list stays the one order of the stack, and a list in which no layer says so has one layer a storey.
 *
 * This file alone reads and writes the mark. How high a storey stands is ./layerRoom; that a run stays together
 * through every write of the list is ./layerList.
 *
 * Pure.
 */

/** A layer, as far as its storey goes. */
type Marked = Pick<Layer, 'beside'>

/** Whether the `at`-th layer of a list stands on the storey of the layer before it. The lowest layer never does: no layer is under it. */
export function standsBeside(layers: readonly Marked[], at: number): boolean {
  return at > 0 && layers[at]?.beside === true
}

/** The layers of each storey of a list, the lowest storey first, each in the order of the list. */
export function storeyRuns<L extends Marked>(layers: readonly L[]): L[][] {
  const runs: L[][] = []
  layers.forEach((layer, at) => {
    if (standsBeside(layers, at)) runs[runs.length - 1].push(layer)
    else runs.push([layer])
  })
  return runs
}

/**
 * The run of the list that is the storey of its `at`-th layer: the place of the first layer of that storey and
 * the place after its last. It reads the marks of that storey alone, so it can be asked once a layer.
 */
export function storeySpan(layers: readonly Marked[], at: number): { from: number; to: number } {
  let from = at
  while (standsBeside(layers, from)) from--
  let to = at + 1
  while (standsBeside(layers, to)) to++
  return { from, to }
}

/** Where a layer stands in its list. */
export interface StoreyPlace<L> {
  /** The number of its storey in the list, the lowest 0. */
  storey: number
  /** The layers of its storey, in the order of the list. */
  run: readonly L[]
  /** Which of them it is. */
  at: number
}

/** Where each layer of a list stands, in the order of the list. */
export function storeyPlaces<L extends Marked>(layers: readonly L[]): StoreyPlace<L>[] {
  return storeyRuns(layers).flatMap((run, storey) => run.map((_, at) => ({ storey, run, at })))
}

/** Makes a layer say that it stands beside the layer before it, or say nothing: the one writer of the mark. */
export function keepBeside(layer: Layer, beside: boolean | undefined): void {
  if (beside) layer.beside = true
  else delete layer.beside
}

/** The layer as the first of a storey: the very layer where it bears no mark, else a copy of it without the mark. */
export function leading(layer: Layer): Layer {
  if (!('beside' in layer)) return layer
  const { beside: _beside, ...first } = layer
  return first
}
