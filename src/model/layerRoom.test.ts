import { beforeEach, describe, expect, it, vi } from 'vitest'
import { artworkFor } from '../art/registry'
import { Rng } from '../sim/rng'
import { createDocument, createLayer, createNode } from './defaults'
import { nodeBaseY, shapeBoxes } from './geometry'
import { gapAbove, layerHeights, ROOM_AIR, ROOM_FULL_FROM, roomShownAs, roomThatShows, USUAL_REACH } from './layerRoom'
import { layerElevation, layerStorey } from './layers'
import { nodeStandingHeight } from './nodeStanding'
import { asDrawn, withStageGaps } from './stageGaps'
import type { ArchDocument, ID, NodeItem } from './types'

vi.mock('../art/registry', async (original) => {
  const registry = await original<typeof import('../art/registry')>()
  return { ...registry, artworkFor: vi.fn(registry.artworkFor) }
})

beforeEach(() => {
  vi.mocked(artworkFor).mockClear()
})

/* --------------------------------------------------------------------------------------------- "Layered system" */

/** Data, Services (the ground layer) and Experience, 240 apart, as the example "Layered system" stands. */
function layered(): ArchDocument {
  const doc = createDocument('Layered')
  doc.layers = [createLayer('Data', 0, 'data'), createLayer('Services', 1, 'services'), createLayer('Experience', 2, 'experience')]
  doc.groundLayerId = 'services'
  doc.settings.layerSpacing = 240
  doc.nodes = {
    cache: createNode({ id: 'cache', layerId: 'data', kind: 'box', size: { height: 24 } }),
    api: createNode({ id: 'api', layerId: 'services', kind: 'box', size: { height: 28 } }),
    shopper: createNode({ id: 'shopper', layerId: 'experience', kind: 'box', size: { height: 28 } }),
  }
  return doc
}

/** The heights of Data, Services and Experience, in that order. */
const stands = (doc: ArchDocument): number[] => {
  const heights = layerHeights(doc, doc.settings.layerSpacing)
  return doc.layers.map((layer) => heights.get(layer.id)!)
}

function tall(doc: ArchDocument, id: ID, height: number): ArchDocument {
  doc.nodes[id].size.height = height
  return doc
}

describe('the layers above a tall shape, by number', () => {
  it('stand as the Spread has them until the top comes within the air of the layer above, then 24 clear of it', () => {
    expect(stands(layered())).toEqual([-240, 0, 240])
    expect(stands(tall(layered(), 'api', 210))).toEqual([-240, 0, 240])
    expect(stands(tall(layered(), 'api', 212))).toEqual([-240, 0, 240])
    expect(stands(tall(layered(), 'api', 220))).toEqual([-240, 0, 244])
    expect(stands(tall(layered(), 'api', 270))).toEqual([-240, 0, 294])
    expect(stands(tall(layered(), 'api', 500))).toEqual([-240, 0, 524])
  })

  it('leave the shape\'s own layer and every layer under it where they stood, under the ground layer too', () => {
    expect(stands(tall(layered(), 'cache', 300))).toEqual([-240, 84, 324])
    expect(stands(tall(tall(layered(), 'cache', 300), 'api', 500))).toEqual([-240, 84, 608])
  })

  it('count a lift with the height, and nothing for a shape on the top layer', () => {
    const lifted = layered()
    lifted.nodes.api.lift = 200
    expect(stands(lifted)).toEqual([-240, 0, 252])
    expect(stands(tall(layered(), 'shopper', 600))).toEqual([-240, 0, 240])
  })

  it('count a text by its lift alone: it has no height', () => {
    const doc = layered()
    doc.nodes.note = createNode({ id: 'note', layerId: 'services', kind: 'text', lift: 300 })
    expect(nodeStandingHeight(doc.nodes.note)).toBe(0)
    expect(stands(doc)).toEqual([-240, 0, 324])
  })

  it('keep the space in full from a Spread of 80 up, part of it under 80, and none at 0', () => {
    const at = (spread: number): number[] => {
      const doc = tall(layered(), 'api', 500)
      doc.settings.layerSpacing = spread
      return stands(doc)
    }
    expect(at(200)).toEqual([-200, 0, 524])
    expect(at(120)).toEqual([-120, 0, 524])
    expect(at(ROOM_FULL_FROM)).toEqual([-80, 0, 524])
    expect(at(40)).toEqual([-40, 0, 262])
    expect(at(0).every((height) => height === 0)).toBe(true)
  })

  it('say the gap above one layer: the Spread, or what its tallest shape needs', () => {
    const doc = tall(layered(), 'api', 500)
    expect(gapAbove(doc, 'data')).toBe(240)
    expect(gapAbove(doc, 'services')).toBe(524)
    expect(gapAbove(doc, 'experience')).toBe(240)
    expect(gapAbove(doc, 'nowhere')).toBe(240)
  })

  it('answer for the diagram inside a shape at the Spread it is given', () => {
    const { layers, groundLayerId, nodes } = tall(layered(), 'api', 500)
    expect([...layerHeights({ layers, groundLayerId, nodes }, 100).values()]).toEqual([-100, 0, 524])
  })

  it('hold the two figures of the fold together', () => {
    expect(ROOM_FULL_FROM).toBe(USUAL_REACH + ROOM_AIR)
  })
})

