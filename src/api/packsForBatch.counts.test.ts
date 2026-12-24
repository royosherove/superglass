import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { forgetTilesOf, packArtwork, registerShapeTheme } from '../art/registry'
import { takePackSetsHere } from '../extend/icons/packSetsHere'
import { conceptById, createDocument, createNode, layCopiedConcepts } from '../model/defaults'
import { everyContent, layCopiedRuns } from '../model/factory'
import type { ArchDocument, NodeItem } from '../model/types'
import { copiedShapeId } from '../packs/id'
import { keepShapesOfWorkspace, packsNamedHere } from '../packs/shapesHere'
import type { PackHanded } from '../packs/shapesHere'
import { withPackShapesLaid } from './packsForBatch'
import { readPack, readShape } from './testing/laidPacksKit'

/** The folder of the workspace that the rows name and ask for. */
const YARD = '/srv/yard'

/**
 * What a batch run with the shapes of installed packs laid costs, by counts: how often it walks the drawing,
 * asks the kept shapes, lays and forgets, and how much of what is kept it copies.
 */

vi.mock('../packs/shapesHere', async (original) => {
  const real = await original<typeof import('../packs/shapesHere')>()
  return { ...real, packsNamedHere: vi.fn(real.packsNamedHere) }
})
vi.mock('../model/defaults', async (original) => {
  const real = await original<typeof import('../model/defaults')>()
  return { ...real, layCopiedConcepts: vi.fn(real.layCopiedConcepts) }
})
vi.mock('../model/factory', async (original) => {
  const real = await original<typeof import('../model/factory')>()
  return { ...real, layCopiedRuns: vi.fn(real.layCopiedRuns), everyContent: vi.fn(real.everyContent) }
})
vi.mock('../art/registry', async (original) => {
  const real = await original<typeof import('../art/registry')>()
  return { ...real, forgetTilesOf: vi.fn(real.forgetTilesOf) }
})

const PACKS = 20
const SHAPES = 200
/** The packs of a workspace at the bound of its list: 20 packs of 200 shapes each. */
const yards = (): PackHanded[] => Array.from({ length: PACKS }, (_, pack) => readPack(`yard-${pack}`, `Yard ${pack}`, ...Array.from({ length: SHAPES }, (_unused, nth) => readShape(`part-${nth}`))))
const part = (pack: number, nth: number): string => copiedShapeId(`yard-${pack}`, `part-${nth}`)!

let looks = 0
let hand: (packs: readonly PackHanded[]) => void

/** How often each step of a batch happened since the row began. */
const counted = () => ({
  walks: vi.mocked(everyContent).mock.calls.length,
  looks,
  asks: vi.mocked(packsNamedHere).mock.calls.length,
  lays: [vi.mocked(layCopiedConcepts).mock.calls.length, vi.mocked(layCopiedRuns).mock.calls.length],
  forgets: vi.mocked(forgetTilesOf).mock.calls.length,
})

beforeEach(() => {
  hand = keepShapesOfWorkspace(YARD)
  takePackSetsHere(() => {
    looks += 1
    return null
  })
  looks = 0
  vi.clearAllMocks()
})

afterEach(() => takePackSetsHere(() => null))

describe('what a batch costs that runs with the shapes of packs laid', () => {
  it('walks once and does nothing else where no id is met: no look, no ask, no laying and no forgetting', () => {
    hand(yards())
    let runs = 0
    withPackShapesLaid(YARD, createDocument(), [{ op: 'addShape', label: 'Plain' }], () => void (runs += 1))
    expect(runs).toBe(1)
    expect(counted()).toEqual({ walks: 1, looks: 0, asks: 0, lays: [0, 0], forgets: 0 })
  })

  it('looks once, asks once, lays three times and forgets twice where it lays', () => {
    hand(yards())
    withPackShapesLaid(YARD, createDocument(), [part(3, 7), part(3, 8), part(11, 0)], () => undefined)
    expect(counted()).toEqual({ walks: 1, looks: 1, asks: 1, lays: [3, 3], forgets: 2 })
    expect([...vi.mocked(packsNamedHere).mock.calls[0][0]].sort()).toEqual(['yard-11', 'yard-3'])
  })

  it('looks once and asks once, and lays and forgets nothing, where the kept packs hold none of the ids', () => {
    withPackShapesLaid(YARD, createDocument(), [part(3, 7)], () => undefined)
    hand(yards())
    withPackShapesLaid(YARD, createDocument(), [copiedShapeId('quarry', 'block')], () => undefined)
    expect(counted()).toEqual({ walks: 2, looks: 2, asks: 2, lays: [0, 0], forgets: 0 })
  })

  it('copies the shapes of one pack and makes one concept for a batch that names one shape beside 4,000 kept', () => {
    hand(yards())
    const copied = vi.spyOn(globalThis, 'structuredClone')
    try {
      const laid = withPackShapesLaid(YARD, createDocument(), [{ op: 'addShape', concept: part(7, 42) }], () => [conceptById(part(7, 42)) !== undefined, conceptById(part(7, 43)) !== undefined, conceptById(part(8, 42)) !== undefined])
      expect(laid).toEqual([true, false, false])
      expect(copied.mock.calls.map(([value]) => (value as PackHanded).shapes.length)).toEqual([SHAPES])
      expect(vi.mocked(layCopiedConcepts).mock.calls.map(([concepts]) => concepts.length)).toEqual([0, 1, 0])
    } finally {
      copied.mockRestore()
    }
  })

  it('walks once and asks once for a drawing of 20,000 shapes that names 20,000 different ids', () => {
    hand(yards())
    const doc: ArchDocument = createDocument()
    const layerId = doc.layers[0].id
    const nodes: Record<string, NodeItem> = {}
    for (let pack = 0; pack < 100; pack++) {
      for (let nth = 0; nth < SHAPES; nth++) {
        const node: NodeItem = { ...createNode({ layerId }), concept: part(pack, nth) }
        nodes[node.id] = node
      }
    }
    expect(Object.keys(nodes)).toHaveLength(20_000)
    const laid = withPackShapesLaid(YARD, { ...doc, nodes }, [], () => [conceptById(part(0, 0)) !== undefined, conceptById(part(19, 199)) !== undefined, conceptById(part(20, 0)) !== undefined])
    expect(laid).toEqual([true, true, false])
    expect(counted()).toEqual({ walks: 1, looks: 1, asks: 1, lays: [3, 3], forgets: 2 })
    expect(vi.mocked(layCopiedConcepts).mock.calls[1][0]).toHaveLength(PACKS * SHAPES)
  })

  it('leaves nothing of a thousand runs with a thousand ids: no concept and no picture answers for any of them', () => {
    const SLATE = { id: 'row-count-slate', name: 'Slate', description: 'Made up for a row.' }
    const giveBack = registerShapeTheme(SLATE, {})
    const ids = Array.from({ length: 1000 }, (_, nth) => copiedShapeId('mint', `coin-${nth}`)!)
    hand([readPack('mint', 'Mint', ...ids.map((_, nth) => readShape(`coin-${nth}`, { glyph: 'brain' })))])
    try {
      let tiles = 0
      for (const id of ids) tiles += withPackShapesLaid(YARD, createDocument(), [id], () => (packArtwork(`${SLATE.id}/${id}`) === null ? 0 : 1))
      expect(tiles).toBe(1000)
      expect(ids.filter((id) => conceptById(id) !== undefined || packArtwork(`${SLATE.id}/${id}`) !== null)).toEqual([])
    } finally {
      giveBack()
      forgetTilesOf(ids)
    }
  })
})
