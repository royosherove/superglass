import { keepBeside, leading, standsBeside } from './storey'
import type { Layer } from './types'

/**
 * The one writer of the list of layers of a diagram, the lowest layer first. Whoever adds a layer, takes one
 * out, moves one or lays a list anew does it by these lines: the store of the window, an operation, a merge, a
 * shape wrapped into a diagram of its own or brought out of one. A test that reads the sources holds that no
 * other file writes such a list.
 *
 * One place, so that a rule of the whole list has one place to stand. The rule that it holds: the layers of one
 * storey (./storey) are a run of the list, and a run stays together through every write. A layer that is added
 * or moved has a storey of its own and never lands inside a run, unless it is added beside a layer: then it
 * joins the run of that layer. A run whose first layer goes is led by the next, and the lowest layer of a list
 * stands beside nothing. In a list where no layer shares a storey each of these does what its name says.
 *
 * Pure. Each changes the list, or the diagram, that it is handed.
 */

/** A diagram, as far as its list of layers goes. */
interface Listed {
  layers: Layer[]
}

/** The first place from `at` on, going `by`, at which a layer does not stand beside the one before it: no place inside a run. */
function pastRun(layers: readonly Layer[], at: number, by: 1 | -1): number {
  let place = at
  while (standsBeside(layers, place)) place += by
  return place
}

/** Makes the `at`-th layer of a list the first of its storey, where the list has such a layer. */
function leadFrom(layers: Layer[], at: number): void {
  const layer = layers[at]
  if (layer && leading(layer) !== layer) layers[at] = leading(layer)
}

/**
 * Adds a layer as the `at`-th of the list, counted from the lowest; at the length of the list it is the top.
 * It has a storey of its own: where that place is inside a run it lands above the run, and it stands beside
 * nothing, whatever the layer that was handed says (a copy of a layer is added so).
 */
export function addLayerAt(layers: Layer[], at: number, layer: Layer): void {
  layers.splice(pastRun(layers, at, 1), 0, leading(layer))
}

/**
 * Adds a layer to the storey of the `at`-th layer of the list: it lands right after that layer, before the
 * layers that stood beside it already, and the layer that is handed says from then on that it stands beside.
 * Where the list has no `at`-th layer nothing is added.
 */
export function addLayerBeside(layers: Layer[], at: number, layer: Layer): void {
  if (!layers[at]) return
  keepBeside(layer, true)
  layers.splice(at + 1, 0, layer)
}

/** Takes the `at`-th layer out of the list. Where it was the first of a run, the next is the first. */
export function takeLayerAt(layers: Layer[], at: number): void {
  const led = !standsBeside(layers, at)
  layers.splice(at, 1)
  if (led) leadFrom(layers, at)
}

/**
 * Moves the `from`-th layer: it is the `to`-th of the list afterwards, with a storey of its own. Where that
 * place is inside a run it lands past the run, on the side that it was moved towards.
 */
export function moveLayerAt(layers: Layer[], from: number, to: number): void {
  if (from === to) return
  const layer = layers[from]
  takeLayerAt(layers, from)
  layers.splice(pastRun(layers, to, to < from ? -1 : 1), 0, leading(layer))
}

/**
 * Keeps the layers of a diagram that `stays` says and lets the others go. The diagram holds a new list. The
 * first that stays of a run is the first of what is left of it.
 */
export function keepLayers(diagram: Listed, stays: (layer: Layer) => boolean): void {
  const before = diagram.layers
  let led = false
  const kept: Layer[] = []
  before.forEach((layer, at) => {
    if (!standsBeside(before, at)) led = false
    if (!stays(layer)) return
    kept.push(led ? layer : leading(layer))
    led = true
  })
  diagram.layers = kept
}

/** Lays a whole list in the place of the diagram's own. Its lowest layer stands beside nothing. */
export function layLayers(diagram: Listed, layers: Layer[]): void {
  leadFrom(layers, 0)
  diagram.layers = layers
}