/* --------------------------------------------------------------------------------------------- generated stacks */

const SPREADS = [0, 10, 40, 79, 80, 81, 240, 600, 2000]
const pick = <T>(rng: Rng, from: readonly T[]): T => from[Math.floor(rng.next() * from.length)]
const whole = (rng: Rng, least: number, most: number): number => Math.floor(rng.range(least, most + 1))

/** A height or a lift as drawings have them: mostly small, sometimes past a Spread, now and then the greatest a file takes. */
function extent(rng: Rng): number {
  const chance = rng.next()
  if (chance < 0.5) return whole(rng, 0, USUAL_REACH)
  if (chance < 0.9) return whole(rng, 0, 900)
  return chance < 0.97 ? whole(rng, 0, 100_000) : 100_000
}

/** One to eight layers with any of them the ground layer, eyes open and closed, and up to twelve shapes. */
function generated(seed: number): ArchDocument {
  const rng = new Rng(seed)
  const doc = createDocument(`Stack ${seed}`)
  doc.layers = Array.from({ length: whole(rng, 1, 8) }, (_, index) => ({ ...createLayer(`L${index}`, index, `l${index}`), visible: rng.next() < 0.7 }))
  doc.groundLayerId = pick(rng, doc.layers).id
  doc.settings.layerSpacing = rng.next() < 0.7 ? pick(rng, SPREADS) : whole(rng, 0, 2000)
  doc.nodes = {}
  for (let index = whole(rng, 0, 12); index > 0; index--) {
    const id = `n${index}`
    const kind = pick(rng, ['box', 'cylinder', 'zone', 'text'] as const)
    doc.nodes[id] = createNode({ id, layerId: pick(rng, doc.layers).id, kind, lift: rng.next() < 0.3 ? extent(rng) : 0, size: kind === 'text' ? {} : { height: extent(rng) } })
    doc.nodes[id].locked = rng.next() < 0.2
  }
  return doc
}

const SEEDS = Array.from({ length: 400 }, (_, seed) => seed + 1)
const reach = (node: NodeItem): number => node.lift + nodeStandingHeight(node)
const heightsOf = (doc: ArchDocument): Map<ID, number> => new Map(layerHeights(doc, doc.settings.layerSpacing))
const usual = (doc: ArchDocument, index: number): number => (index - doc.layers.findIndex((layer) => layer.id === doc.groundLayerId)) * doc.settings.layerSpacing
/** The same drawing as the store would hold it after an edit: new objects all the way down. */
const copied = (doc: ArchDocument): ArchDocument => structuredClone(doc)

