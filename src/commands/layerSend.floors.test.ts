// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { createDocument, createLayer, createNode } from '../model/defaults'
import { keepSheetBox } from '../model/layerSheet'
import { layerElevation, layerIndex } from '../model/layers'
import { keepBeside } from '../model/storey'
import type { ArchDocument, ID, Layer } from '../model/types'
import { loadSample, SAMPLES } from '../samples'
import { movableIds } from '../scene/interaction/zones'
import { floorHeights, floorOfLayers, layerCarrySays, planSend } from './layerSend'
import type { Landing, SendPlan } from './layerSend'

vi.mock('../export', async () => (await import('./defs/standIns')).exportStandIn())
vi.mock('../persistence', async () => (await import('./defs/standIns')).persistenceStandIn())
vi.mock('../scene/interaction', async () => (await import('./defs/standIns')).interactionStandIn())

/**
 * Four layers on three floors: "Base", over it "Web" and "Data" side by side, over them "Top". The sheet of Web
 * lies about x 0 and that of Data about x 600, each 400 wide, with open ground between them. On Base stand `a`
 * (under Web), `b` (under the open ground) and `c` (under Data); on Web `w`, on Data `d`, on Top `t` (over Data).
 */
function splitFloor(): ArchDocument {
  const doc = createDocument('Floors')
  const web = createLayer('Web', 1, 'web')
  const data = createLayer('Data', 2, 'data')
  keepSheetBox(web, { x: 0, z: 0, width: 400, depth: 400 })
  keepSheetBox(data, { x: 600, z: 0, width: 400, depth: 400 })
  keepBeside(data, true)
  doc.layers = [createLayer('Base', 0, 'base'), web, data, createLayer('Top', 3, 'top')]
  doc.groundLayerId = 'base'
  const shapes: Array<[ID, ID, number]> = [
    ['a', 'base', 0],
    ['b', 'base', 300],
    ['c', 'base', 600],
    ['w', 'web', 0],
    ['d', 'data', 600],
    ['t', 'top', 600],
  ]
  for (const [id, layerId, x] of shapes) doc.nodes[id] = createNode({ id, layerId, x, z: 0 })
  return doc
}

/** The split drawing with some layers changed. */
function splitWith(changes: Record<ID, Partial<Layer>>): ArchDocument {
  const doc = splitFloor()
  doc.layers = doc.layers.map((layer) => ({ ...layer, ...changes[layer.id] }))
  return doc
}

function plan(doc: ArchDocument, ids: ID[], floors: number, leads: ID[] = []): SendPlan {
  const made = planSend(doc, ids, floors, leads)
  if (!made) throw new Error('no shape may move')
  return made
}

/** The plan's landings as layer ids ('new' for the layer to be made), each with the shapes bound for it. */
const landings = (p: SendPlan) => p.groups.map((g) => [g.on === 'new' ? 'new' : g.on.id, g.ids])
const lands = (ids: ID[], floors: number, leads: ID[] = [], doc = splitFloor()) => landings(plan(doc, ids, floors, leads))

