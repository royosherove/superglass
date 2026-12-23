import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../../../model/defaults'
import { applyLayerMerge, planLayerMerge } from '../../../model/layers'
import { applyLayerSplit, letGoOfSplitBox, planLayerSplit } from '../../../model/layerSplit'
import type { ArchDocument, ID, NodeItem } from '../../../model/types'
import { loadSample } from '../../../samples'
import { useDoc } from '../../../store/docStore'
import { BAR_ROOM, FULL_TAN, ISO_AZIMUTH, ISO_POLAR } from '../constants'
import { viewBasis, viewProjector } from '../math'
import { frameContent } from '../rig/framing'
import { BESIDE, nameColumns, namePlate, NAMES_IN_COLUMN, plateCorners } from './namePlate'
import type { SheetName } from './namePlate'
import { CORNERS_OF_TURN, namesOfLayers, platesSaid, platesThatMeet, shapesBeforePlates } from './plateRows.testkit'
import { TAB } from './tabSlide'

const HALF = 'l_half'
const ROUND = [...Array(360).keys()]
const [FIT, ...OTHER_CORNERS] = CORNERS_OF_TURN
/** How many pixels a world unit covers where the rows look: a drawing far off, at the size of a fit, and near. */
const SCALES = [0.15, 0.3, 0.6]
const PITCH = TAB.height + TAB.gap

/** Splits those shapes off a layer of a drawing, as Split layer does, and merges the half back as Merge down does. */
function split(doc: ArchDocument, layer: ID, goes: readonly ID[]): void {
  const plan = planLayerSplit(doc, layer, goes)
  if ('refusal' in plan) throw new Error(plan.refusal)
  applyLayerSplit(doc, plan, HALF)
}
function mergeBack(doc: ArchDocument, layer: ID): void {
  const merge = planLayerMerge(doc.layers, [layer, HALF], layer)!
  letGoOfSplitBox(doc, merge.keep, merge.gone)
  applyLayerMerge(doc, merge)
}

const least = (shapes: readonly NodeItem[], of: (shape: NodeItem) => number) => shapes.filter((shape) => of(shape) === Math.min(...shapes.map(of)))
/** The halves that the rows split off a layer, each by the shapes of the layer that go. */
const HALVES: Record<string, (shapes: readonly NodeItem[]) => readonly NodeItem[]> = {
  'the north row': (shapes) => least(shapes, (shape) => shape.position.z),
  'the south row': (shapes) => least(shapes, (shape) => -shape.position.z),
  'the shapes furthest east': (shapes) => least(shapes, (shape) => -shape.position.x),
  'the shapes furthest west': (shapes) => least(shapes, (shape) => shape.position.x),
  'an empty half': () => [],
}
const onLayer = (doc: ArchDocument, layer: ID) => Object.values(doc.nodes).filter((shape) => shape.layerId === layer)

/** The example Layered system with a part of Services split off. */
function exampleSplit(goes: (shapes: readonly NodeItem[]) => readonly NodeItem[]): { doc: ArchDocument; services: ID } {
  const doc = loadSample('layered-system')!
  const services = doc.layers.find((layer) => layer.name === 'Services')!.id
  split(doc, services, goes(onLayer(doc, services)).map((shape) => shape.id))
  return { doc, services }
}
const EXAMPLE_HALVES: typeof HALVES = { ...HALVES, 'the three shapes furthest west': (shapes) => [...shapes].sort((a, b) => a.position.x - b.position.x).slice(0, 3) }

/** A drawing of two storeys on a grid: nine shapes in three rows of three on the yard, one on the loft above. */
function yard(gridSize: number): ArchDocument {
  const doc = createDocument('Yard')
  doc.settings.gridSize = gridSize
  doc.layers[0].id = doc.groundLayerId = 'l_yard'
  doc.layers.push(createLayer('Loft', 1, 'l_loft'))
  for (const x of [-480, 0, 480]) for (const z of [-360, 0, 360]) doc.nodes[`s${x}_${z}`] = createNode({ id: `s${x}_${z}`, layerId: 'l_yard', x, z })
  doc.nodes.aloft = createNode({ id: 'aloft', layerId: 'l_loft', x: 0, z: 0 })
  return doc
}
const GRIDS = [1, 20, 200]
/** The yard on each grid with each half split off. */
const yardSplits = (): ArchDocument[] =>
  GRIDS.flatMap((grid) =>
    Object.values(HALVES).map((goes) => {
      const doc = yard(grid)
      split(doc, 'l_yard', goes(onLayer(doc, 'l_yard')).map((shape) => shape.id))
      return doc
    }),
  )

/** How many times a shape of a storey stands before a plate of a name of that storey, from that corner of a turn, over the three scales. */
const before = (doc: ArchDocument, side: number): number => SCALES.reduce((count, pixels) => count + Object.values(shapesBeforePlates(doc, side, pixels)).reduce((a, b) => a + b, 0), 0)