describe('the heights of generated stacks', () => {
  it('keep every shape\'s top at least the air under the layer over its own, from a Spread of 80 up', () => {
    let asked = 0
    for (const seed of SEEDS) {
      const doc = generated(seed)
      if (doc.settings.layerSpacing < ROOM_FULL_FROM) continue
      const heights = heightsOf(doc)
      for (const node of Object.values(doc.nodes)) {
        const over = doc.layers[doc.layers.findIndex((layer) => layer.id === node.layerId) + 1]
        if (!over) continue
        asked++
        expect(heights.get(over.id)! - (heights.get(node.layerId)! + reach(node)), `seed ${seed}, shape ${node.id}`).toBeGreaterThanOrEqual(ROOM_AIR)
      }
    }
    expect(asked).toBeGreaterThan(500)
  })

  it('are the layer\'s place less the ground layer\'s, times the Spread, where no need passes the Spread', () => {
    let asked = 0
    for (const seed of SEEDS) {
      const doc = generated(seed)
      for (const node of Object.values(doc.nodes)) {
        node.lift = 0
        if (node.kind !== 'text') node.size.height = Math.min(node.size.height, Math.max(USUAL_REACH, doc.settings.layerSpacing - ROOM_AIR))
      }
      asked++
      expect(doc.layers.map((layer) => heightsOf(doc).get(layer.id)), `seed ${seed}`).toEqual(doc.layers.map((_, index) => usual(doc, index)))
    }
    expect(asked).toBe(SEEDS.length)
  })

  it('move no layer at or under a shape that grows, lower none, and come back with the old height', () => {
    for (const seed of SEEDS) {
      const doc = generated(seed)
      const grown = Object.values(doc.nodes).find((node) => node.kind !== 'text')
      if (!grown) continue
      const before = heightsOf(doc)
      const was = grown.size.height
      const own = doc.layers.findIndex((layer) => layer.id === grown.layerId)

      // In the same document, written in place.
      grown.size.height = was + 1 + seed * 7
      const after = heightsOf(doc)
      doc.layers.forEach((layer, index) => {
        if (index <= own) expect(after.get(layer.id), `seed ${seed}, at or under`).toBe(before.get(layer.id))
        else expect(after.get(layer.id)!, `seed ${seed}, above`).toBeGreaterThanOrEqual(before.get(layer.id)!)
      })
      // In a new document, as the store writes one.
      expect(heightsOf(copied(doc)), `seed ${seed}, a new document`).toEqual(after)

      grown.size.height = was
      expect(heightsOf(doc), `seed ${seed}, back in place`).toEqual(before)
      expect(heightsOf(copied(doc)), `seed ${seed}, back in a new document`).toEqual(before)
    }
  })

  it('are the same whatever eye is open, whatever is locked and in whatever order the shapes are listed', () => {
    for (const seed of SEEDS) {
      const doc = generated(seed)
      const before = heightsOf(doc)
      const turned = copied(doc)
      for (const layer of turned.layers) layer.visible = !layer.visible
      for (const node of Object.values(turned.nodes)) node.locked = !node.locked
      turned.nodes = Object.fromEntries(Object.entries(turned.nodes).reverse())
      expect(heightsOf(turned), `seed ${seed}`).toEqual(before)
    }
  })

  it('are all 0 at a Spread of 0: the layers lie in one plane', () => {
    for (const seed of SEEDS) {
      const doc = generated(seed)
      doc.settings.layerSpacing = 0
      expect([...heightsOf(doc).values()].every((height) => height === 0), `seed ${seed}`).toBe(true)
    }
  })
})

/* ------------------------------------------------------------------------------------------------- what is kept */

/** The drawing with a count of how often the lift of "API gateway" was read: a walk of the shapes reads it. */
function watched(doc: ArchDocument): { doc: ArchDocument; walks: () => number } {
  let read = 0
  const api = { ...doc.nodes.api }
  Object.defineProperty(api, 'lift', {
    enumerable: true,
    get: () => {
      read++
      return 0
    },
  })
  return { doc: { ...doc, nodes: { ...doc.nodes, api } }, walks: () => read }
}

