import type { ArtElement, Artwork } from '../../art'
import type { Hears } from '../../art/drawn'
import { stillTheMiddle } from '../../art/run'
import type { Run } from '../../art/run'
import type { Color, ID } from '../../model/types'
import type { FlatDiagram, FlatShape } from './types'

/** An element of a picture with what it may say of how its fill runs from one colour to the next (src/art/run.ts). */
type Running = ArtElement & { run?: Run }

/** The pictures without their runs, each by the picture it was made from: what a writer keeps by its picture is kept once. */
const withoutRuns = new WeakMap<Artwork, Artwork>()

/**
 * Whether a painter that draws runs would draw this one: the colour that is painted on the element (the shape's
 * fill on a body, as every painter lays it) is still the middle of its run.
 */
function runsAsPainted(element: Running, bodyFill: Color): boolean {
  if (element.run === undefined || element.fill === null) return false
  return stillTheMiddle(element.role === 'body' ? bodyFill : element.fill, element.run)
}

/** An element in its one flat colour: as it stands, without what it says of a run. */
function flatFill({ run: _run, ...element }: Running): ArtElement {
  return element
}

/**
 * The picture of a shape for a writer that cannot draw a fill that runs from one colour to the next: each
 * element keeps its one flat colour and says no run. `tell` hears of the shape where a run would have been
 * drawn; where another colour is painted over it (a colour of the person's, a mark's colour, one ink) every
 * painter draws one colour and nothing is told. A picture in which nothing runs is handed back as it came.
 */
export function pictureInOneColour(art: Artwork, bodyFill: Color, shape: ID, tell: Hears): Artwork {
  const elements: readonly Running[] = art.elements
  if (!elements.some((element) => element.run !== undefined)) return art
  if (elements.some((element) => runsAsPainted(element, bodyFill))) tell('run-one-colour', shape)
  let plain = withoutRuns.get(art)
  if (!plain) {
    plain = { ...art, elements: elements.map((element) => (element.run === undefined ? element : flatFill(element))) }
    withoutRuns.set(art, plain)
  }
  return plain
}

/**
 * A flat drawing for a writer that cannot draw a fill that runs from one colour to the next: the picture of each
 * shape is without its runs (`pictureInOneColour`), and `tell` hears of each shape on which one would have been
 * drawn, by its id. A drawing in which no picture runs is handed back as it came.
 */
export function picturesInOneColour(flat: FlatDiagram, tell: Hears): FlatDiagram {
  let turned = false
  const plain = (shape: FlatShape): FlatShape => {
    const art = shape.art && pictureInOneColour(shape.art, shape.fill, shape.id, tell)
    if (art === shape.art) return shape
    turned = true
    return { ...shape, art }
  }
  const layers = flat.layers.map((layer) => ({ ...layer, shapes: layer.shapes.map(plain) }))
  return turned ? { ...flat, layers } : flat
}