describe('a send goes floor by floor where layers stand side by side', () => {
  it('goes from a layer with a mate to the floor above or below, never to the mate', () => {
    expect(lands(['w'], 1)).toEqual([['top', ['w']]])
    expect(lands(['d'], 1)).toEqual([['top', ['d']]])
    expect(lands(['w'], -1)).toEqual([['base', ['w']]])
    expect(lands(['d'], -1)).toEqual([['base', ['d']]])
  })

  it('lands on the layer of the floor whose sheet holds the middle of the thing', () => {
    expect(lands(['a'], 1)).toEqual([['web', ['a']]])
    expect(lands(['c'], 1)).toEqual([['data', ['c']]])
    expect(lands(['t'], -1)).toEqual([['data', ['t']]])
  })

  it('lands on the first layer of the floor where no sheet holds the middle and a layer of the floor keeps no box', () => {
    const doc = splitFloor()
    keepSheetBox(doc.layers[2], null)
    expect(lands(['b'], 1, [], doc)).toEqual([['web', ['b']]])
  })

  it('lands on a layer of its own where no sheet holds the middle and every layer of the floor keeps a box', () => {
    expect(lands(['b'], 1)).toEqual([['new', ['b']]])
    expect(plan(splitFloor(), ['b'], 1).makes).toEqual({ floor: 1, box: { x: 300, z: 0, width: 400, depth: 320 } })
  })

  it('counts a floor a step however many layers stand on it', () => {
    expect(lands(['a'], 2)).toEqual([['top', ['a']]])
    expect(lands(['t'], -2)).toEqual([['base', ['t']]])
    expect(plan(splitFloor(), ['a'], 2).steps).toBe(2)
  })

  it('makes a layer past the top floor and under the ground floor, as before', () => {
    expect(plan(splitFloor(), ['w'], 2)).toMatchObject({ makes: 'above', lead: { to: 'new' } })
    expect(plan(splitFloor(), ['t'], 1)).toMatchObject({ makes: 'above', lead: { to: 'new' } })
    expect(plan(splitFloor(), ['d'], -2)).toMatchObject({ makes: 'below', lead: { to: 'new' } })
    expect(plan(splitFloor(), ['a'], -1)).toMatchObject({ makes: 'below', lead: { to: 'new' } })
  })

  it('keeps the shapes of one layer together: they land where the middle of the leading shape lands', () => {
    expect(lands(['a', 'c'], 1, ['a', 'c'])).toEqual([['data', ['a', 'c']]])
    expect(lands(['a', 'c'], 1, ['c', 'a'])).toEqual([['web', ['a', 'c']]])
    expect(lands(['a', 'b', 'c'], 1, ['b'])).toEqual([['new', ['a', 'b', 'c']]])
  })

  it('sends shapes of several floors each a floor from its own', () => {
    expect(lands(['c', 'd'], 1, ['c'])).toEqual([
      ['data', ['c']],
      ['top', ['d']],
    ])
  })

  it('stays on its layer for no step, also on a floor of several layers', () => {
    const stays = plan(splitFloor(), ['w'], 0)
    expect(stays.groups).toEqual([])
    expect(stays.lead).toMatchObject({ from: { id: 'web' }, to: { id: 'web' }, stays: true })
  })
})

describe('a layer of the floor that is locked or hidden takes nothing while another shows unlocked', () => {
  it('passes a locked layer whose sheet holds the middle: the next of the floor takes the thing, and nothing is refused', () => {
    const sent = plan(splitWith({ data: { locked: true } }), ['c'], 1)
    expect(landings(sent)).toEqual([['web', ['c']]])
    expect(sent).toMatchObject({ locked: null, kept: 0 })
  })

  it('passes a hidden layer whose sheet holds the middle, and shows no layer again', () => {
    const sent = plan(splitWith({ web: { visible: false } }), ['a'], 1)
    expect(landings(sent)).toEqual([['data', ['a']]])
    expect(sent.shows).toEqual([])
  })

  it('shows the first unlocked layer again where every layer of the floor is hidden or locked', () => {
    const hidden = plan(splitWith({ web: { visible: false }, data: { visible: false } }), ['c'], 1)
    expect(landings(hidden)).toEqual([['web', ['c']]])
    expect(hidden.shows.map((layer) => layer.id)).toEqual(['web'])
    const lockedFirst = plan(splitWith({ web: { locked: true }, data: { visible: false } }), ['a'], 1)
    expect(landings(lockedFirst)).toEqual([['data', ['a']]])
    expect(lockedFirst.shows.map((layer) => layer.id)).toEqual(['data'])
  })

  it('says that the first layer is locked where every layer of the floor is locked', () => {
    const sent = plan(splitWith({ web: { locked: true }, data: { locked: true } }), ['c'], 1)
    expect(sent).toMatchObject({ groups: [], locked: { id: 'web' }, kept: 1 })
    const { layer, after } = layerCarrySays(sent)
    expect(`${layer?.name}${after}`).toBe('Web is locked: it stays on “Base”')
  })
})

/* ------------------------------------------------------------- as before, where no layer stands beside another */