describe('what a walk of the shapes found is kept', () => {
  it('walks a frozen list of shapes once, whatever is asked after', () => {
    const { doc, walks } = watched(tall(layered(), 'cache', 300))
    Object.freeze(doc.nodes)
    expect(stands(doc)).toEqual([-240, 84, 324])
    expect(walks()).toBe(1)

    expect(stands(doc)).toEqual([-240, 84, 324])
    expect(stands({ ...doc, settings: { ...doc.settings, layerSpacing: 600 } })).toEqual([-600, 0, 600])
    // A document made from it with layers switched off, as the cut and an export's frame make one.
    expect(stands({ ...doc, layers: doc.layers.map((layer) => ({ ...layer, visible: false })) })).toEqual([-240, 84, 324])
    expect(stands({ ...doc, layers: doc.layers.slice(1), groundLayerId: 'experience' })).toEqual([-240, 0])
    expect(gapAbove(doc, 'data')).toBe(324)
    expect(walks()).toBe(1)
  })

  it('answers the new heights of a list written in place: a height set, a shape added, a shape sent to another layer', () => {
    const doc = layered()
    expect(stands(doc)).toEqual([-240, 0, 240])
    doc.nodes.api.size.height = 500
    expect(stands(doc)).toEqual([-240, 0, 524])
    doc.nodes.tower = createNode({ id: 'tower', layerId: 'data', kind: 'box', size: { height: 300 } })
    expect(stands(doc)).toEqual([-240, 84, 608])
    doc.nodes.api.layerId = 'experience'
    expect(stands(doc)).toEqual([-240, 84, 324])
    delete doc.nodes.tower
    expect(stands(doc)).toEqual([-240, 0, 240])
  })

  it('asks no picture again of a list that nobody wrote in, frozen or not', () => {
    const doc = layered()
    doc.nodes.api = { ...doc.nodes.api, kind: 'art' }
    stands(doc)
    expect(artworkFor).toHaveBeenCalledTimes(1)
    stands(doc)
    stands({ ...doc, settings: { ...doc.settings, layerSpacing: 100 } })
    expect(artworkFor).toHaveBeenCalledTimes(1)

    // The store freezes a drawing at its first edit, the same list among it: it is held against nothing from then on.
    const { doc: frozen, walks } = watched(doc)
    stands(frozen)
    const read = walks()
    Object.freeze(frozen.nodes)
    stands(frozen)
    const held = walks()
    expect(held).toBeGreaterThan(read)
    stands(frozen)
    expect(walks()).toBe(held)
  })
})

/* ------------------------------------------------------------------------------------ the name every reader asks */

describe('the height of a layer, as every reader asks it', () => {
  it('is the rule\'s answer for the document and its own Spread', () => {
    const doc = tall(tall(layered(), 'cache', 300), 'api', 500)
    expect(doc.layers.map((layer) => layerElevation(doc, layer.id))).toEqual([-240, 84, 608])
    doc.nodes.api.size.height = 28
    expect(doc.layers.map((layer) => layerElevation(doc, layer.id))).toEqual([-240, 84, 324])
  })

  it('is 0 for a layer that is not there', () => {
    expect(layerElevation(tall(layered(), 'cache', 300), 'nowhere')).toBe(0)
  })

  it('is the layer\'s place less the ground layer\'s, times the Spread, for every generated stack with no tall shape', () => {
    for (const seed of SEEDS) {
      const doc = generated(seed)
      for (const node of Object.values(doc.nodes)) {
        node.lift = 0
        if (node.kind !== 'text') node.size.height = Math.min(node.size.height, USUAL_REACH)
      }
      expect(doc.layers.map((layer) => layerElevation(doc, layer.id)), `seed ${seed}`).toEqual(doc.layers.map((_, index) => usual(doc, index)))
    }
  })
})

