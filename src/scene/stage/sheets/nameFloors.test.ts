import { describe, expect, it } from 'vitest'
import { layerElevation } from '../../../model/layers'
import { storeyPlaces } from '../../../model/storey'
import { loadSample, SAMPLES } from '../../../samples'
import { viewBasis } from '../math'
import { moreNamesSays, nameColumns, namePlate, NAMES_IN_COLUMN, plateCorners, platesOf } from './namePlate'
import type { SheetName } from './namePlate'
import { layerSheet, nameRim } from './sheetBox'
import { roughTabWidth, TAB, tabLabel } from './tabSlide'

const DEG = Math.PI / 180
const ROUND = [...Array(360).keys()]
const PITCH = TAB.height + TAB.gap

/** Three wings of one storey: two that lie apart, and an annex whose sheet lies over a part of the east wing. */
const WEST = { minX: -900, minZ: -200, maxX: -300, maxZ: 200 }
const EAST = { minX: 300, minZ: -200, maxX: 900, maxZ: 200 }
const ANNEX = { minX: 700, minZ: 100, maxX: 1300, maxZ: 500 }
/** The outline of a sheet that is no square, as a caller hands one over. */
const DIAMOND = [
  { x: -600, z: -200 },
  { x: -300, z: 0 },
  { x: -600, z: 200 },
  { x: -900, z: 0 },
]
const west: SheetName = { rect: WEST, y: 240, width: 90, floor: 1, rim: DIAMOND }
const east: SheetName = { rect: EAST, y: 240, width: 120, floor: 1 }
const annex: SheetName = { rect: ANNEX, y: 240, width: 70, floor: 1 }

/** The box of each plate on the screen of a camera `side` degrees round that looks down by 35 degrees, a world unit covering `pixels`. */
function onScreen(names: readonly SheetName[], side: number, pixels = 0.3) {
  const axes = viewBasis(side * DEG, 55 * DEG)
  return nameColumns(names).map((column, index) => {
    const { y, width } = names[index]
    const plate = namePlate(axes, column.rect, width, () => pixels, column.widest, column.rim)
    const corners = plateCorners(plate, y, width, column.down).map((corner) => ({
      x: (corner.x * axes.right.x + corner.y * axes.right.y + corner.z * axes.right.z) * pixels,
      y: (corner.x * axes.up.x + corner.y * axes.up.y + corner.z * axes.up.z) * pixels,
    }))
    return {
      left: Math.min(...corners.map((corner) => corner.x)),
      right: Math.max(...corners.map((corner) => corner.x)),
      foot: Math.min(...corners.map((corner) => corner.y)),
      top: Math.max(...corners.map((corner) => corner.y)),
    }
  })
}

/** How many pairs of plates meet on that screen. */
function meetings(names: readonly SheetName[], side: number): number {
  const plates = onScreen(names, side)
  let met = 0
  plates.forEach((one, index) => {
    for (const other of plates.slice(index + 1)) if (Math.max(other.left - one.right, one.left - other.right, other.foot - one.top, one.foot - other.top) <= 0) met++
  })
  return met
}

