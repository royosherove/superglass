import type { ArtElement, Artwork } from '../../art'
import type { Hears } from '../../art/drawn'
import { sameColour, sixDigits, stillTheMiddle } from '../../art/run'
import type { Run } from '../../art/run'
import { canvasRun, shapeFillRun } from '../../model/fillRun'
import type { CanvasSaid, RunInSeat } from '../../model/fillRun'
import type { Color, ID, NodeItem } from '../../model/types'
import type { FlatDiagram, FlatPart, FlatShape } from './types'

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
 * The run of a shape's fill that a file carries and tells of: the run that the shape draws on the stage
 * (`shapeFillRun`), asked only of a fill that is a text. Nothing where both ends are one colour: the stage shows
 * one colour there, and so does every file.
 */
export function fillRunForAFile(shape: Pick<NodeItem, 'kind' | 'style'>): RunInSeat | undefined {
  if (typeof shape.style.fill !== 'string') return undefined
  const run = shapeFillRun(shape)
  return run && !sameColour(run.stops[0].color, run.stops[1].color) ? run : undefined
}

/**
 * What the canvas is told by where a file shows it in one colour. It holds a blank, which the id of a shape or
 * of a band never does, and it is no address of a picture, so what is told of the canvas is kept apart from
 * what is told of any of them. No person reads it.
 */
export const CANVAS_TOLD_AS = 'the canvas'

/**
 * The run of the canvas that a file carries and tells of: the run that the canvas draws on the stage
 * (`canvasRun`), while the page colour of the file still is its middle. Nothing for a page that is see-through
 * (`page` null) or in another colour: whoever chose that page sees what was chosen. Nothing where both ends are
 * one colour: the stage shows one colour there, and so does every file.
 */
export function canvasRunForAFile(settings: CanvasSaid, page: Color | null): RunInSeat | undefined {
  const run = canvasRun(settings)
  if (!run || page === null || sameColour(run.stops[0].color, run.stops[1].color)) return undefined
  return stillTheMiddle(sixDigits(page) ?? page, { kind: 'linear', ...run }) ? run : undefined
}

/** A list with each item turned: the list itself where no item changes. */
function eachTurned<Item>(items: Item[], turn: (item: Item) => Item): Item[] {
  let turned: Item[] | undefined
  items.forEach((item, at) => {
    const next = turn(item)
    if (next !== item) (turned ??= [...items])[at] = next
  })
  return turned ?? items
}

/** A part in its one flat colour: as it stands, without what it says of a run and without the strength that the floor of a zone says with its run. */
function flatPart(part: FlatPart): FlatPart {
  if (part.run === undefined) return part
  const { run: _run, fillOpacity: _strength, ...plain } = part
  return plain
}

/**
 * A flat drawing for a writer that cannot draw a fill that runs from one colour to the next: the picture of each
 * shape is without its runs (`pictureInOneColour`) and so is its body, and `tell` hears of each shape on which a
 * run would have been drawn, by its id: once for a picture, once for a fill. The page is without the run of the
 * canvas, and `tell` hears of the canvas under `CANVAS_TOLD_AS`. A drawing in which nothing runs is handed back
 * as it came; where the canvas alone runs, its layers are the ones that came.
 */
export function picturesInOneColour(flat: FlatDiagram, tell: Hears): FlatDiagram {
  const plain = (shape: FlatShape): FlatShape => {
    const art = shape.art && pictureInOneColour(shape.art, shape.fill, shape.id, tell)
    const parts = eachTurned(shape.parts, flatPart)
    if (parts !== shape.parts) tell('run-one-colour', shape.id)
    return art === shape.art && parts === shape.parts ? shape : { ...shape, art, parts }
  }
  const layers = eachTurned(flat.layers, (layer) => {
    const shapes = eachTurned(layer.shapes, plain)
    return shapes === layer.shapes ? layer : { ...layer, shapes }
  })
  if (flat.canvasRun === undefined) return layers === flat.layers ? flat : { ...flat, layers }
  tell('run-one-colour', CANVAS_TOLD_AS)
  const { canvasRun: _run, ...page } = flat
  return { ...page, layers }
}