/* ----------------------------------------------------------------------------------------- the stack's order */

describe('the storey of a layer', () => {
  it('is its place in the stack less the ground layer\'s, whatever stands on the layers', () => {
    const doc = tall(tall(layered(), 'cache', 300), 'api', 500)
    expect(doc.layers.map((layer) => layerStorey(doc, layer.id))).toEqual([-1, 0, 1])
    doc.settings.layerSpacing = 0
    expect(doc.layers.map((layer) => layerStorey(doc, layer.id))).toEqual([-1, 0, 1])
  })

  it('is 0 for a layer that is not there', () => {
    expect(layerStorey(layered(), 'nowhere')).toBe(0)
  })
})

/* ------------------------------------------------------------------------------- room that a stack carries */

/** The drawing at another Spread. */
const spreadTo = (doc: ArchDocument, spread: number): ArchDocument => ({ ...doc, settings: { ...doc.settings, layerSpacing: spread } })

describe('the room under the layers of a stack that shows', () => {
  const at = (spread: number): ArchDocument => {
    const doc = layered()
    doc.settings.layerSpacing = spread
    return withStageGaps(doc, { services: 120, experience: 50 })
  }

  it('is the room as the stack carries it at every Spread over 0, also where it counts for less', () => {
    for (const spread of [20, ROOM_FULL_FROM, 240]) expect(roomThatShows(at(spread))).toEqual({ services: 120, experience: 50 })
  })

  it('is none where the layers lie together: no room shows at a Spread of 0, and the stack carries its room on', () => {
    const together = at(0)
    expect(roomThatShows(together)).toEqual({})
    expect(stands(together).map(Math.abs)).toEqual([0, 0, 0])
    expect(roomThatShows({ ...together, settings: { ...together.settings, layerSpacing: 40 } })).toEqual({ services: 120, experience: 50 })
  })

  it('is one record at every asking where the layers lie together, so that a reader who is handed it again sees no change', () => {
    expect(roomThatShows(at(0))).toBe(roomThatShows(at(0)))
    expect(Object.isFrozen(roomThatShows(at(0)))).toBe(true)
  })
})

