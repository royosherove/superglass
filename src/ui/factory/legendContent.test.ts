import { describe, expect, it } from 'vitest'
import { readFactory, simulate, startSimulation } from '../../factory/engine'
import { factoryDoc, scenario } from '../../factory/engine/testkit'
import type { ConnectorSpec, ShapeSpec } from '../../factory/engine/testkit'
import { LENSES } from '../../factory/lenses'
import type { LensGroup, LensReading } from '../../factory/lenses'
import { factoryOf } from '../../model/factory'
import type { ArchDocument, FactoryRun, WorkKindId } from '../../model/types'
import { FACTORY_LENSES } from '../../store/uiStore'
import { showRunNumbers } from '../../factory/runNumbers'
import { kindCounts, LEGEND_GAP, LEGEND_KINDS, LEGEND_LEAST, LEGEND_LINE, LEGEND_WIDTH, legendHasRoom, legendKinds, legendOf, legendRoom, legendTitle, litAfter } from './legendContent'
import type { LegendContent } from './legendContent'
import { SHAPES_SHOW } from './shellWords'

/**
 * What the legend says (docs/design/ai-factory-spec.md, 2.7): the title, the groups and which are lit, the
 * sentences, and the kinds of work of a run, on records the product's engine makes. Then what only the card
 * needs: which groups a press lights, and the room the card has on the stage.
 */

/**
 * A line that turns a request into seven other things one after the other, with a model called three times at
 * the first agent and a tool twice at the third: two pieces of work make 6 model calls and 4 tool calls, and
 * each of the eight kinds the work itself is, twice.
 */
const SHAPES: ShapeSpec[] = [
  { id: 'in', role: 'source', by: 'system', makes: 'request' },
  { id: 'plan', by: 'agent', takes: 60, makes: 'task' },
  { id: 'model', by: 'system', takes: 5 },
  { id: 'write', by: 'agent', takes: 60, makes: 'spec' },
  { id: 'code', by: 'agent', takes: 60, makes: 'change' },
  { id: 'tool', by: 'system', takes: 5 },
  { id: 'open', by: 'code', takes: 60, makes: 'pull-request' },
  { id: 'ship', by: 'code', takes: 60, makes: 'release' },
  { id: 'check', by: 'code', takes: 60, makes: 'result' },
  { id: 'learn', by: 'agent', takes: 60, makes: 'lesson' },
  { id: 'end', by: 'system', takes: 1 },
]
const CONNECTORS: ConnectorSpec[] = [
  { id: 'e1', from: 'in', to: 'plan' },
  { id: 'c1', from: 'plan', to: 'model', role: 'call', carries: 'model-call', times: 3 },
  { id: 'e2', from: 'plan', to: 'write' },
  { id: 'e3', from: 'write', to: 'code' },
  { id: 'c2', from: 'code', to: 'tool', role: 'call', carries: 'tool-call', times: 2 },
  { id: 'e4', from: 'code', to: 'open' },
  { id: 'e5', from: 'open', to: 'ship' },
  { id: 'e6', from: 'ship', to: 'check' },
  { id: 'e7', from: 'check', to: 'learn' },
  { id: 'e8', from: 'learn', to: 'end' },
]

function line(): ArchDocument {
  return factoryDoc(SHAPES, CONNECTORS)
}

function twoPieces() {
  return scenario({ starts: [{ at: { node: 'in' }, when: 0, count: 2 }] })
}

/** The count a person would make: for each kind, the items that were of it at any time. */
function countedByHand(run: FactoryRun): Map<WorkKindId, number> {
  const counts = new Map<WorkKindId, number>()
  for (const item of run.items) for (const kind of new Set(item.kinds.map(([, id]) => id))) counts.set(kind, (counts.get(kind) ?? 0) + 1)
  return counts
}

function group(id: string, name: string, color: string | null, count: number): LensGroup {
  return { id, name, color, nodes: count > 0 ? [`${id}-1`] : [], edges: [], count }
}

function reading(over: Partial<LensReading> = {}): LensReading {
  return {
    lens: 'memory',
    groups: [group('stores', 'Stores', '#7fd6e8', 9), group('read', 'Read by 6 shapes', '#7fd6e8', 6), group('written', 'Written by 4 shapes', '#3d6dff', 4)],
    focus: true,
    says: [],
    found: [],
    ...over,
  }
}

