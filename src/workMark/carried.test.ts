import { describe, expect, it, vi } from 'vitest'
import { readFactory } from '../factory/engine/graph'
import { simulate } from '../factory/engine/simulate'
import { factoryDoc, scenario, spansOf } from '../factory/engine/testkit'
import type { ConnectorSpec, ShapeSpec } from '../factory/engine/testkit'
import type { ArchDocument, FactoryRun, ID } from '../model/types'
import { carriedMarks } from './carried'
import type { CarriedMarks } from './carried'
import { markOnLeaving } from './firstMark'
import { markedStations } from './marked'

vi.mock('./firstMark', async (original) => {
  const actual = await original<typeof import('./firstMark')>()
  return { ...actual, markOnLeaving: vi.fn(actual.markOnLeaving) }
})

const src: ShapeSpec = { id: 'src', role: 'source', by: 'system' }
const flow = (id: string, from: string, to: string, more: Partial<ConnectorSpec> = {}): ConnectorSpec => ({ id, from, to, ...more })
const call = (id: string, from: string, to: string): ConnectorSpec => ({ id, from, to, role: 'call', carries: 'tool-call' })
const one = scenario({ starts: [{ at: { node: 'src' }, when: 0, count: 1 }] })

/** A document with these shapes marked, by their ids in the main diagram or as `diagram:shape` for one inside. */
function marking(doc: ArchDocument, ...shapes: string[]): ArchDocument {
  for (const shape of shapes) {
    const [first, second] = shape.split(':')
    const node = second === undefined ? doc.nodes[first] : doc.diagrams?.[first]?.nodes[second]
    if (!node) throw new Error(`no shape ${shape}`)
    node.mark = { color: '#e69f00' }
  }
  return doc
}

/** A run of the document, and the marks its work carries. */
function played(doc: ArchDocument, play = one): { run: FactoryRun; marks: CarriedMarks } {
  const graph = readFactory(doc)
  const run = simulate(graph, play)
  return { run, marks: carriedMarks(run, graph, new Set(markedStations(doc, graph.stations).keys())) }
}

/** When an item set out along a connector, for the first time. */
const setOut = (run: FactoryRun, item: number, edge: ID): number => spansOf(run, { item, at: edge, kind: 'move' })[0].start

