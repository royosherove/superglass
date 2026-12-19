import type { Layer } from './types'

/**
 * The one writer of the list of layers of a diagram, the lowest layer first. Whoever adds a layer, takes one
 * out, moves one or lays a list anew does it by these lines: the store of the window, an operation, a merge, a
 * shape wrapped into a diagram of its own or brought out of one. A test that reads the sources holds that no
 * other file writes such a list.
 *
 * One place, so that a rule of the whole list has one place to stand. The rule that it will hold: layers that
 * share one height of the stack are a run of the list, and a run stays together through every write. A layer
 * added above one of a run lands above the run, a run whose first layer goes is led by the next, a layer that
 * is moved takes its place whole. No layer shares a height yet, and each of these does what its name says.
 *
 * Pure. Each changes the list, or the diagram, that it is handed.
 */

/** A diagram, as far as its list of layers goes. */
interface Listed {
  layers: Layer[]
}

/** Adds a layer as the `at`-th of the list, counted from the lowest; at the length of the list it is the top. */
export function addLayerAt(layers: Layer[], at: number, layer: Layer): void {
  layers.splice(at, 0, layer)
}

/** Takes the `at`-th layer out of the list. */
export function takeLayerAt(layers: Layer[], at: number): void {
  layers.splice(at, 1)
}

/** Moves the `from`-th layer: it is the `to`-th of the list afterwards. */
export function moveLayerAt(layers: Layer[], from: number, to: number): void {
  const [layer] = layers.splice(from, 1)
  layers.splice(to, 0, layer)
}

/** Keeps the layers of a diagram that `stays` says and lets the others go. The diagram holds a new list. */
export function keepLayers(diagram: Listed, stays: (layer: Layer) => boolean): void {
  diagram.layers = diagram.layers.filter(stays)
}

/** Lays a whole list in the place of the diagram's own. */
export function layLayers(diagram: Listed, layers: Layer[]): void {
  diagram.layers = layers
}