describe('the legend: its title', () => {
  it('says the stem and “nothing” for the lens Nothing', () => {
    expect(legendTitle('none')).toBe(`${SHAPES_SHOW}: nothing`)
    expect(legendOf('none', null, null, line(), null).title).toBe(`${SHAPES_SHOW}: nothing`)
  })

  it('says the stem and the name as the list of lenses has it for every other lens', () => {
    expect(legendOf('memory', null, null, line(), null).title).toBe(`${SHAPES_SHOW}: Memory and context`)
    expect(legendOf('record', null, null, line(), null).title).toBe(`${SHAPES_SHOW}: What leaves a record`)
    expect(legendOf('people', null, null, line(), null).title).toBe(`${SHAPES_SHOW}: People`)
    for (const lens of LENSES) if (lens.id !== 'none') expect(legendTitle(lens.id), lens.id).toBe(`${SHAPES_SHOW}: ${lens.name}`)
    // Every lens of the store has a name in the list: none is said by its id.
    for (const id of FACTORY_LENSES) expect(legendTitle(id), id).not.toBe(`${SHAPES_SHOW}: ${id}`)
  })
})

describe('the legend: with nothing to read', () => {
  it('has a title and nothing else for a lens that only prints on shapes, with no run', () => {
    expect(legendOf('none', null, null, line(), null)).toEqual<LegendContent>({ title: `${SHAPES_SHOW}: nothing`, groups: [], says: [], found: [], kinds: [] })
    expect(legendOf('waiting', null, ['a'], line(), null)).toEqual<LegendContent>({ title: `${SHAPES_SHOW}: Waiting`, groups: [], says: [], found: [], kinds: [] })
  })

  it('leaves out a reading that is of another lens than the one named', () => {
    const content = legendOf('people', reading({ lens: 'memory', says: ['Stores are read.'], found: [{ say: 'Never read: Sessions.' }] }), null, line(), null)
    expect(content).toEqual<LegendContent>({ title: `${SHAPES_SHOW}: People`, groups: [], says: [], found: [], kinds: [] })
  })
})

describe('the legend: the groups of the lens', () => {
  it('lists each group of the reading in its order, with its colour and how many, all lit while none is lit alone', () => {
    const content = legendOf('memory', reading(), null, line(), null)
    expect(content.groups).toEqual([
      { id: 'stores', name: 'Stores', color: '#7fd6e8', count: 9, lit: true },
      { id: 'read', name: 'Read by 6 shapes', color: '#7fd6e8', count: 6, lit: true },
      { id: 'written', name: 'Written by 4 shapes', color: '#3d6dff', count: 4, lit: true },
    ])
  })

  it('keeps a group that has no ring (no colour) and one with nothing in it', () => {
    const content = legendOf('record', reading({ lens: 'record', groups: [group('leaves', 'Leaves a record', '#2fc55e', 12), group('rest', 'The rest', null, 0)] }), null, line(), null)
    expect(content.groups).toEqual([
      { id: 'leaves', name: 'Leaves a record', color: '#2fc55e', count: 12, lit: true },
      { id: 'rest', name: 'The rest', color: null, count: 0, lit: true },
    ])
  })

  it('marks the groups that are lit alone, and the others as stepped back', () => {
    const one = legendOf('memory', reading(), ['read'], line(), null)
    expect(one.groups.map((entry) => [entry.id, entry.lit])).toEqual([['stores', false], ['read', true], ['written', false]])
    const two = legendOf('memory', reading(), ['written', 'stores'], line(), null)
    expect(two.groups.map((entry) => [entry.id, entry.lit])).toEqual([['stores', true], ['read', false], ['written', true]])
  })

  it('has every group lit when the ones named as lit are not groups of this reading, and when none is named', () => {
    for (const lit of [['agents'], [], null]) {
      const content = legendOf('memory', reading(), lit, line(), null)
      expect(content.groups.every((entry) => entry.lit), JSON.stringify(lit)).toBe(true)
    }
    // A name that is not a group of the reading beside one that is lights nothing more.
    const mixed = legendOf('memory', reading(), ['agents', 'stores'], line(), null)
    expect(mixed.groups.map((entry) => entry.lit)).toEqual([true, false, false])
  })
})

describe('the legend: what the lens says and what it found', () => {
  it('gives the sentences of the reading, two at most, and writes none itself', () => {
    const says = ['People stand at Reviewer and Partner.', 'They are asked at Inbox.', 'A third sentence.']
    expect(legendOf('people', reading({ lens: 'people', says }), null, line(), null).says).toEqual(says.slice(0, 2))
    expect(legendOf('people', reading({ lens: 'people', says: [says[0]] }), null, line(), null).says).toEqual([says[0]])
    expect(legendOf('people', reading({ lens: 'people', says: [] }), null, line(), null).says).toEqual([])
  })

  it('gives what the lens found as the reading has it: with the finding it names, and with none', () => {
    const found = [{ say: 'Never read: Sessions.', finding: 'storeNeverRead:n7' }, { say: 'Never written: Memory index.' }]
    const content = legendOf('memory', reading({ found }), null, line(), null)
    expect(content.found).toEqual(found)
    expect('finding' in content.found[1]).toBe(false)
    // A copy: the legend's content is not the reading's own list.
    expect(content.found).not.toBe(found)
  })
})

