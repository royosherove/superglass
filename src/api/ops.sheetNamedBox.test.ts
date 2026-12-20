import { expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../model/defaults'
import { keepSheetShape, SHEET_SHAPES, sheetBoxKept } from '../model/layerSheet'
import type { SheetBox } from '../model/layerSheet'
import { sheetBoxRect, sheetPlaces } from '../model/sheetPlace'
import type { ArchDocument } from '../model/types'
import { applyOps } from './ops'

/*
 * The box that a refusal of "sheet" says, on grids that are not whole numbers: a box said by its middle and its
 * size does not always reckon back to the lines of such a grid, and the box that is said is taken all the same.
 */

/** Grids on which a line reckoned from a middle and a size can lie a last digit off. */
const GRIDS = [1.1, 3.3, 3.7, 7.3, 13.37, 19.99, 33.3, 199.9]
const LAYERS = 2_000

/** Numbers from 0 to 1 by chance, the same ones in every run. */
function chance(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

/** A layer "low" with one to four shapes whose rims lie on lines of the grid, the layer in that outline. */
function layerByChance(next: () => number, grid: number, outline: string): ArchDocument {
  const whole = (most: number): number => Math.floor(next() * most)
  const doc = createDocument('Grids')
  doc.settings.gridSize = grid
  doc.layers = [createLayer('Storage', 0, 'low')]
  doc.groundLayerId = 'low'
  const far = [0, 0, -40_000, 123_000][whole(4)]
  const spread = [30, 400, 5_000][whole(3)]
  for (let at = 0; at <= whole(4); at += 1) {
    const place = (): number => Math.round(((next() - 0.5) * spread) / grid) * grid
    const size = { width: 2 * grid * (1 + whole(12)), depth: 2 * grid * (1 + whole(9)) }
    const shape = createNode({ id: `n${at}`, layerId: 'low', x: Math.round(far / grid) * grid + place(), z: place(), label: `S${at}`, size })
    shape.rotation = [0, 0, 90, 180, 270][whole(5)]
    doc.nodes[shape.id] = shape
  }
  keepSheetShape(doc.layers[0], outline)
  return doc
}

const sized = (doc: ArchDocument, sheet: SheetBox): ArchDocument => applyOps(doc, [{ op: 'updateLayer', layer: 'low', sheet }]).doc

/** The box that the refusal of a box of 1 x 1 says. */
function boxNamed(doc: ArchDocument): SheetBox {
  try {
    sized(doc, { x: 0, z: 0, width: 1, depth: 1 })
  } catch (error) {
    const [, written] = /is (\{[^}]*\})\.$/.exec((error as Error).message) ?? []
    return JSON.parse(written ?? 'null') as SheetBox
  }
  throw new Error('a box of 1 x 1 was taken')
}

it(`takes the box that a refusal says, as the sheet that is then drawn, on ${LAYERS} layers over grids that are not whole numbers`, () => {
  const next = chance(20261220)
  const refused: string[] = []
  const drawnOtherwise: string[] = []
  for (let at = 0; at < LAYERS; at += 1) {
    const grid = GRIDS[at % GRIDS.length]
    const outline = SHEET_SHAPES[at % SHEET_SHAPES.length]
    const doc = layerByChance(next, grid, outline)
    const named = boxNamed(doc)
    const told = `${outline} on a grid of ${grid}: ${JSON.stringify(named)}`
    try {
      const after = sized(doc, named)
      const same = JSON.stringify(sheetBoxKept(after.layers[0])) === JSON.stringify(named) && JSON.stringify(sheetPlaces(after, true).layers.get('low')) === JSON.stringify(sheetBoxRect(named))
      if (!same) drawnOtherwise.push(told)
    } catch {
      refused.push(told)
    }
  }
  expect({ refused, drawnOtherwise }).toEqual({ refused: [], drawnOtherwise: [] })
}, 120_000)