/** The plan of a send as it was while a step was a layer of the list: kept here for the rows below alone. */
function planByLayers(doc: ArchDocument, ids: readonly ID[], steps: number, leads: readonly ID[] = [], soloed = false): SendPlan | null {
  const movable = movableIds(doc, ids)
  if (movable.length === 0) return null
  const groups: SendPlan['groups'] = []
  const bound = (id: ID): { from: Layer; to: Landing } => {
    const index = layerIndex(doc, doc.nodes[id].layerId)
    return { from: doc.layers[index], to: doc.layers[index + steps] ?? 'new' }
  }
  const lockedOf = (to: Landing): Layer | null => (to !== 'new' && to.locked ? to : null)
  const goes = (id: ID): boolean => steps !== 0 && lockedOf(bound(id).to) === null
  const wanted = leads.filter((id) => movable.includes(id))
  const mayLead = wanted.length > 0 ? wanted : movable
  const leadId = mayLead.findLast(goes) ?? mayLead[mayLead.length - 1]
  const plan: SendPlan = { steps, groups, makes: null, locked: null, kept: 0, shows: [], lead: { id: leadId, ...bound(leadId), stays: !goes(leadId) } }
  if (steps === 0) return plan
  for (const id of movable) {
    const { to } = bound(id)
    const locked = lockedOf(to)
    if (locked) {
      plan.locked = locked
      plan.kept += 1
      continue
    }
    if (to === 'new') plan.makes = steps > 0 ? 'above' : 'below'
    const group = groups.find((g) => g.on === to)
    if (group) group.ids.push(id)
    else groups.push({ on: to, ids: [id] })
  }
  if (!soloed) plan.shows = groups.map((group) => group.on).filter((on): on is Layer => on !== 'new' && !on.visible)
  return plan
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

/** A stack of one to six layers, none beside another, some locked or hidden, with up to twelve shapes, some locked. */
function seededStack(next: (below: number) => number): ArchDocument {
  const doc = createDocument('Seeded')
  doc.layers = Array.from({ length: 1 + next(6) }, (_, at) => ({ ...createLayer(`L${at}`, at, `l${at}`), locked: next(6) === 0, visible: next(6) !== 0 }))
  doc.groundLayerId = doc.layers[0].id
  for (let at = 0; at < 1 + next(12); at++) {
    const id = `n${at}`
    doc.nodes[id] = { ...createNode({ id, layerId: doc.layers[next(doc.layers.length)].id, x: next(40) * 40 - 800, z: next(20) * 40 - 400 }), locked: next(8) === 0 }
  }
  return doc
}

/** Some of the ids, in a shuffled order, at times with one that names no shape. */
function someOf(ids: readonly ID[], next: (below: number) => number): ID[] {
  const some = ids.filter(() => next(2) === 0).sort(() => next(3) - 1)
  return next(10) === 0 ? [...some, 'nobody'] : some
}

describe('a drawing where no layer stands beside another answers as before', () => {
  it('gives the plan of before for seeded stacks, shapes, steps, leading shapes and solo', () => {
    let moved = 0
    let refused = 0
    for (let seed = 1; seed <= 300; seed++) {
      const next = seeded(seed)
      const doc = seededStack(next)
      for (let ask = 0; ask < 10; ask++) {
        const ids = someOf(Object.keys(doc.nodes), next)
        const steps = next(9) - 4
        const leads = someOf(ids, next)
        const soloed = next(4) === 0
        const now = planSend(doc, ids, steps, leads, soloed, next(2) === 0)
        expect(now).toEqual(planByLayers(doc, ids, steps, leads, soloed))
        if (now && now.groups.length > 0) moved += 1
        if (now?.locked) refused += 1
      }
    }
    expect(moved).toBeGreaterThan(500)
    expect(refused).toBeGreaterThan(50)
  })

  it('gives the plan of before for every example that has no layer beside another', () => {
    let asked = 0
    for (const { id } of SAMPLES) {
      const doc = loadSample(id)
      if (!doc || doc.layers.some((layer) => layer.beside)) continue
      const ids = Object.keys(doc.nodes)
      for (const steps of [-2, -1, 1, 2]) {
        expect(planSend(doc, ids, steps, ids.slice(0, 2))).toEqual(planByLayers(doc, ids, steps, ids.slice(0, 2)))
        expect(planSend(doc, ids.slice(0, 1), steps)).toEqual(planByLayers(doc, ids.slice(0, 1), steps))
      }
      asked += 1
    }
    expect(asked).toBeGreaterThan(SAMPLES.length / 2)
  })

  it('has one floor a layer, so the carry has the rungs of before', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const doc = seededStack(seeded(seed))
      expect(floorHeights(doc)).toEqual(doc.layers.map((layer) => layerElevation(doc, layer.id)))
      expect([...floorOfLayers(doc)]).toEqual(doc.layers.map((layer, at) => [layer.id, at]))
    }
  })
})

describe('the floors of a stack where layers stand side by side', () => {
  it('counts the layers of one floor as one, at one height', () => {
    const doc = splitFloor()
    expect([...floorOfLayers(doc)]).toEqual([
      ['base', 0],
      ['web', 1],
      ['data', 1],
      ['top', 2],
    ])
    expect(floorHeights(doc)).toEqual(['base', 'web', 'top'].map((id) => layerElevation(doc, id)))
    expect(layerElevation(doc, 'data')).toBe(layerElevation(doc, 'web'))
  })
})