describe('the legend: the kinds of work of a run', () => {
  const doc = line()
  const graph = readFactory(doc)
  const run = simulate(graph, twoPieces())

  it('reads a record of the product’s engine: two pieces of work, their calls, every kind they were', () => {
    expect(run.stopped).toBe('finished')
    expect(run.items.filter((item) => item.parent === null)).toHaveLength(2)
    expect(Object.fromEntries(countedByHand(run))).toEqual({
      request: 2,
      task: 2,
      'model-call': 6,
      spec: 2,
      change: 2,
      'tool-call': 4,
      'pull-request': 2,
      release: 2,
      result: 2,
      lesson: 2,
    })
  })

  it('lists the kinds of the document alone in a story that says only what the drawing says', () => {
    const own = { ...doc, factory: { ...factoryOf(doc), kinds: [{ id: 'request', name: 'Bicycle', color: '#336699', glyph: 'box' }] } } as ArchDocument
    showRunNumbers(false)
    try {
      expect(legendKinds(doc, run)).toEqual([])
      expect(legendKinds(own, run).map(({ name }) => name)).toEqual(['Bicycle'])
    } finally {
      showRunNumbers(true)
    }
    expect(legendKinds(own, run).length).toBeGreaterThan(1)
  })

  it('counts every item once for each kind it was at any time, a call too', () => {
    expect(new Map(kindCounts(run))).toEqual(countedByHand(run))
    // A piece of work that was eight things counts for each of them, and once only for a kind it was twice.
    const twice: Pick<FactoryRun, 'items'> = { items: [{ ...run.items[0], kinds: [[0, 'request'], [10, 'task'], [20, 'request']] }] }
    expect(Object.fromEntries(kindCounts(twice))).toEqual({ request: 1, task: 1 })
  })

  it('lists the most frequent first, of two as frequent the one that came first, six at most', () => {
    const kinds = legendOf('none', null, null, doc, run).kinds
    expect(kinds.map((kind) => kind.id)).toEqual(['model-call', 'tool-call', 'request', 'task', 'spec', 'change'])
    expect(kinds).toHaveLength(LEGEND_KINDS)
    expect(legendKinds(doc, run)).toEqual(kinds)
  })

  it('takes the name, the colour and the glyph from the document’s kinds', () => {
    const kinds = legendOf('none', null, null, doc, run).kinds
    expect(kinds[0]).toEqual({ id: 'model-call', name: 'model call', color: '#a66bff', glyph: 'sparkles' })
    expect(kinds[2]).toEqual({ id: 'request', name: 'request', color: '#45b6ff', glyph: 'message-square' })
    // A kind the document has changed is listed as the document has it.
    const mine: ArchDocument = { ...doc, factory: { ...factoryOf(doc), kinds: [{ id: 'request', name: 'ticket', color: '#123456', glyph: 'hand' }] } }
    expect(legendOf('none', null, null, mine, run).kinds[2]).toEqual({ id: 'request', name: 'ticket', color: '#123456', glyph: 'hand' })
  })

  it('lists a kind of the document’s own once its work is in the run, and not before', () => {
    const own = { id: 'tax-form', name: 'tax form', color: '#c0ffee', glyph: 'file-text' }
    const withKind = factoryDoc(
      [
        { id: 'in', role: 'source', by: 'system', makes: 'request' },
        { id: 'sort', by: 'code', takes: 30 },
        { id: 'file', by: 'code', takes: 30 },
      ],
      [
        { id: 'e1', from: 'in', to: 'sort' },
        { id: 'e2', from: 'sort', to: 'file', carries: 'tax-form' },
      ],
    )
    withKind.factory = { ...factoryOf(withKind), kinds: [own] }
    const made = simulate(readFactory(withKind), scenario())
    // One piece of work that was a request and then a tax form: as frequent, and the document's own kind first.
    expect(legendOf('none', null, null, withKind, made).kinds).toEqual([
      own,
      { id: 'request', name: 'request', color: '#45b6ff', glyph: 'message-square' },
    ])
    const plain = simulate(readFactory(withKind), scenario({ clock: { lasts: 10 } }))
    expect(legendOf('none', null, null, withKind, plain).kinds.map((kind) => kind.id)).toEqual(['request'])
  })

  it('puts a kind of the document’s own before the built-in kinds that are as frequent, so the six do not leave it out', () => {
    // Ten kinds in the record, the last of them the person's own: 6 model calls, 4 tool calls, two of each other.
    const mine: ArchDocument = { ...doc, factory: { ...factoryOf(doc), kinds: [{ id: 'lesson', name: 'tax form', color: '#c0ffee', glyph: 'file-text' }] } }
    expect(legendKinds(doc, run).map((kind) => kind.id)).not.toContain('lesson')
    expect(legendKinds(mine, run).map((kind) => kind.name)).toEqual(['model call', 'tool call', 'tax form', 'request', 'task', 'spec'])
    // A built-in kind that is more frequent still comes first, and a kind of the document's own that no work was is not listed.
    const unused: ArchDocument = { ...doc, factory: { ...factoryOf(doc), kinds: [{ id: 'tax-form', name: 'tax form', color: '#c0ffee', glyph: 'file-text' }] } }
    expect(legendKinds(unused, run)).toEqual(legendKinds(doc, run))
  })

  it('counts a kind nobody knows with the tasks, as the stage draws it, and lists it once', () => {
    const odd: Pick<FactoryRun, 'items'> = {
      items: [
        { ...run.items[0], kinds: [[0, 'no-such-kind']] },
        { ...run.items[0], id: 1, kinds: [[0, 'task']] },
        { ...run.items[0], id: 2, kinds: [[0, 'request']] },
      ],
    }
    expect(legendKinds(doc, odd).map((kind) => kind.id)).toEqual(['task', 'request'])
  })

  it('has no kinds while no run is on the stage, and none for a record with nothing in it', () => {
    expect(legendOf('memory', reading(), null, doc, null).kinds).toEqual([])
    expect(legendKinds(doc, { items: [] })).toEqual([])
  })

  it('reads a record that grows as it is worked out: at every moment the same as counting it whole', () => {
    const stream = scenario({ load: 'stream', clock: { lasts: 4 * 3600 } })
    const flowing = factoryDoc(
      SHAPES.map((shape) => (shape.id === 'in' ? { ...shape, every: 300 } : shape)),
      CONNECTORS,
    )
    const simulation = startSimulation(readFactory(flowing), stream)
    let slices = 0
    let grew = 0
    let before = 0
    while (!simulation.done && slices < 500) {
      simulation.advance(Infinity, 40)
      slices++
      // The same list every time: what was counted is kept, and what is new is added to it.
      expect(new Map(kindCounts(simulation.run)), `after ${slices} slices`).toEqual(countedByHand(simulation.run))
      if (simulation.run.items.length > before) grew++
      before = simulation.run.items.length
    }
    expect(simulation.done).toBe(true)
    expect(grew).toBeGreaterThan(10)
    expect(simulation.run.items.length).toBeGreaterThan(200)
    expect(legendKinds(flowing, simulation.run)).toEqual(legendKinds(flowing, simulate(readFactory(flowing), stream)))
  })

  it('starts again for a list of items that is shorter than what it counted', () => {
    const items = [...run.items]
    const record = { items }
    expect(new Map(kindCounts(record))).toEqual(countedByHand(run))
    items.length = 3
    expect(new Map(kindCounts(record))).toEqual(countedByHand({ ...run, items }))
  })
})