describe('the room under a layer that a stack carries', () => {
  it('raises that layer and every layer above it by the same, and leaves every layer beneath where it stood', () => {
    expect(stands(withStageGaps(layered(), { services: 120 }))).toEqual([-240, 120, 360])
    expect(stands(withStageGaps(layered(), { experience: 50 }))).toEqual([-240, 0, 290])
    expect(stands(withStageGaps(layered(), { services: 120, experience: 50 }))).toEqual([-240, 120, 410])
  })

  it('is none under the lowest layer, whichever layer is the ground layer, and none in a stack of one layer', () => {
    const doc = withStageGaps(layered(), { services: 120 })
    const [data, services, experience] = doc.layers
    expect(stands({ ...doc, layers: [services, data, experience] })).toEqual([0, 240, 480])
    expect(stands({ ...doc, layers: [services] })).toEqual([0])
    expect(stands({ ...doc, groundLayerId: 'data' })).toEqual([0, 360, 600])
    expect(stands(withStageGaps(layered(), { data: 500 }))).toEqual([-240, 0, 240])
  })

  it('adds to the room that a tall shape beneath it needs', () => {
    const doc = tall(layered(), 'cache', 300)
    expect(stands(doc)).toEqual([-240, 84, 324])
    expect(stands(withStageGaps(doc, { services: 100 }))).toEqual([-240, 184, 424])
    expect(stands(withStageGaps(doc, { experience: 100 }))).toEqual([-240, 84, 424])
  })

  it('counts in full from a Spread of 80 up, in proportion under it and not at all at 0, and is there again when the Spread is back', () => {
    const doc = withStageGaps(layered(), { services: 200 })
    expect(stands(doc)).toEqual([-240, 200, 440])
    expect(stands(spreadTo(doc, ROOM_FULL_FROM))).toEqual([-80, 200, 280])
    expect(stands(spreadTo(doc, 40))).toEqual([-40, 100, 140])
    expect(stands(spreadTo(doc, 0)).every((height) => height === 0)).toBe(true)
    expect(stands(doc)).toEqual([-240, 200, 440])
  })

  it('shows as a rise of the layer: the room for a rise is the rise itself from a Spread of 80 up and at 0, and more in proportion between', () => {
    expect([0, 20, 40, 80, 240].map((spread) => roomShownAs(60, spread))).toEqual([60, 240, 120, 60, 60])
    for (const spread of [20, 40, 80, 240]) {
      const flat = spreadTo(layered(), spread)
      const raised = withStageGaps(flat, { experience: roomShownAs(60, spread) })
      expect(stands(raised)[2] - stands(flat)[2]).toBeCloseTo(60, 9)
    }
  })

  it('stays under the id of its layer through a reorder, and under a layer whose eye is closed and that is locked', () => {
    const doc = withStageGaps(layered(), { experience: 100 })
    const [data, services, experience] = doc.layers
    expect(stands({ ...doc, layers: [data, experience, services] })).toEqual([-480, -140, 100])
    expect(stands({ ...doc, layers: [experience, data, services] })).toEqual([-480, -240, 0])
    expect(stands({ ...doc, layers: [data, services, { ...experience, visible: false, locked: true }] })).toEqual([-240, 0, 340])
  })

  it('counts nothing for a layer that is not in the stack', () => {
    const doc = withStageGaps(layered(), { experience: 100 })
    expect(stands({ ...doc, layers: doc.layers.slice(0, 2) })).toEqual([-240, 0])
  })

  it('answers one list of shapes without room, with it, with other room and without again, each time by its own heights', () => {
    const doc = layered()
    expect(stands(doc)).toEqual([-240, 0, 240])
    expect(stands(withStageGaps(doc, { services: 120 }))).toEqual([-240, 120, 360])
    expect(stands(withStageGaps(doc, { services: 300 }))).toEqual([-240, 300, 540])
    expect(stands(asDrawn(withStageGaps(doc, { services: 300 })))).toEqual([-240, 0, 240])
    expect(stands(doc)).toEqual([-240, 0, 240])
  })

  it('asks no shape again when the room changes', () => {
    const { doc, walks } = watched(layered())
    Object.freeze(doc.nodes)
    expect(stands(doc)).toEqual([-240, 0, 240])
    for (const room of [120, 300, 0]) stands(withStageGaps(doc, { services: room }))
    expect(stands(withStageGaps(doc, { services: 120 }))).toEqual([-240, 120, 360])
    expect(walks()).toBe(1)
  })

  it('shares one table between two documents with equal room in two records', () => {
    const doc = layered()
    const one = withStageGaps(doc, { services: 120 })
    const other = withStageGaps(doc, { services: 120, data: 7 })
    expect(layerHeights(one, 240)).toBe(layerHeights(other, 240))
    expect(layerHeights(one, 240)).not.toBe(layerHeights(doc, 240))
  })

  it('is in what layerElevation, nodeBaseY and shapeBoxes answer', () => {
    const doc = withStageGaps(layered(), { experience: 100 })
    expect(layerElevation(doc, 'experience')).toBe(340)
    expect(nodeBaseY(doc, doc.nodes.shopper)).toBe(340)
    expect(shapeBoxes(doc, [doc.nodes.api, doc.nodes.shopper]).map((box) => box.min.y)).toEqual([0, 340])
  })

  it('leaves the gap above a layer, which the shapes and the Spread make, as it is', () => {
    const doc = tall(layered(), 'cache', 300)
    const raised = withStageGaps(doc, { services: 100, experience: 100 })
    for (const { id } of doc.layers) expect(gapAbove(raised, id)).toBe(gapAbove(doc, id))
    expect(gapAbove(raised, 'data')).toBe(324)
  })
})