describe('the name of a half that Split layer made, as the camera of a fit sees it', () => {
  it.each(Object.keys(EXAMPLE_HALVES))('has no shape of its storey before it, and neither has the name of the layer it was split off: Layered system, %s of Services: 0 and 0', (half) => {
    const { doc, services } = exampleSplit(EXAMPLE_HALVES[half])
    for (const pixels of SCALES) {
      const counts = shapesBeforePlates(doc, FIT, pixels)
      expect([counts[HALF], counts[services]]).toEqual([0, 0])
    }
  })

  it('has no shape of its storey before it in a drawing of nine shapes split to the north, south, east and west and with an empty half, on grids of 1, 20 and 200: 0 in fifteen drawings', () => {
    const splits = yardSplits()
    expect(splits).toHaveLength(15)
    expect(splits.map((doc) => before(doc, FIT))).toEqual(Array(15).fill(0))
  })

  it('from the three other corners of a turn the same drawings count as they do', () => {
    expect(OTHER_CORNERS.map((side) => yardSplits().reduce((count, doc) => count + before(doc, side), 0))).toEqual([0, 0, 0])
    expect(OTHER_CORNERS.map((side) => Object.values(EXAMPLE_HALVES).reduce((count, goes) => count + before(exampleSplit(goes).doc, side), 0))).toEqual([0, 0, 0])
  })

  it('meets no plate of its storey from any side, a degree at a time round each of those drawings: 0 meetings', () => {
    const drawings = [...Object.values(EXAMPLE_HALVES).map((goes) => exampleSplit(goes).doc), ...yardSplits()]
    expect(drawings).toHaveLength(21)
    const ofStorey = (doc: ArchDocument) => {
      const names = namesOfLayers(doc)
      const storey = names.find((name) => name.layer === HALF)!.floor
      return names.filter((name) => name.floor === storey)
    }
    for (const doc of drawings) expect(ofStorey(doc)).toHaveLength(2)
    expect(drawings.reduce((met, doc) => met + ROUND.reduce((round, side) => round + platesThatMeet(ofStorey(doc), side), 0), 0)).toBe(0)
  })

  it('goes with its layer: after the split and a merge of the two, every plate stands where it stood before the split, to a thousandth', () => {
    const stood = platesSaid(loadSample('layered-system')!)
    expect(platesSaid(exampleSplit(EXAMPLE_HALVES['the north row']).doc)).not.toBe(stood)
    // A drawing is read once it is as it stays: the sheets of a drawing are kept by the drawing that was asked.
    const { doc, services } = exampleSplit(EXAMPLE_HALVES['the north row'])
    mergeBack(doc, services)
    expect(platesSaid(doc)).toBe(stood)

    const made = yard(20)
    split(made, 'l_yard', HALVES['the shapes furthest east'](onLayer(made, 'l_yard')).map((shape) => shape.id))
    mergeBack(made, 'l_yard')
    expect(platesSaid(made)).toBe(platesSaid(yard(20)))
  })
})