describe('which mark a piece of work carries', () => {
  const line = () => factoryDoc([src, { id: 'a', takes: 10 }, { id: 'b', takes: 10 }, { id: 'c', takes: 10 }], [flow('e0', 'src', 'a'), flow('e1', 'a', 'b'), flow('e2', 'b', 'c')])

  it('takes the mark of the shape it starts at when it leaves it, and keeps it through every later shape', () => {
    const { run, marks } = played(marking(line(), 'src'))
    expect(marks.at(0, setOut(run, 0, 'e0') - 1)).toBeNull()
    for (const edge of ['e0', 'e1', 'e2']) expect(marks.at(0, setOut(run, 0, edge)), edge).toBe('src')
    expect(marks.at(0, run.ended + 1)).toBe('src')
    expect(marks.worn()).toEqual(['src'])
  })

  it('keeps it past another marked shape, to its end: the first mark stays, and nothing wears the second', () => {
    const { run, marks } = played(marking(line(), 'src', 'b'))
    for (const edge of ['e0', 'e1', 'e2']) expect(marks.at(0, setOut(run, 0, edge)), edge).toBe('src')
    expect(marks.at(0, run.ended + 1)).toBe('src')
    expect(marks.worn()).toEqual(['src'])
  })

  it('a shape marked in the middle marks the work that reaches it with no mark, and leaves marked work as it is', () => {
    const doc = factoryDoc(
      [src, { id: 'other', role: 'source', by: 'system' }, { id: 'board', takes: 10 }, { id: 'c', takes: 10 }],
      [flow('e0', 'src', 'board'), flow('o0', 'other', 'board'), flow('e1', 'board', 'c')],
    )
    const both = scenario({ starts: [{ at: { node: 'src' }, when: 0, count: 1 }, { at: { node: 'other' }, when: 5, count: 1 }] })
    const { run, marks } = played(marking(doc, 'src', 'board'), both)
    const fromOther = run.items.find((item) => spansOf(run, { item: item.id, at: 'o0', kind: 'move' }).length > 0)!.id
    expect(marks.at(0, setOut(run, 0, 'e1'))).toBe('src')
    expect(marks.at(fromOther, setOut(run, fromOther, 'o0'))).toBeNull()
    expect(marks.at(fromOther, setOut(run, fromOther, 'e1'))).toBe('board')
    // In the order work first took them.
    expect(marks.worn()).toEqual(['src', 'board'])
  })

  it('asks the one rule of a mark for what a piece carries as it leaves a marked shape (firstMark.ts)', () => {
    vi.mocked(markOnLeaving).mockClear()
    const { marks } = played(marking(line(), 'src', 'b'))
    marks.worn()
    // It leaves a shape twice in the record: as it is next somewhere else, and as it sets out along the connector.
    const asked = vi.mocked(markOnLeaving).mock.calls.map(([carried, shapes]) => `${carried} leaves ${shapes}`)
    expect(new Set(asked)).toEqual(new Set(['null leaves src', 'src leaves src', 'src leaves b']))
  })

  it('carries none until it has left a marked shape, and none at all where no shape is marked', () => {
    const later = played(marking(line(), 'a'))
    expect(later.marks.at(0, setOut(later.run, 0, 'e0'))).toBeNull()
    expect(later.marks.at(0, setOut(later.run, 0, 'e1'))).toBe('a')
    const none = played(line())
    for (const span of none.run.spans) expect(none.marks.at(span.item, span.start)).toBeNull()
    expect(none.marks.worn()).toEqual([])
  })

  it('keeps its mark when a shape makes another kind of it', () => {
    const doc = factoryDoc([src, { id: 'a', takes: 10, makes: 'pull-request' }, { id: 'b', takes: 10 }], [flow('e0', 'src', 'a'), flow('e1', 'a', 'b')])
    const { run, marks } = played(marking(doc, 'src'))
    expect(run.items[0].kinds.length).toBeGreaterThan(1)
    expect(marks.at(0, setOut(run, 0, 'e1'))).toBe('src')
  })

  it('gives a call made for it, and the answer, the mark it carries', () => {
    const doc = factoryDoc([src, { id: 'a', takes: 10 }, { id: 'm', takes: 5 }, { id: 'b' }], [flow('e0', 'src', 'a'), call('c', 'a', 'm'), flow('e1', 'a', 'b')])
    const { run, marks } = played(marking(doc, 'src'))
    const asked = run.items.find((item) => item.call)
    expect(asked).toBeDefined()
    const [out, back] = spansOf(run, { item: asked!.id, kind: 'move' })
    expect(back.back).toBe(true)
    expect(marks.at(asked!.id, out.start)).toBe('src')
    expect(marks.at(asked!.id, back.start)).toBe('src')
  })

  it('gives the answer of a marked shape that mark where the call came with none, and leaves the work that asked as it is', () => {
    const doc = factoryDoc([src, { id: 'a', takes: 10 }, { id: 'm', takes: 5 }, { id: 'b' }], [flow('e0', 'src', 'a'), call('c', 'a', 'm'), flow('e1', 'a', 'b')])
    const { run, marks } = played(marking(doc, 'm'))
    const asked = run.items.find((item) => item.call)!
    const [out, back] = spansOf(run, { item: asked.id, kind: 'move' })
    expect(marks.at(asked.id, out.start)).toBeNull()
    expect(marks.at(asked.id, back.start)).toBe('m')
    expect(marks.at(0, setOut(run, 0, 'e1'))).toBeNull()
  })

  it('a call made for marked work keeps that mark on its way back from a marked shape', () => {
    const doc = factoryDoc([src, { id: 'a', takes: 10 }, { id: 'm', takes: 5 }, { id: 'b' }], [flow('e0', 'src', 'a'), call('c', 'a', 'm'), flow('e1', 'a', 'b')])
    const { run, marks } = played(marking(doc, 'src', 'm'))
    const asked = run.items.find((item) => item.call)!
    for (const span of spansOf(run, { item: asked.id, kind: 'move' })) expect(marks.at(asked.id, span.start), span.back ? 'the answer' : 'the call').toBe('src')
    expect(marks.worn()).toEqual(['src'])
  })

  it('gives every copy the mark, where a shape sends to all', () => {
    const doc = factoryDoc([src, { id: 's', sends: 'all' }, { id: 'a', takes: 10 }, { id: 'b', takes: 10 }], [flow('e0', 'src', 's'), flow('e1', 's', 'a'), flow('e2', 's', 'b')])
    const { run, marks } = played(marking(doc, 'src'))
    const copy = run.items.find((item) => item.parent === 0 && !item.call)
    expect(copy).toBeDefined()
    expect(marks.at(copy!.id, spansOf(run, { item: copy!.id, kind: 'move' })[0].start)).toBe('src')
    expect(marks.at(0, setOut(run, 0, 'e1'))).toBe('src')
  })

  it('leaves work that uses a marked shape as it is: the work itself has not been there', () => {
    const doc = factoryDoc([src, { id: 'a', takes: 10 }, { id: 'machine', workers: 1 }, { id: 'b' }], [flow('e0', 'src', 'a'), { id: 'u', from: 'a', to: 'machine', role: 'uses' }, flow('e1', 'a', 'b')])
    const { run, marks } = played(marking(doc, 'machine'))
    expect(run.spans.some((span) => span.via === 'u')).toBe(true)
    expect(marks.at(0, run.ended + 1)).toBeNull()
  })

  it('inside a marked shape the work carries what it came with, and the shape’s mark once it has come out', () => {
    const doc = factoryDoc(
      [src, { id: 'door', inside: 'g' }, { id: 'b', takes: 10 }],
      [flow('e0', 'src', 'door'), flow('e1', 'door', 'b')],
      { g: { shapes: [{ id: 'x', takes: 10 }, { id: 'y', takes: 10 }], connectors: [flow('i0', 'x', 'y')] } },
    )
    const outer = played(marking(doc, 'door'))
    const within = spansOf(outer.run, { item: 0, at: 'door/i0', kind: 'move' })[0]
    expect(within).toBeDefined()
    expect(outer.marks.at(0, within.start)).toBeNull()
    expect(outer.marks.at(0, setOut(outer.run, 0, 'e1'))).toBe('door')
  })

  it('work that comes out of a diagram has left the last shape it stood at in there', () => {
    const doc = factoryDoc(
      [src, { id: 'door', inside: 'g' }, { id: 'b', takes: 10 }],
      [flow('e0', 'src', 'door'), flow('e1', 'door', 'b')],
      { g: { shapes: [{ id: 'x', takes: 10 }, { id: 'y', takes: 10 }], connectors: [flow('i0', 'x', 'y')] } },
    )
    const { run, marks } = played(marking(doc, 'g:y'))
    expect(marks.at(0, setOut(run, 0, 'e1') - 1)).toBeNull()
    expect(marks.at(0, setOut(run, 0, 'e1'))).toBe('door/y')
  })

  it('reads what a record has gained since it was last asked', () => {
    const doc = marking(line(), 'src')
    const graph = readFactory(doc)
    const whole = simulate(graph, one)
    const growing: FactoryRun = { ...whole, items: whole.items.slice(), spans: [] }
    const marks = carriedMarks(growing, graph, new Set(['src']))
    expect(marks.at(0, whole.ended)).toBeNull()
    growing.spans.push(...whole.spans)
    expect(marks.at(0, whole.ended)).toBe('src')
  })

  it('is asked again for another record or other marked shapes, and not for the same ones', () => {
    const graph = readFactory(marking(line(), 'src'))
    const run = simulate(graph, one)
    const marks = carriedMarks(run, graph, new Set(['src']))
    expect(marks.of(run, new Set(['src']))).toBe(true)
    expect(marks.of(run, new Set(['src', 'b']))).toBe(false)
    expect(marks.of(simulate(graph, one), new Set(['src']))).toBe(false)
  })
})