describe('the names of layers that share a storey', () => {
  it('hang each from its own sheet where the two sheets lie apart: two plates, none under the other, each with the rim of its own sheet', () => {
    const [first, second] = nameColumns([west, east])
    expect(first.rect).toBe(WEST)
    expect(second.rect).toBe(EAST)
    expect([first.down, first.tall, first.widest]).toEqual([0, 0, 90])
    expect([second.down, second.tall, second.widest]).toEqual([0, 0, 120])
    expect(first.rim).toBe(DIAMOND)
    expect(second.rim).toBeUndefined()
  })

  it('stand as a column of two at the box around the two sheets that lie over one another, beside one name alone', () => {
    const [alone, lower, upper] = nameColumns([west, east, annex])
    expect(alone.rect).toBe(WEST)
    expect([alone.down, alone.tall, alone.widest]).toEqual([0, 0, 90])
    const around = { minX: 300, minZ: -200, maxX: 1300, maxZ: 500 }
    expect(lower.rect).toEqual(around)
    expect(upper.rect).toEqual(around)
    expect([lower.down, upper.down]).toEqual([PITCH, 0])
    expect([lower.tall, lower.widest, upper.tall, upper.widest]).toEqual([PITCH, 120, PITCH, 120])
  })

  it('are one group through a chain: a sheet that touches two that lie apart joins all three in one column', () => {
    const bridge: SheetName = { rect: { minX: -300, minZ: 200, maxX: 300, maxZ: 400 }, y: 240, width: 50, floor: 1 }
    const columns = nameColumns([west, bridge, east])
    for (const column of columns) expect(column.rect).toEqual({ minX: -900, minZ: -200, maxX: 900, maxZ: 400 })
    expect(columns.map((column) => column.down)).toEqual([2 * PITCH, PITCH, 0])
  })

  it('meet no other plate from any side round the drawing, a degree at a time: 0 meetings of the two wings and 0 of the three', () => {
    expect(ROUND.reduce((met, side) => met + meetings([west, east], side), 0)).toBe(0)
    expect(ROUND.reduce((met, side) => met + meetings([west, east, annex], side), 0)).toBe(0)
  })

  it('stand as they do with no storey said where every sheet of the storey lies over another', () => {
    const over = [east, annex, { ...east, rect: { minX: 800, minZ: -300, maxX: 1000, maxZ: 150 }, width: 140 }]
    expect(nameColumns(over)).toEqual(nameColumns(over.map(({ floor: _floor, ...name }) => name)))
  })

  it('stand as one column where a height holds layers of several storeys, and where a name says no storey', () => {
    const flat = [{ ...west, floor: 0 }, east, annex]
    const unsaid = [{ rect: WEST, y: 240, width: 90 }, east, annex]
    for (const names of [flat, unsaid]) {
      const columns = nameColumns(names)
      for (const column of columns) expect(column.rect).toEqual({ minX: -900, minZ: -200, maxX: 1300, maxZ: 500 })
      expect(columns.map((column) => column.down)).toEqual([2 * PITCH, PITCH, 0])
      expect(columns.some((column) => column.rim)).toBe(false)
    }
  })

  it('change no plate of a shipped example at four Spreads: 0 names hang elsewhere than with no storey said, and 0 are left out', () => {
    let elsewhere = 0
    for (const { id } of SAMPLES) {
      const doc = loadSample(id)!
      const storeys = storeyPlaces(doc.layers)
      for (const spread of [0, 120, 240, 480]) {
        doc.settings.layerSpacing = spread
        const unsaid = doc.layers.map((layer) => ({ rect: layerSheet(doc, layer.id), y: layerElevation(doc, layer.id), width: roughTabWidth(tabLabel(layer.name)), rim: nameRim(doc, layer.id) }))
        const said = nameColumns(unsaid.map((name, at) => ({ ...name, floor: storeys[at].storey })))
        nameColumns(unsaid).forEach((column, at) => {
          if (JSON.stringify(column) !== JSON.stringify(said[at]) || said[at].leftOut) elsewhere++
        })
      }
    }
    expect(elsewhere).toBe(0)
  })
})

describe('a column of more names than it draws', () => {
  /** Two hundred wings of one storey, the lowest first, whose sheets lie over one another; each name a little wider than the one before. */
  const wings = (inHand = -1): SheetName[] =>
    [...Array(200).keys()].map((at) => ({ rect: { minX: at, minZ: -100, maxX: 600 + at, maxZ: 300 }, y: 240, width: 60 + at, floor: 1, ...(at === inHand ? { inHand: true } : {}) }))
  const drawnOf = (names: readonly SheetName[]) => nameColumns(names).flatMap((column, at) => (column.leftOut ? [] : [at]))

  it('draws the names of its highest layers and no more: of 200 it draws the bound and leaves the others out', () => {
    const columns = nameColumns(wings())
    expect(drawnOf(wings())).toEqual([...Array(NAMES_IN_COLUMN).keys()].map((place) => 200 - NAMES_IN_COLUMN + place))
    expect(columns.filter((column) => column.leftOut)).toHaveLength(200 - NAMES_IN_COLUMN)
  })

  it('is as tall and as wide as the plates that it draws, the one that counts among them, and hangs from the box around every sheet of it', () => {
    const drawn = nameColumns(wings()).filter((column) => !column.leftOut)
    expect(drawn.map((column) => column.down)).toEqual([...Array(NAMES_IN_COLUMN).keys()].map((place) => (NAMES_IN_COLUMN - 1 - place) * PITCH))
    for (const column of drawn) {
      expect([column.tall, column.widest]).toEqual([NAMES_IN_COLUMN * PITCH, 259])
      expect(column.rect).toEqual({ minX: 0, minZ: -100, maxX: 799, maxZ: 300 })
    }
  })

  it('always draws the name of the layer in hand: it takes the lowest place, and one name fewer of the highest is left as it was', () => {
    const names = wings(7)
    expect(drawnOf(names)).toEqual([7, ...[...Array(NAMES_IN_COLUMN - 1).keys()].map((place) => 201 - NAMES_IN_COLUMN + place)])
    expect(nameColumns(names)[7].down).toBe((NAMES_IN_COLUMN - 1) * PITCH)
    expect(drawnOf(wings(199))).toEqual(drawnOf(wings()))
  })

  it('leaves no name out of a column of the bound, whatever made the column: layers of several storeys on one plane too', () => {
    const flat = wings()
      .slice(0, NAMES_IN_COLUMN)
      .map(({ floor: _floor, ...name }) => name)
    expect(drawnOf(flat)).toHaveLength(NAMES_IN_COLUMN)
    expect(drawnOf([...flat, { rect: WEST, y: 240, width: 40 }])).toEqual([...Array(NAMES_IN_COLUMN).keys()].map((place) => place + 1))
    expect(NAMES_IN_COLUMN).toBeGreaterThan(8)
  })
})

