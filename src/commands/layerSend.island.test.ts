// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createLayer, createNode } from '../model/defaults'
import { floorSheets, layerTaking } from '../model/layerAcross'
import { keepSheetBox, sheetBoxKept } from '../model/layerSheet'
import { layerIndex } from '../model/layers'
import { keepBeside, storeyRuns } from '../model/storey'
import { harbourPiers } from '../model/testing/harbourPiers'
import { layersNamed } from '../model/testing/storeyStack'
import type { ArchDocument, ID, Layer, Vec2 } from '../model/types'
import { LIMITS, parseDocument, serializeDocument } from '../model/validate'
import { movableIds } from '../scene/interaction/zones'
import { useDoc } from '../store/docStore'
import { whileTheStoreRefuses } from '../store/testing/refuses'
import { registerAllCommands } from './defs'
import { doc, node, resetApp, toasts, ui } from './defs/testkit'
import { carryBarSays, floorOfLayers, keyLandsOn, layerCarrySays, planSend, sendShapes } from './layerSend'
import type { Landing, SendPlan } from './layerSend'
import { toggleSolo } from './solo'

/** How often the sheets of a drawing were reckoned. */
const reckoned = vi.hoisted(() => ({ times: 0 }))

vi.mock('../export', async () => (await import('./defs/standIns')).exportStandIn())
vi.mock('../persistence', async () => (await import('./defs/standIns')).persistenceStandIn())
vi.mock('../scene/interaction', async () => (await import('./defs/standIns')).interactionStandIn())
vi.mock('../model/sheetPlace', async (original) => {
  const real = await original<typeof import('../model/sheetPlace')>()
  const sheetPlaces: typeof real.sheetPlaces = (...asked) => {
    reckoned.times += 1
    return real.sheetPlaces(...asked)
  }
  return { ...real, sheetPlaces }
})

/** The sheet around one shape of the harbour drawing that stands at x 0. */
const AROUND_THE_MIDDLE = { x: 0, z: 0, width: 400, depth: 320 }

function plan(drawing: ArchDocument, ids: ID[], floors: number, leads: ID[] = []): SendPlan {
  const made = planSend(drawing, ids, floors, leads)
  if (!made) throw new Error('no shape may move')
  return made
}

/** The plan's landings as layer ids ('new' for the layer to be made), each with the shapes bound for it. */
const landings = (p: SendPlan) => p.groups.map((g) => [g.on === 'new' ? 'new' : g.on.id, g.ids])

/** The harbour drawing with some layers changed. */
function harbourWith(changes: Record<ID, Partial<Layer>>): ArchDocument {
  const drawing = harbourPiers()
  drawing.layers = drawing.layers.map((layer) => ({ ...layer, ...changes[layer.id] }))
  return drawing
}

/** The harbour drawing with as many layers as a drawing may hold, the new ones over the crane. */
function fullHarbour(): ArchDocument {
  const drawing = harbourPiers()
  drawing.layers = [...drawing.layers, ...layersNamed(...Array.from({ length: LIMITS.layers - drawing.layers.length }, (_, at) => `more${at}`))]
  return drawing
}