describe('which mark a piece carries where a picture draws it', () => {
  /** `b` takes no time: the piece leaves `a`, passes `b` and sets out for `c` in one instant of the clock. */
  const quick = () => factoryDoc([src, { id: 'a', takes: 10 }, { id: 'b' }, { id: 'c', takes: 10 }], [flow('e0', 'src', 'a'), flow('e1', 'a', 'b'), flow('e2', 'b', 'c')])
  const on = (link: ID, back = false) => ({ link, back })

  it('has not left a marked shape that takes no time while it is drawn on its way there, or at it', () => {
    const { run, marks } = played(marking(quick(), 'b'))
    const instant = setOut(run, 0, 'e1')
    expect(setOut(run, 0, 'e2')).toBe(instant)
    // By the clock alone every hop of the instant is made.
    expect(marks.at(0, instant)).toBe('b')
    expect(marks.at(0, instant, on('e1'))).toBeNull()
    expect(marks.at(0, instant, { shape: 'b' })).toBeNull()
    expect(marks.at(0, instant, on('e2'))).toBe('b')
    expect(marks.at(0, instant, { shape: 'c' })).toBe('b')
  })

  it('past a second marked shape that takes no time carries the first one’s mark, wherever it is drawn', () => {
    const { run, marks } = played(marking(quick(), 'src', 'b'))
    const instant = setOut(run, 0, 'e1')
    expect(marks.at(0, instant, on('e1'))).toBe('src')
    expect(marks.at(0, instant, { shape: 'b' })).toBe('src')
    expect(marks.at(0, instant, on('e2'))).toBe('src')
  })

  it('carries nothing yet at the marked shape it starts at, though it leaves it in the same instant', () => {
    const { run, marks } = played(marking(quick(), 'src'))
    const instant = setOut(run, 0, 'e0')
    expect(marks.at(0, instant)).toBe('src')
    expect(marks.at(0, instant, { shape: 'src' })).toBeNull()
    expect(marks.at(0, instant, on('e0'))).toBe('src')
  })

  it('tells an answer on its way back from the call on its way out, along the same connector', () => {
    const doc = factoryDoc([src, { id: 'a', takes: 10 }, { id: 'm', takes: 5 }, { id: 'b' }], [flow('e0', 'src', 'a'), call('c', 'a', 'm'), flow('e1', 'a', 'b')])
    const { run, marks } = played(marking(doc, 'm'))
    const asked = run.items.find((item) => item.call)!
    const back = spansOf(run, { item: asked.id, kind: 'move' })[1]
    expect(marks.at(asked.id, back.start, on('c'))).toBeNull()
    expect(marks.at(asked.id, back.start, on('c', true))).toBe('m')
  })

  it('round a loop keeps the mark of the first marked shape it left, each time round', () => {
    const doc = factoryDoc(
      [src, { id: 'a', takes: 10, outcomes: { done: 0.5, failed: 0.5 } }, { id: 'r', takes: 5 }, { id: 'c', takes: 1 }],
      [flow('e0', 'src', 'a'), flow('back', 'a', 'r', { on: 'failed' }), flow('again', 'r', 'a'), flow('e1', 'a', 'c', { on: 'done' })],
    )
    const { run, marks } = played(marking(doc, 'a', 'r'), scenario({ starts: [{ at: { node: 'src' }, when: 0, count: 12 }] }))
    // A piece that failed once at least and was done in the end: it went round, and came out.
    const round = run.items.find((item) => spansOf(run, { item: item.id, at: 'again', kind: 'move' }).length > 0 && spansOf(run, { item: item.id, at: 'e1', kind: 'move' }).length > 0)
    expect(round).toBeDefined()
    const item = round!.id
    const again = setOut(run, item, 'again')
    const out = setOut(run, item, 'e1')
    expect(marks.at(item, setOut(run, item, 'e0'), on('e0'))).toBeNull()
    expect(marks.at(item, setOut(run, item, 'back'), on('back'))).toBe('a')
    // Through the other marked shape and back at the one it left first: the same mark all the way round, and out.
    expect(marks.at(item, again, on('again'))).toBe('a')
    expect(marks.at(item, again, { shape: 'a' })).toBe('a')
    expect(marks.at(item, out, on('e1'))).toBe('a')
    expect(marks.worn()).toEqual(['a'])
  })

  it('answers by the clock where nothing of the record has the piece there', () => {
    const { run, marks } = played(marking(quick(), 'b'))
    const instant = setOut(run, 0, 'e1')
    expect(marks.at(0, instant, { shape: 'nowhere' })).toBe(marks.at(0, instant))
    expect(marks.at(0, instant, on('no-such-connector'))).toBe(marks.at(0, instant))
  })
})

describe('a run knows nothing of marks', () => {
  it('is the same run, to the digit, with every shape marked and with none', () => {
    const shapes: ShapeSpec[] = [src, { id: 's', sends: 'all' }, { id: 'a', takes: 30, varies: 0.5, outcomes: { done: 0.7, failed: 0.3 } }, { id: 'b', takes: 20, makes: 'pull-request' }, { id: 'm', takes: 5, cost: 0.02 }]
    const connectors = [flow('e0', 'src', 's'), flow('e1', 's', 'a'), flow('e2', 's', 'b'), call('c', 'a', 'm'), flow('back', 'a', 's', { on: 'failed' })]
    const load = scenario({ starts: [{ at: { node: 'src' }, when: 0, count: 25 }] })
    const plain = readFactory(factoryDoc(shapes, connectors))
    const marked = readFactory(marking(factoryDoc(shapes, connectors), 'src', 's', 'a', 'b', 'm'))
    expect(marked.basis).toBe(plain.basis)
    expect(simulate(marked, load)).toEqual(simulate(plain, load))
  })
})