describe('sheets of one storey that lie beside each other', () => {
  const sheet = (minX: number, wide = 400): SheetName => ({ rect: { minX, minZ: 0, maxX: minX + wide, maxZ: 300 }, y: 240, width: 80, floor: 1 })

  it('share a column up to the widest step of a grid apart, and no further: at 200 one column at the box around both, at 201 each name at its own sheet', () => {
    expect(BESIDE).toBe(200)
    const [near, mate] = nameColumns([sheet(0), sheet(400 + BESIDE)])
    expect(near.rect).toEqual({ minX: 0, minZ: 0, maxX: 1000, maxZ: 300 })
    expect([near.down, mate.down]).toEqual([PITCH, 0])
    const apart = [sheet(0), sheet(401 + BESIDE)]
    nameColumns(apart).forEach((column, at) => {
      expect(column.rect).toBe(apart[at].rect)
      expect([column.down, column.tall]).toEqual([0, 0])
    })
  })

  it('share it corner to corner too: two sheets that lie that near on both axes are one column, and one that near on one axis alone is none', () => {
    const corner: SheetName = { rect: { minX: 600, minZ: 500, maxX: 900, maxZ: 800 }, y: 240, width: 60, floor: 1 }
    expect(nameColumns([sheet(0), corner]).map((column) => column.down)).toEqual([PITCH, 0])
    const off: SheetName = { ...corner, rect: { ...corner.rect, minZ: 501, maxZ: 801 } }
    expect(nameColumns([sheet(0), off]).map((column) => column.down)).toEqual([0, 0])
  })

  it('hang from the box around them whatever their outlines: a sheet with a rim of its own a step from a mate hangs with it, and alone it hangs from its rim', () => {
    const rim = [
      { x: 200, z: 0 },
      { x: 400, z: 150 },
      { x: 200, z: 300 },
      { x: 0, z: 150 },
    ]
    const round: SheetName = { ...sheet(0), rim }
    expect(nameColumns([round])[0].rim).toBe(rim)
    const columns = nameColumns([round, sheet(420)])
    expect(columns.map((column) => column.rim)).toEqual([undefined, undefined])
    for (const column of columns) expect(column.rect).toEqual({ minX: 0, minZ: 0, maxX: 820, maxZ: 300 })
  })

  /** So many sheets of one storey in a row, a step of 20 between each two. */
  const row = (count: number, inHand = -1): SheetName[] => [...Array(count).keys()].map((at) => ({ ...sheet(at * 120, 100), ...(at === inHand ? { inHand: true } : {}) }))
  const drawn = (names: readonly SheetName[]) => nameColumns(names).flatMap((column, at) => (column.leftOut ? [] : [at]))
  const counted = (names: readonly SheetName[]) => nameColumns(names).flatMap((column) => (column.more === undefined ? [] : [column.more]))

  it('draw the bound of names and count the others, as sheets that touch do: twelve of thirteen with 1 counted, twelve of 200 with 188, the layer in hand always', () => {
    expect([drawn(row(NAMES_IN_COLUMN)).length, counted(row(NAMES_IN_COLUMN))]).toEqual([NAMES_IN_COLUMN, []])
    expect([drawn(row(13)).length, counted(row(13))]).toEqual([NAMES_IN_COLUMN, [1]])
    expect([drawn(row(200)).length, counted(row(200))]).toEqual([NAMES_IN_COLUMN, [188]])
    expect(drawn(row(200, 3))).toContain(3)
    expect(drawn(row(13, 0))).toContain(0)
  })

  it('count a hidden mate where its name is handed in, and not where it is left out: a column of two on the stage of a person who edits, one name at its own sheet in a fit and a picture', () => {
    const doc = exampleSplit(EXAMPLE_HALVES['the north row']).doc
    doc.layers.find((layer) => layer.name === 'Services')!.visible = false
    const half = (names: ReturnType<typeof namesOfLayers>) => nameColumns(names)[names.findIndex((name) => name.layer === HALF)]
    const [edited, shown] = [namesOfLayers(doc, true), namesOfLayers(doc)]
    expect([half(edited).tall, half(shown).tall]).toEqual([PITCH, 0])
    expect(half(shown).rect).toEqual(shown.find((name) => name.layer === HALF)!.rect)
  })

  it('are asked of each pair of sheets once at the most, whatever the shapes: 200 sheets of one storey read a side of a sheet no more than twice a pair', () => {
    let reads = 0
    const counting = row(200).map((name) => ({
      ...name,
      rect: {
        ...name.rect,
        get minX() {
          reads++
          return name.rect.minX
        },
      },
    }))
    nameColumns(counting)
    const pairs = (200 * 199) / 2
    expect(reads).toBeLessThanOrEqual(2 * pairs + 200)
    // Once a pair; once more for each of the 397 pairs of sheets that lie no further apart than two places of the row; once a sheet for the box around the column.
    expect(reads).toBe(pairs + 397 + 200)
  })
})

describe('the fit of everything, after Split layer', () => {
  /** The stage of a window of 1280 by 720. */
  const STAGE = { width: 932, height: 614 }

  it('holds the plates of the half and of the layer it was split off where their column hangs them: 0 of their eight corners out of the picture or in the strip of the bars', () => {
    useDoc.getState().setDocument(exampleSplit(EXAMPLE_HALVES['the north row']).doc)
    const doc = useDoc.getState().doc
    const framing = frameContent('all', ISO_AZIMUTH, ISO_POLAR, STAGE, { spatial: true, lens: true })!
    const project = viewProjector({ ...framing, azimuth: ISO_AZIMUTH, polar: ISO_POLAR }, STAGE, FULL_TAN)
    const names = namesOfLayers(doc)
    const columns = nameColumns(names)
    const split = names.flatMap((_, at) => (columns[at].tall > 0 ? [at] : []))
    expect(split.map((at) => doc.layers.find((layer) => layer.id === names[at].layer)!.name)).toEqual(['Services', 'Services 2'])
    let out = 0
    for (const at of split) {
      const { y, width } = names[at]
      const plate = namePlate(viewBasis(ISO_AZIMUTH, ISO_POLAR), columns[at].rect, width, ({ head }) => project(new THREE.Vector3(head.x, y, head.z))!.pixels, columns[at].widest, columns[at].rim)
      for (const corner of plateCorners(plate, y, width, columns[at].down)) {
        const seen = project(new THREE.Vector3(corner.x, corner.y, corner.z))!
        if (Math.max(-seen.x, seen.x - STAGE.width, -seen.y, seen.y - (STAGE.height - BAR_ROOM)) > 0.5) out++
      }
    }
    expect(out).toBe(0)
  })
})