describe('the plan of a send that makes an island', () => {
  it('makes one for a shape under the open ground between two kept sheets, going up and going down', () => {
    const up = plan(harbourPiers(), ['buoy'], 1)
    expect(landings(up)).toEqual([['new', ['buoy']]])
    expect(up).toMatchObject({ makes: { floor: 1, box: AROUND_THE_MIDDLE }, lead: { id: 'buoy', to: 'new', stays: false }, locked: null, kept: 0, shows: [] })
    const down = plan(harbourPiers(), ['hook'], -1)
    expect(landings(down)).toEqual([['new', ['hook']]])
    expect(down.makes).toEqual({ floor: 1, box: AROUND_THE_MIDDLE })
  })

  it('lands a shape under either sheet on that layer, as before', () => {
    expect(landings(plan(harbourPiers(), ['underWest'], 1))).toEqual([['west', ['underWest']]])
    expect(landings(plan(harbourPiers(), ['underEast'], 1))).toEqual([['east', ['underEast']]])
    expect(plan(harbourPiers(), ['underEast'], 1).makes).toBeNull()
  })

  it('makes one beside the one layer of a floor that keeps a box, and two floors up as one floor up', () => {
    expect(plan(harbourPiers(), ['depot'], 1).makes).toEqual({ floor: 2, box: { ...AROUND_THE_MIDDLE, x: 600 } })
    expect(plan(harbourPiers(), ['underEast'], 2).makes).toEqual({ floor: 2, box: { ...AROUND_THE_MIDDLE, x: 600 } })
    expect(landings(plan(harbourPiers(), ['buoy'], 2))).toEqual([['crane', ['buoy']]])
  })

  it('is ONE landing with every shape that goes, in one box around them', () => {
    const sent = plan(harbourPiers(), ['underWest', 'buoy', 'underEast'], 1, ['buoy'])
    expect(landings(sent)).toEqual([['new', ['underWest', 'buoy', 'underEast']]])
    expect(sent.makes).toEqual({ floor: 1, box: { x: 0, z: 0, width: 1600, depth: 320 } })
  })

  it('lands them all where the leading shape lands: under a sheet no island is made', () => {
    expect(landings(plan(harbourPiers(), ['underWest', 'buoy'], 1, ['underWest']))).toEqual([['west', ['underWest', 'buoy']]])
  })

  it('makes none for shapes of two layers, though the leading shape stands under the open ground', () => {
    const sent = plan(harbourPiers(), ['shed', 'buoy'], 1, ['buoy'])
    expect(landings(sent)).toEqual([
      ['crane', ['shed']],
      ['west', ['buoy']],
    ])
    expect(sent.makes).toBeNull()
  })

  it('keeps a leading shape that a locked layer keeps, as before', () => {
    const sent = plan(harbourWith({ west: { locked: true }, east: { locked: true } }), ['buoy'], 1)
    expect(sent).toMatchObject({ groups: [], makes: null, locked: { id: 'west' }, kept: 1, lead: { stays: true } })
  })

  it('makes none on the sheet of a hidden layer or of a locked layer: the plan of before', () => {
    expect(landings(plan(harbourWith({ west: { visible: false } }), ['underWest'], 1))).toEqual([['east', ['underWest']]])
    expect(landings(plan(harbourWith({ east: { locked: true } }), ['underEast'], 1))).toEqual([['west', ['underEast']]])
  })

  it('makes none on a floor where a layer keeps no box, and none in a drawing that holds as many layers as it may', () => {
    const loose = harbourPiers()
    keepSheetBox(loose.layers[2], null)
    expect(landings(plan(loose, ['buoy'], 1))).toEqual([['west', ['buoy']]])
    expect(landings(plan(fullHarbour(), ['buoy'], 1))).toEqual([['west', ['buoy']]])
  })

  it('makes none for no step', () => {
    expect(plan(harbourPiers(), ['buoy'], 0)).toMatchObject({ groups: [], makes: null, lead: { stays: true } })
  })

  it('says the words of a layer to be, before the letting go', () => {
    const one = plan(harbourPiers(), ['buoy'], 1)
    expect(layerCarrySays(one)).toEqual({ before: 'A new layer will be created here', layer: null, after: '', also: [] })
    expect(carryBarSays(one)).toBe('A new layer will be created here. Let go to do it. Esc puts it back.')
    const three = plan(harbourPiers(), ['underWest', 'buoy', 'underEast'], 1, ['buoy'])
    expect(layerCarrySays(three).before).toBe('A new layer will be created here for 3 shapes')
  })

  it('reckons the sheets of the floor as often for a hundred shapes that go as for one', () => {
    const crowd = harbourPiers()
    const ids = Array.from({ length: 100 }, (_, at) => `boat${at}`)
    ids.forEach((id, at) => (crowd.nodes[id] = createNode({ id, layerId: 'water', kind: 'box', x: (at % 5) * 40 - 80, z: at * 100 })))
    const reckonedBy = (sent: ID[]): number => {
      reckoned.times = 0
      expect(plan(crowd, sent, 1, [sent[0]]).groups).toEqual([{ on: 'new', ids: sent }])
      return reckoned.times
    }
    // Once by the layer that would take them, once by the island.
    expect([reckonedBy(['boat0']), reckonedBy(ids)]).toEqual([2, 2])
  })
})

/* ------------------------------------------------------------- as before, where a floor has a sheet that follows its shapes */

/** The layer that took a thing on a floor of several layers before a send made islands: kept here for the rows below alone. */
function takerBefore(drawing: ArchDocument, floor: readonly Layer[], place: Vec2, inHand: ReadonlySet<ID>, ownSheets: boolean): Layer {
  const first = floor.find((layer) => layer.visible && !layer.locked)
  if (!first) return floor.find((layer) => !layer.locked) ?? floor[0]
  const taking = layerTaking(floorSheets(drawing, first.id, inHand, ownSheets), first.id, place)
  return floor.find((layer) => layer.id === taking) ?? first
}