describe('the names that a column leaves out are counted', () => {
  /** So many huts of one storey, the lowest first, whose sheets lie over one another, with short names; `from` moves the group across the plane. */
  const huts = (count: number, from = 0, inHand = -1): SheetName[] =>
    [...Array(count).keys()].map((at) => ({ rect: { minX: from + at, minZ: 0, maxX: from + 500 + at, maxZ: 400 }, y: 480, width: 30 + at, floor: 2, ...(at === inHand ? { inHand: true } : {}) }))
  const counts = (names: readonly SheetName[]) => nameColumns(names).flatMap((column, at) => (column.more === undefined ? [] : [[at, column.more]]))

  it('says its words for one name and for more', () => {
    expect([1, 2, 188].map(moreNamesSays)).toEqual(['1 more layer', '2 more layers', '188 more layers'])
  })

  it('on the one name whose plate hangs lowest: 188 of 200, and with the layer in hand low in the stack on the name of that layer', () => {
    expect(counts(huts(200))).toEqual([[200 - NAMES_IN_COLUMN, 188]])
    expect(counts(huts(200, 0, 5))).toEqual([[5, 188]])
    const lowest = nameColumns(huts(200, 0, 5))[5]
    expect(lowest.down).toBe(lowest.tall - PITCH)
  })

  it('one of thirteen', () => {
    expect(counts(huts(NAMES_IN_COLUMN + 1))).toEqual([[1, 1]])
  })

  it.each([...Array(NAMES_IN_COLUMN).keys()].map((at) => at + 1))('a column of %d names counts nothing and is laid as it was: each plate a step under the one before, as tall as its names', (count) => {
    const names = huts(count)
    expect(nameColumns(names)).toStrictEqual(
      names.map((_, at) => ({ rect: { minX: 0, minZ: 0, maxX: 499 + count, maxZ: 400 }, widest: 29 + count, down: (count - 1 - at) * PITCH, tall: (count - 1) * PITCH })),
    )
  })

  it('by each column for itself: of two groups of one storey that lie apart, fifteen and three, the first counts three and the second nothing', () => {
    expect(counts([...huts(15), ...huts(3, 5000)])).toEqual([[3, 3]])
  })

  it('makes its column one plate and one gap taller than its twelve names, and as wide as the words of the count where no name is wider', () => {
    const drawn = nameColumns(huts(NAMES_IN_COLUMN + 1)).filter((column) => !column.leftOut)
    expect(Math.max(...drawn.map((column) => column.down))).toBe((NAMES_IN_COLUMN - 1) * PITCH)
    for (const column of drawn) expect([column.tall, column.widest]).toEqual([NAMES_IN_COLUMN * PITCH, roughTabWidth('1 more layer')])
    expect(roughTabWidth('1 more layer')).toBeGreaterThan(30 + NAMES_IN_COLUMN)
  })

  it('brings one plate more into a picture, under the lowest name and as wide as its words; a column that leaves no name out brings none', () => {
    const plates = (names: readonly SheetName[]) => nameColumns(names).flatMap((column, at) => (column.leftOut ? [] : platesOf(column, names[at].width)))
    expect(plates(huts(200))).toHaveLength(NAMES_IN_COLUMN + 1)
    expect(plates(huts(NAMES_IN_COLUMN))).toHaveLength(NAMES_IN_COLUMN)
    expect(plates(huts(NAMES_IN_COLUMN + 1))[1]).toEqual({ width: roughTabWidth('1 more layer'), down: NAMES_IN_COLUMN * PITCH })
  })

  it('in no drawing that ships, at any Spread', () => {
    let counted = 0
    for (const { id } of SAMPLES) {
      const doc = loadSample(id)!
      const storeys = storeyPlaces(doc.layers)
      for (const spread of [0, 120, 240, 480]) {
        doc.settings.layerSpacing = spread
        const names = doc.layers.map((layer, at) => ({ rect: layerSheet(doc, layer.id), y: layerElevation(doc, layer.id), width: roughTabWidth(tabLabel(layer.name)), rim: nameRim(doc, layer.id), floor: storeys[at].storey }))
        counted += counts(names).length
      }
    }
    expect(counted).toBe(0)
  })
})