describe('the legend: which groups a press lights', () => {
  it('lights the group alone on a click, and all again on a click on the only lit group', () => {
    expect(litAfter([], 'read', false)).toEqual(['read'])
    expect(litAfter(['read'], 'stores', false)).toEqual(['stores'])
    expect(litAfter(['read', 'stores'], 'read', false)).toEqual(['read'])
    expect(litAfter(['read'], 'read', false)).toBeNull()
  })

  it('adds a group with Shift, takes it out again, and lights all when the last is taken out', () => {
    expect(litAfter([], 'read', true)).toEqual(['read'])
    expect(litAfter(['read'], 'stores', true)).toEqual(['read', 'stores'])
    expect(litAfter(['read', 'stores'], 'read', true)).toEqual(['stores'])
    expect(litAfter(['stores'], 'stores', true)).toBeNull()
  })
})

describe('the legend: the room the card has', () => {
  const stage = { width: 932, height: 620 }
  /** Where the stylesheet puts the card: 12 px from the left, its lower edge 58 px above the stage's. */
  const at = { left: 12, bottom: 58 }
  /** The playback bar at 1280 px with the side panel open: left of the centre, under the card (the second check's finding). */
  const bar = { left: 64, top: 570, right: 706, bottom: 608 }

  it('is 240 px wide and reaches up to its margin from the top on an empty stage', () => {
    expect(legendRoom(stage, at, [])).toEqual({ width: LEGEND_WIDTH, height: 620 - 58 - 12, bottom: 58 })
  })

  it('stands above the playback bar’s row, wherever the bar is in it', () => {
    expect(legendRoom(stage, at, [bar]).bottom).toBe(58)
    expect(legendRoom(stage, at, [{ ...bar, left: 300, right: 900 }]).bottom).toBe(58)
  })

  it('is lifted above whatever under it reaches higher than that row', () => {
    // The view controls of the 3D view, two rows, on a stage so narrow that they stand under the card.
    const controls = { left: 200, top: 620 - 94, right: 458, bottom: 608 }
    const room = legendRoom({ width: 470, height: 620 }, at, [controls])
    expect(room.bottom).toBe(94 + LEGEND_GAP)
    expect(room.height).toBe(620 - (94 + LEGEND_GAP) - 12)
    // The same controls at the right of a wide stage are not under the card: nothing changes.
    expect(legendRoom(stage, at, [{ ...controls, left: 662, right: 920 }])).toEqual(legendRoom(stage, at, []))
  })

  it('ends under the open view’s card, the breadcrumb and the welcome card where they stand in its column', () => {
    const card = { left: 12, top: 12, right: 352, bottom: 260 }
    expect(legendRoom(stage, at, [bar, card]).height).toBe(620 - 58 - (260 + LEGEND_GAP))
    const crumbs = { left: 12, top: 12, right: 180, bottom: 50 }
    expect(legendRoom(stage, at, [crumbs, { ...card, top: 58, bottom: 300 }]).height).toBe(620 - 58 - (300 + LEGEND_GAP))
    // The welcome card at the top centre of a narrow stage reaches into the column; on a wide one it does not.
    const welcome = { left: 186, top: 12, right: 746, bottom: 150 }
    expect(legendRoom(stage, at, [welcome]).height).toBe(620 - 58 - (150 + LEGEND_GAP))
    expect(legendRoom({ width: 1252, height: 620 }, at, [{ ...welcome, left: 346, right: 906 }]).height).toBe(620 - 58 - 12)
  })

  it('keeps off the view cube in the corner of a stage narrow enough for the two to meet', () => {
    const cube = { left: 300 - 120, top: 0, right: 300, bottom: 120 }
    expect(legendRoom({ width: 300, height: 620 }, at, [cube]).height).toBe(620 - 58 - (120 + LEGEND_GAP))
  })

  it('always has the title’s line, however little the stage leaves, and is never wider than the stage', () => {
    // With the dock open in a low window the view's card may reach to 108 px above the stage's lower edge.
    const low = { width: 932, height: 380 }
    const tall = { left: 12, top: 12, right: 372, bottom: 380 - 108 }
    expect(legendRoom(low, at, [tall]).height).toBe(380 - 58 - (272 + LEGEND_GAP))
    expect(legendRoom(low, at, [tall]).height).toBeGreaterThanOrEqual(LEGEND_LINE)
    expect(legendRoom({ width: 932, height: 120 }, at, [{ ...tall, bottom: 100 }]).height).toBe(LEGEND_LINE)
    expect(legendRoom({ width: 200, height: 620 }, at, []).width).toBe(200 - 24)
  })

  it('counts nothing that has no size', () => {
    expect(legendRoom(stage, at, [{ left: 12, top: 300, right: 300, bottom: 300 }])).toEqual(legendRoom(stage, at, []))
  })

  it('holds more than the title’s line only where one line under it has room', () => {
    expect(legendHasRoom(LEGEND_LINE)).toBe(false)
    expect(legendHasRoom(LEGEND_LINE + LEGEND_LEAST - 1)).toBe(false)
    expect(legendHasRoom(LEGEND_LINE + LEGEND_LEAST)).toBe(true)
    // Simulate at 1280 x 720 with its dock open, as measured in the app: the scorecard ends at 346 px of a
    // stage 454 px tall and leaves 42 px, the title's line and a strip of 8 px. With the dock closed, 128 px.
    const scorecard = { left: 12, top: 12, right: 352, bottom: 346 }
    const open = legendRoom({ width: 932, height: 454 }, at, [scorecard])
    expect(open.height).toBe(42)
    expect(legendHasRoom(open.height)).toBe(false)
    const closed = legendRoom({ width: 932, height: 614 }, at, [{ ...scorecard, bottom: 420 }])
    expect(closed.height).toBe(128)
    expect(legendHasRoom(closed.height)).toBe(true)
  })
})