/** The plan of a send as it was before a send made islands: kept here for the rows below alone. */
function planBefore(drawing: ArchDocument, ids: readonly ID[], steps: number, leads: readonly ID[], soloed: boolean, ownSheets: boolean): SendPlan | null {
  const movable = movableIds(drawing, ids)
  if (movable.length === 0) return null
  const groups: SendPlan['groups'] = []
  const wanted = leads.filter((id) => movable.includes(id))
  const mayLead = wanted.length > 0 ? wanted : movable
  const floors = storeyRuns(drawing.layers)
  const floorOf = floorOfLayers(drawing)
  const inHand = new Set(movable)
  const landingFrom = (from: Layer): Landing => {
    if (steps === 0) return from
    const floor = floors[(floorOf.get(from.id) ?? 0) + steps]
    if (!floor) return 'new'
    if (floor.length === 1) return floor[0]
    const block = movable.filter((id) => drawing.nodes[id].layerId === from.id)
    const asked = mayLead.findLast((id) => block.includes(id)) ?? block[0]
    return takerBefore(drawing, floor, drawing.nodes[asked].position, inHand, ownSheets)
  }
  const landed = new Map<ID, Landing>()
  const bound = (id: ID): { from: Layer; to: Landing } => {
    const from = drawing.layers[layerIndex(drawing, drawing.nodes[id].layerId)]
    const to = landed.get(from.id) ?? landingFrom(from)
    landed.set(from.id, to)
    return { from, to }
  }
  const lockedOf = (to: Landing): Layer | null => (to !== 'new' && to.locked ? to : null)
  const goes = (id: ID): boolean => steps !== 0 && lockedOf(bound(id).to) === null
  const leadId = mayLead.findLast(goes) ?? mayLead[mayLead.length - 1]
  const sent: SendPlan = { steps, groups, makes: null, locked: null, kept: 0, shows: [], lead: { id: leadId, ...bound(leadId), stays: !goes(leadId) } }
  if (steps === 0) return sent
  for (const id of movable) {
    const { to } = bound(id)
    const locked = lockedOf(to)
    if (locked) {
      sent.locked = locked
      sent.kept += 1
      continue
    }
    if (to === 'new') sent.makes = steps > 0 ? 'above' : 'below'
    const group = groups.find((g) => g.on === to)
    if (group) group.ids.push(id)
    else groups.push({ on: to, ids: [id] })
  }
  if (!soloed) sent.shows = groups.map((group) => group.on).filter((on): on is Layer => on !== 'new' && !on.visible)
  return sent
}

/** Whole numbers under `below`, the same row of them for the same seed. */
function seeded(seed: number): (below: number) => number {
  let state = seed >>> 0
  return (below) => {
    state = (state + 0x6d2b79f5) >>> 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) % below
  }
}

/**
 * Two to five floors of one to three layers side by side, some locked or hidden, with up to twelve shapes, some
 * locked. On every floor one layer keeps no box; each of the others keeps a box or none, by the seed.
 */
function seededFloors(next: (below: number) => number): ArchDocument {
  const drawing = harbourPiers()
  drawing.nodes = {}
  const layers: Layer[] = []
  for (let floor = 0; floor < 2 + next(4); floor++) {
    const wide = 1 + next(3)
    const loose = next(wide)
    for (let at = 0; at < wide; at++) {
      const layer = { ...createLayer(`F${floor}L${at}`, layers.length, `f${floor}l${at}`), locked: next(6) === 0, visible: next(6) !== 0 }
      keepBeside(layer, at > 0)
      if (at !== loose && next(3) > 0) keepSheetBox(layer, { x: next(9) * 200 - 800, z: 0, width: 200 + next(3) * 200, depth: 400 })
      layers.push(layer)
    }
  }
  drawing.layers = layers
  drawing.groundLayerId = layers[0].id
  for (let at = 0; at < 1 + next(12); at++) {
    const id = `n${at}`
    drawing.nodes[id] = { ...createNode({ id, layerId: layers[next(layers.length)].id, x: next(40) * 40 - 800, z: next(20) * 40 - 400 }), locked: next(8) === 0 }
  }
  return drawing
}

/** Some of the ids, in a shuffled order. */
function someOf(ids: readonly ID[], next: (below: number) => number): ID[] {
  return ids.filter(() => next(2) === 0).sort(() => next(3) - 1)
}

describe('a drawing where every floor has a sheet that follows its shapes answers as before', () => {
  it('gives the plan of before for seeded floors, shapes, steps, leading shapes, solo and what a sheet fits', () => {
    let moved = 0
    let keptBoxes = 0
    let besideAnother = 0
    for (let seed = 1; seed <= 300; seed++) {
      const next = seeded(seed)
      const drawing = seededFloors(next)
      keptBoxes += drawing.layers.filter((layer) => sheetBoxKept(layer)).length
      for (let ask = 0; ask < 10; ask++) {
        const ids = someOf(Object.keys(drawing.nodes), next)
        const steps = next(7) - 3
        const leads = someOf(ids, next)
        const soloed = next(4) === 0
        const ownSheets = next(2) === 0
        const now = planSend(drawing, ids, steps, leads, soloed, ownSheets)
        expect(now).toEqual(planBefore(drawing, ids, steps, leads, soloed, ownSheets))
        if (now && now.groups.length > 0) moved += 1
        if (now?.groups.some(({ on }) => on !== 'new' && (on.beside || drawing.layers[layerIndex(drawing, on.id) + 1]?.beside))) besideAnother += 1
      }
    }
    expect([moved > 500, keptBoxes > 100, besideAnother > 200]).toEqual([true, true, true])
  })
})

/* ------------------------------------------------------------- the deed */

describe('a send that makes an island, done', () => {
  beforeAll(() => registerAllCommands())
  beforeEach(() => {
    resetApp(harbourPiers())
  })

  const steps = () => useDoc.getState().past.length
  const floors = () => storeyRuns(doc().layers).map((run) => run.map((layer) => layer.id))

  it('adds the layer as the last of its floor, beside, with its box, in one step of Undo', () => {
    const before = harbourPiers()
    sendShapes(['buoy'], 1, ['buoy'])
    expect(steps()).toBe(1)
    const made = doc().layers[3]
    expect(floors()).toEqual([['water'], ['west', 'east', made.id], ['crane']])
    expect(made).toEqual({ ...createLayer('Layer 5', 4, made.id), beside: true, sheetX: 0, sheetZ: 0, sheetWidth: 400, sheetDepth: 320 })
    expect(node('buoy').layerId).toBe(made.id)
    expect(ui().activeLayerId).toBe(made.id)
    expect(doc().layers.filter((layer) => layer !== made)).toEqual(before.layers)
    for (const [id, shape] of Object.entries(doc().nodes)) expect({ ...shape, layerId: before.nodes[id].layerId }).toEqual(before.nodes[id])
  })

  it('says that it made the layer and how many shapes went', () => {
    sendShapes(['underWest', 'buoy'], 1, ['buoy'])
    expect(toasts()).toEqual(['Made the layer “Layer 5” and moved 2 shapes to it.'])
  })

  it('is taken back whole by one Undo, to the byte', () => {
    const before = serializeDocument(doc())
    sendShapes(['buoy'], 1, ['buoy'])
    expect(serializeDocument(doc())).not.toBe(before)
    useDoc.getState().undo()
    expect(serializeDocument(doc())).toBe(before)
  })

  it('is written to a file and read again as it is', () => {
    sendShapes(['buoy'], 1, ['buoy'])
    const text = serializeDocument(doc())
    const read = parseDocument(text)
    expect([read.warnings, serializeDocument(read.doc)]).toEqual([[], text])
  })

  it('shows one layer alone still: the island', () => {
    toggleSolo()
    sendShapes(['buoy'], 1, ['buoy'])
    expect(doc().layers.filter((layer) => layer.visible).map((layer) => layer.id)).toEqual([node('buoy').layerId])
  })

  it('lands as before in a drawing that holds as many layers as it may: nothing is refused', () => {
    resetApp(fullHarbour())
    sendShapes(['buoy'], 1, ['buoy'])
    expect([node('buoy').layerId, doc().layers.length]).toEqual(['west', LIMITS.layers])
  })

  it('moves no shape where the store takes no layer more', () => {
    whileTheStoreRefuses(() => sendShapes(['buoy'], 1, ['buoy']))
    expect([node('buoy').layerId, doc().layers.length, toasts()]).toEqual(['water', 4, []])
  })

  it('answers no layer to the menu row of a key that would make an island', () => {
    expect([keyLandsOn(['buoy'], 1), keyLandsOn(['underWest'], 1), keyLandsOn(['hook'], -1)]).toEqual([null, 'west', null])
  })
})
