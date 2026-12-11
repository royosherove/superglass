import { describe, expect, it } from 'vitest'
import { notMeantToRun } from '../../model/notMeantToRun'
import type { ArchDocument, FactoryRun, ID, Scenario } from '../../model/types'
import { parseDocument, serializeDocument } from '../../model/validate'
import { loadSample, SAMPLES } from '../../samples'
import { agentPlatform } from '../../samples/factory/agentPlatform'
import { MIDDLE, line as wrapLine, wrapped } from '../../ui/wrap/fixtures'
import { adviseFactory } from '../advice'
import { checkScenario, comesFrom, goesTo, readFactory, usesOf } from './graph'
import { lenderOf, unitStillHeld } from './measures'
import { simulate } from './simulate'
import { factoryDoc, recordFaults, scenario, spansOf, story } from './testkit'
import type { ConnectorSpec, ShapeSpec } from './testkit'
import { ENGINE_VERSION } from './types'
import { toldAt, waysOn } from './ways'

/**
 * A connector says which shape inside it goes in at and comes out of (`EdgeEnd.inside`): the field and the
 * engine's rules I8 to I19 ("doors"; docs/design/ai-factory-spec.md, 4.3 and 4.6).
 *
 * Words: W is a shape with a diagram inside, X a shape directly inside it. On the end the arrow points at, the
 * field is the way in ("Goes in at X"); on the end it starts from, the way out ("Comes out of X").
 */

const flow = (id: string, from: string, to: string, more: Partial<ConnectorSpec> = {}): ConnectorSpec => ({ id, from, to, ...more })
const src: ShapeSpec = { id: 'src', role: 'source', by: 'system' }

/** Says on an end of a connector of the main diagram which shape inside it goes in at (`target`) or comes out of (`source`). */
function say(doc: ArchDocument, edge: ID, end: 'source' | 'target', inside: ID): ArchDocument {
  doc.edges[edge][end].inside = inside
  return doc
}

/** A line of three inside W: a (10 s), b (20 s), c (30 s). */
const line = (more: { a?: Partial<ShapeSpec>; b?: Partial<ShapeSpec>; c?: Partial<ShapeSpec> } = {}) => ({
  shapes: [
    { id: 'a', takes: 10, ...more.a },
    { id: 'b', takes: 20, ...more.b },
    { id: 'c', takes: 30, ...more.c },
  ] as ShapeSpec[],
  connectors: [flow('i1', 'a', 'b'), flow('i2', 'b', 'c')],
})
/** Outside: a start, W, where done work goes and where failed work goes. */
const outside = (): ShapeSpec[] => [src, { id: 'w', inside: 'in' }, { id: 'out' }, { id: 'bad' }]
const outsideLines = (): ConnectorSpec[] => [flow('e1', 'src', 'w'), flow('e2', 'w', 'out'), flow('e3', 'w', 'bad', { on: 'failed' })]

describe('the field (item 1): an end of a connector says a shape inside', () => {
  it('is written and read with no repair, on either end, and left out with one sentence where it names no shape of the diagram its shape opens', () => {
    const doc = factoryDoc(
      [src, { id: 'w', inside: 'in' }, { id: 'z' }],
      [flow('e1', 'src', 'w'), flow('e2', 'w', 'z')],
      { in: { shapes: [{ id: 'x' }, { id: 'y' }], connectors: [flow('i1', 'x', 'y')] } },
    )
    say(doc, 'e1', 'target', 'y')
    say(doc, 'e2', 'source', 'x')
    const read = parseDocument(JSON.parse(serializeDocument(doc)))
    expect(read.warnings).toEqual([])
    expect(read.doc.edges.e1.target).toEqual({ ...doc.edges.e1.target, inside: 'y' })
    expect(read.doc.edges.e2.source).toEqual({ ...doc.edges.e2.source, inside: 'x' })
    expect(read.doc.edges.e1.source).not.toHaveProperty('inside')
    // Written again it is the same text: nothing is lost and nothing is added on the way.
    expect(serializeDocument(read.doc)).toBe(serializeDocument(doc))
    // A shape that is not there is left out when a file is read, with one sentence: I17
    // then speaks only of a document that is changed while it is open.
    say(doc, 'e1', 'target', 'gone')
    const gone = parseDocument(JSON.parse(serializeDocument(doc)))
    expect(gone.warnings).toEqual(['Connector "e1": "target.inside" names "gone", which is no shape of the diagram "in" inside shape "w"; ignored.'])
    expect(gone.doc.edges.e1.target).not.toHaveProperty('inside')
  })

  it('a value that is no id is ignored with one sentence, and the end is otherwise as written', () => {
    const doc = factoryDoc([src, { id: 'w', inside: 'in' }], [flow('e1', 'src', 'w')], { in: { shapes: [{ id: 'x' }], connectors: [] } })
    const raw = JSON.parse(serializeDocument(doc))
    raw.edges.e1.target.inside = { no: 'id' }
    const read = parseDocument(raw)
    expect(read.warnings).toEqual(['Connector "e1": "target.inside" was an object, not the id of a shape; ignored.'])
    expect(read.doc.edges.e1.target).toEqual(doc.edges.e1.target)
  })
})

describe('I8 and I9: the graph', () => {
  it('I9: a good way keeps `from` and `to` at W, gains where it goes in or comes out, and the shape inside lists it', () => {
    const doc = factoryDoc(
      [...outside(), { id: 'pool', workers: 1 }, { id: 'model', takes: 7 }],
      [...outsideLines(), { id: 'u', from: 'w', to: 'pool', role: 'uses' }, { id: 'k', from: 'w', to: 'model', role: 'call' }, { id: 'r', from: 'w', to: 'model', role: 'link' }],
      // b can fail: the hand-off for failed work comes out of it below (one that b never gave would be said: I18 c).
      { in: line({ b: { outcomes: { ok: 0.9, failed: 0.1 } } }) },
    )
    const plain = readFactory(doc)
    say(doc, 'e1', 'target', 'b')
    say(doc, 'e3', 'source', 'b')
    say(doc, 'u', 'source', 'b')
    say(doc, 'k', 'source', 'c')
    say(doc, 'r', 'source', 'c')
    const graph = readFactory(doc)
    expect(graph.links.get('e1')).toMatchObject({ from: 'src', to: 'w', toInside: 'w/b' })
    expect(graph.links.get('e3')).toMatchObject({ from: 'w', to: 'bad', fromInside: 'w/b' })
    expect(graph.stations.get('w/b')?.outer).toEqual({ flows: ['e3'], calls: [], uses: ['u'] })
    expect(graph.stations.get('w/c')?.outer).toEqual({ flows: [], calls: ['k'], uses: [] })
    // W's own lists keep every connector, as before; a relation gains nothing and nothing is found wrong with it.
    expect(graph.stations.get('w')).toMatchObject({ flows: ['e2', 'e3'], calls: ['k'], uses: ['u'], inner: { entries: ['w/a'] } })
    expect(graph.links.get('r')).toEqual(plain.links.get('r'))
    // The one connector into W says where it goes in, so nothing comes to the app's own entry any more: that is said (I10), and nothing else.
    expect(graph.problems.map((problem) => `${problem.code} ${'node' in problem.at ? problem.at.node : ''}`)).toEqual(['unreached a'])
    // A station and a connector with nothing said are what they are in the drawing with nothing said.
    expect(graph.stations.get('w/a')).toEqual(plain.stations.get('w/a'))
    expect(graph.stations.get('w')).toEqual(plain.stations.get('w'))
    expect(graph.links.get('e2')).toEqual(plain.links.get('e2'))
    expect('toInside' in (graph.links.get('e2') as object) || 'fromInside' in (graph.links.get('e2') as object) || 'outer' in (graph.stations.get('w/a') as object)).toBe(false)
    // The three readings every reader asks.
    expect([comesFrom(graph.links.get('e3')!), comesFrom(graph.links.get('e2')!), goesTo(graph.links.get('e1')!), goesTo(graph.links.get('e2')!)]).toEqual(['w/b', 'w', 'w/b', 'out'])
    expect(usesOf(graph, graph.stations.get('w')!)).toEqual([])
    expect(usesOf(graph, graph.stations.get('w/b')!)).toEqual(['u'])
    expect(usesOf(plain, plain.stations.get('w')!)).toBe(plain.stations.get('w')!.uses)
    // I8: a drawing with a way said has a basis of its own; the version of the rules is the same.
    expect(graph.basis).not.toBe(plain.basis)
    expect(ENGINE_VERSION).toBe(2)
  })

  it('I8: no connector of any shipped drawing that is meant to run says a shape inside, and no shape of one has outer connectors; the drawings that say such ends are pictures, the three C4 examples', () => {
    const pictures: string[] = []
    for (const sample of SAMPLES) {
      const doc = loadSample(sample.id) as ArchDocument
      const graph = readFactory(doc)
      const saying = [...[...graph.links.values()].filter((link) => 'toInside' in link || 'fromInside' in link), ...[...graph.stations.values()].filter((station) => 'outer' in station)]
      if (!notMeantToRun(doc)) expect(saying.map((one) => `${sample.id} ${one.id}`)).toEqual([])
      else if (saying.length > 0) pictures.push(sample.id)
    }
    // Nobody runs a picture, so an end said inside one changes no run: a C4 example says where a line goes in one level down.
    expect(pictures).toEqual(['c4-three-levels', 'c4-deployment', 'c4-in-layers'])
  })

  it('I9, I10: an inside with no way in of its own takes the ways in that are said as its entries (the one exception to I8)', () => {
    // Two shapes inside that nothing hands work to: each only answers the other's call, so the inside has no way in.
    const inner = { shapes: [{ id: 'x', takes: 10 }, { id: 'y', takes: 20 }] as ShapeSpec[], connectors: [{ id: 'i1', from: 'x', to: 'y', role: 'call' as const }, { id: 'i2', from: 'y', to: 'x', role: 'call' as const }] }
    const doc = factoryDoc([src, { id: 'other', role: 'source', by: 'system' }, { id: 'w', inside: 'in' }], [flow('e1', 'src', 'w'), flow('e2', 'other', 'w')], { in: inner })
    const plain = readFactory(doc)
    expect(plain.stations.get('w')?.inner).toBeUndefined()
    expect(plain.problems.map((problem) => problem.code)).toContain('innerWithoutEntry')
    say(doc, 'e1', 'target', 'y')
    const graph = readFactory(doc)
    expect(graph.stations.get('w')?.inner).toEqual({ entries: ['w/y'] })
    expect(graph.problems.map((problem) => problem.code)).not.toContain('innerWithoutEntry')
    // Work along the connector that says nothing goes in at the first way a connector names.
    const run = simulate(graph, scenario({ starts: [{ at: { node: 'other' }, when: 0, count: 1 }] }))
    expect(spansOf(run, { item: 0 }).find((span) => span.at.startsWith('w/'))?.at).toBe('w/y')
    expect(recordFaults(run, graph)).toEqual([])
  })

  it('I18 a: a shape a good way in leads to is reached, and so is what follows it inside and what its outer connectors lead to', () => {
    // Inside W: a line a, b that the app goes in at, and beside it x, y that nothing inside leads to.
    const inner = { shapes: [{ id: 'a', takes: 10 }, { id: 'b', takes: 20 }, { id: 'x', takes: 5, z: 400 }, { id: 'y', takes: 5, x: 200, z: 400 }] as ShapeSpec[], connectors: [flow('i1', 'a', 'b'), flow('i2', 'x', 'y')] }
    const base = (): ArchDocument => factoryDoc([src, { id: 'other', role: 'source', by: 'system' }, { id: 'w', inside: 'in' }, { id: 'far' }], [flow('e1', 'src', 'w'), flow('e5', 'other', 'w'), flow('e6', 'w', 'far', { on: 'failed' })], { in: inner })
    const found = (doc: ArchDocument): string[] => readFactory(doc).problems.map((problem) => `${problem.code} ${'node' in problem.at ? problem.at.node : ''}`)
    expect(found(base())).toEqual(['unreached x', 'unreached y'])
    expect(found(say(base(), 'e5', 'target', 'x'))).toEqual([])
    // With the way in taken off again the two are not reached, as before.
    const doc = say(base(), 'e5', 'target', 'x')
    delete doc.edges.e5.target.inside
    expect(found(doc)).toEqual(['unreached x', 'unreached y'])
  })

  it('I18 b: a bad outcome that an outer hand-off out of X asks for has a way on; one that ends at another shape has none, and the connector spoken for is named', () => {
    const inner = line({ b: { outcomes: { ok: 0.9, failed: 0.1 } }, c: { outcomes: { passed: 0.8, failed: 0.2 } } })
    const base = (): ArchDocument => factoryDoc(outside(), outsideLines(), { in: inner })
    const found = (doc: ArchDocument): string[] => readFactory(doc).problems.filter((problem) => problem.code === 'badEndsHere').map((problem) => `${'node' in problem.at ? problem.at.node : ''}: ${problem.say}`)
    // With nothing said W's own hand-off takes whatever failed inside.
    expect(found(base())).toEqual([])
    // "Comes out of c" on the one connector for failed work: what fails at b has no way on from W any more.
    expect(found(say(base(), 'e3', 'source', 'c'))).toEqual(['w: Work that ends as "failed" at b has no way on from w: its connector to bad comes out of c only. Draw a hand-off for that outcome, or say nothing on that connector.'])
    // Where only c can fail, saying so writes down what the drawing does already: nothing is found, and the run is the same.
    const only = (): ArchDocument => factoryDoc(outside(), outsideLines(), { in: line({ c: { outcomes: { failed: 1 } } }) })
    expect(found(say(only(), 'e3', 'source', 'c'))).toEqual([])
    expect(story(simulate(readFactory(say(only(), 'e3', 'source', 'c')), scenario()))).toBe(story(simulate(readFactory(only()), scenario())))
  })

  it('I18 d: a loop that passes W by a hand-off that goes in at X runs on through X, and a number of laps of a shape inside limits it', () => {
    // The wrap seat's case 2 a: Ticket, Build (3 laps), Tidy, Check, Done; Check sends failed work back to Build,
    // Build gives up to another shape; Build and Tidy stand inside W.
    const inner = { shapes: [{ id: 'build', takes: 10, laps: 3 }, { id: 'tidy', takes: 5 }] as ShapeSpec[], connectors: [flow('i1', 'build', 'tidy')] }
    const base = (): ArchDocument =>
      factoryDoc(
        [src, { id: 'w', inside: 'in' }, { id: 'check', takes: 5, outcomes: { done: 0.8, failed: 0.2 } }, { id: 'end' }, { id: 'stuck' }],
        [flow('e1', 'src', 'w'), flow('e2', 'w', 'check'), flow('e3', 'check', 'end'), flow('back', 'check', 'w', { on: 'failed' }), flow('up', 'w', 'stuck', { on: 'gaveUp' })],
        { in: inner },
      )
    const loops = (doc: ArchDocument): string[] => readFactory(doc).problems.filter((problem) => problem.code === 'loopWithoutLimit').map((problem) => ('node' in problem.at ? problem.at.node : ''))
    // With nothing said the check reads the diagram outside by itself: W and Check go round, and neither has a number of laps.
    expect(loops(base())).toEqual(['w'])
    const said = base()
    say(said, 'e1', 'target', 'build')
    say(said, 'back', 'target', 'build')
    say(said, 'e2', 'source', 'tidy')
    say(said, 'up', 'source', 'build')
    expect(loops(said)).toEqual([])
    expect(readFactory(said).problems).toEqual([])
  })

  it('I18 d, I15: the outer shape’s own number of laps limits a loop that goes in through it, as it does in the run; with none anywhere the loop is said, lit through the inside', () => {
    // The first check's fixture: W holds the laps, Build and Tidy inside have none; Check sends failed work back.
    const base = (laps: number): ArchDocument =>
      factoryDoc(
        [src, { id: 'w', inside: 'in', ...(laps > 0 ? { laps } : {}) }, { id: 'check', takes: 5, outcomes: { failed: 1 } }, { id: 'end' }, { id: 'stuck' }],
        [flow('e1', 'src', 'w'), flow('e2', 'w', 'check'), flow('e3', 'check', 'end'), flow('back', 'check', 'w', { on: 'failed' }), flow('up', 'w', 'stuck', { on: 'gaveUp' })],
        { in: { shapes: [{ id: 'build', takes: 10 }, { id: 'tidy', takes: 5 }] as ShapeSpec[], connectors: [flow('i1', 'build', 'tidy')] } },
      )
    const ways = (doc: ArchDocument): ArchDocument => say(say(say(doc, 'e1', 'target', 'build'), 'back', 'target', 'build'), 'e2', 'source', 'tidy')
    const loops = (doc: ArchDocument) => readFactory(doc).problems.filter((problem) => problem.code === 'loopWithoutLimit').map((problem) => ({ at: 'node' in problem.at ? problem.at.node : '', lights: problem.involves }))
    // W has 2 laps of its own: it counts every arrival (I15), so nothing goes round for ever, said or not; and the run gives up at W on the third arrival either way.
    expect(loops(base(2))).toEqual([])
    expect(loops(ways(base(2)))).toEqual([])
    expect(story(simulate(readFactory(ways(base(2))), scenario()))).toBe(story(simulate(readFactory(base(2)), scenario())))
    expect(story(simulate(readFactory(ways(base(2))), scenario()))).toContain('move back 40 > wait w 40 gaveUp > move up 40')
    // No number of laps anywhere: the loop is said, and what it lights is the way round inside the shape it is said of.
    expect(loops(base(0))).toEqual([{ at: 'w', lights: { nodes: ['w', 'check'], edges: ['e2', 'back'] } }])
    expect(loops(ways(base(0)))).toEqual([{ at: 'build', lights: { nodes: ['build', 'tidy'], edges: ['i1'] } }])
    // In with nothing said and out by a connector that says where from: work goes in at the entry (I10) and round all the same.
    expect(loops(say(base(0), 'e2', 'source', 'tidy'))).toEqual([{ at: 'build', lights: { nodes: ['build', 'tidy'], edges: ['i1'] } }])
    expect(loops(say(base(2), 'e2', 'source', 'tidy'))).toEqual([])
  })

  it('I10, 4.7: where every connector into W says another shape, the app’s own entry is a shape no work can get to, and that is said; one connector with nothing said reaches it again', () => {
    const inner = { shapes: [{ id: 'a', takes: 10 }, { id: 'b', takes: 20, z: 300 }, { id: 'c', takes: 5, x: 300 }] as ShapeSpec[], connectors: [flow('i1', 'a', 'c'), flow('i2', 'b', 'c')] }
    const base = (): ArchDocument => factoryDoc([src, { id: 'other', role: 'source', by: 'system' }, { id: 'w', inside: 'in' }, { id: 'out' }], [flow('e1', 'src', 'w'), flow('e5', 'other', 'w'), flow('e3', 'w', 'out')], { in: inner })
    const found = (doc: ArchDocument): string[] => readFactory(doc).problems.map((problem) => `${problem.code} ${'node' in problem.at ? problem.at.node : ''}`)
    expect(found(base())).toEqual(['unreached b'])
    expect(readFactory(base()).stations.get('w')?.inner?.entries).toEqual(['w/a'])
    // One of the two says b: both shapes inside are reached.
    expect(found(say(base(), 'e1', 'target', 'b'))).toEqual([])
    // Both say b: nothing comes to a any more (in an hour's stream it has no visit), and the list says so.
    const both = say(say(base(), 'e1', 'target', 'b'), 'e5', 'target', 'b')
    expect(found(both)).toEqual(['unreached a'])
    expect(readFactory(both).problems[0].say).toBe('No work can get to a: draw a hand-off or a call into it, or make it a source.')
    const run = simulate(readFactory(both), scenario({ starts: [{ at: { node: 'src' }, when: 0, count: 5 }] }))
    expect(run.spans.filter((span) => span.at === 'w/a').length).toBe(0)
    expect(run.spans.filter((span) => span.at === 'w/b' && span.kind === 'work').length).toBe(5)
    // A call with nothing said goes in at the entry too.
    const called = factoryDoc([src, { id: 'asker', takes: 5 }, { id: 'w', inside: 'in' }, { id: 'out' }], [flow('e1', 'src', 'asker'), { id: 'k', from: 'asker', to: 'w', role: 'call' }, flow('e2', 'asker', 'out')], { in: inner })
    expect(found(called)).toEqual(['unreached b'])
    expect(found(say(called, 'k', 'target', 'b'))).toEqual(['unreached a'])
  })

  it('I18 a and b: a bad outcome at the app’s own entry comes out of W only where work can get to that entry', () => {
    // Inside W the entry a always fails and stands alone; beside it b hands on to c.
    const inner = { shapes: [{ id: 'a', takes: 10, outcomes: { failed: 1 } }, { id: 'b', takes: 20, z: 300 }, { id: 'c', takes: 5, x: 300 }] as ShapeSpec[], connectors: [flow('i2', 'b', 'c')] }
    const base = (): ArchDocument => factoryDoc([src, { id: 'other', role: 'source', by: 'system' }, { id: 'w', inside: 'in' }, { id: 'out' }], [flow('e1', 'src', 'w'), flow('e5', 'other', 'w'), flow('e2', 'w', 'out')], { in: inner })
    const found = (doc: ArchDocument): string[] => readFactory(doc).problems.map((problem) => `${problem.code} ${'node' in problem.at ? problem.at.node : ''}`)
    // With nothing said the work goes in at a, fails there and comes out of W that way, with no way on.
    expect(found(base())).toEqual(['badEndsHere w', 'unreached b', 'unreached c'])
    // One connector says b, the other nothing: work still comes to a, and what fails there still has no way on from W.
    expect(found(say(base(), 'e1', 'target', 'b'))).toEqual(['badEndsHere w'])
    // Both say b: no work can get to a, so nothing fails there and nothing is said of W; the run agrees.
    const both = say(say(base(), 'e1', 'target', 'b'), 'e5', 'target', 'b')
    expect(found(both)).toEqual(['unreached a'])
    expect(story(simulate(readFactory(both), scenario()))).toBe('work src 0 > move e1 0 > work w 0-25 done > work w/b 0-20 done > move w/i2 20 > work w/c 20-25 done > move e2 25 > work out 25 done')
    // And the way in off again: as it was.
    delete both.edges.e5.target.inside
    expect(found(both)).toEqual(['badEndsHere w'])
  })

  it('I17: a way said that does not hold is read as if nothing were said, and said at the connector', () => {
    const base = (): ArchDocument => factoryDoc([...outside(), { id: 'plain' }], [...outsideLines(), flow('e4', 'src', 'plain')], { in: { ...line(), shapes: [...line().shapes, { id: 'zone', role: 'none' }] } })
    const plain = readFactory(base())
    const read = (change: (doc: ArchDocument) => void) => {
      const doc = base()
      change(doc)
      return readFactory(doc)
    }
    const told = (change: (doc: ArchDocument) => void): string[] => read(change).problems.map((problem) => `${problem.level} ${problem.code} ${'edge' in problem.at ? problem.at.edge : ''}: ${problem.say}`)
    expect(told((doc) => say(doc, 'e1', 'target', 'gone'))).toEqual(['warning insideNamesNothing e1: This connector says it goes in at a shape that is not inside w: the app chooses where it goes in.'])
    expect(told((doc) => say(doc, 'e3', 'source', 'gone'))).toEqual(['warning insideNamesNothing e3: This connector says it comes out of a shape that is not inside w: work leaves w when the inside is done.'])
    expect(told((doc) => say(doc, 'e4', 'target', 'a'))).toEqual(['warning insideNamesNothing e4: This connector says it goes in at a shape inside plain, but plain has no diagram inside.'])
    expect(told((doc) => say(doc, 'e1', 'target', 'zone'))).toEqual(['warning insideNamesNothing e1: This connector says it goes in at zone, which takes no part in a run: the app chooses where it goes in.'])
    // Build's list says it under "Worth fixing", with the engine's own sentence and the code's short name.
    const listed = say(base(), 'e1', 'target', 'gone')
    expect(adviseFactory(listed, readFactory(listed)).filter((finding) => finding.code === 'insideNamesNothing').map((finding) => [finding.level, finding.title, finding.say])).toEqual([
      ['warning', 'Names no shape inside', 'This connector says it goes in at a shape that is not inside w: the app chooses where it goes in.'],
    ])
    // Read as nothing said: the same stations and connectors, and the same run.
    const graph = read((doc) => say(say(doc, 'e1', 'target', 'gone'), 'e3', 'source', 'zone'))
    expect([...graph.links.values()]).toEqual([...plain.links.values()])
    expect([...graph.stations.values()]).toEqual([...plain.stations.values()])
    expect(graph.basis).toBe(plain.basis)
    expect(story(simulate(graph, scenario()))).toBe(story(simulate(plain, scenario())))
  })

  it('I17: each sentence ends with what happens to that kind of connector: a hand-off, a call (never made, I2) and a use', () => {
    const base = (): ArchDocument =>
      factoryDoc(
        [...outside(), { id: 'pool', workers: 1 }, { id: 'model', takes: 7 }],
        [...outsideLines(), { id: 'u', from: 'w', to: 'pool', role: 'uses' }, { id: 'k', from: 'w', to: 'model', role: 'call' }, { id: 'k2', from: 'model', to: 'w', role: 'call' }],
        { in: { ...line(), shapes: [...line().shapes, { id: 'zone', role: 'none' }] } },
      )
    const told = (edge: ID, end: 'source' | 'target', inside: ID): string[] => readFactory(say(base(), edge, end, inside)).problems.filter((problem) => problem.code === 'insideNamesNothing').map((problem) => problem.say)
    expect(told('e2', 'source', 'gone')).toEqual(['This connector says it comes out of a shape that is not inside w: work leaves w when the inside is done.'])
    expect(told('k', 'source', 'gone')).toEqual(['This connector says it comes out of a shape that is not inside w: w makes no call of its own, so the call is not made.'])
    expect(told('k', 'source', 'zone')).toEqual(['This connector says it comes out of zone, which takes no part in a run: w makes no call of its own, so the call is not made.'])
    expect(told('u', 'source', 'gone')).toEqual(['This connector says it comes out of a shape that is not inside w: w holds it for its whole visit.'])
    // A call into W goes in where the app chooses, as a hand-off does.
    expect(told('k2', 'target', 'gone')).toEqual(['This connector says it goes in at a shape that is not inside w: the app chooses where it goes in.'])
    // And the sentence is true of the run: with the way out not holding the call is W's own, and no call is made.
    const calls = (inside: ID): number => {
      const doc = say(base(), 'k', 'source', inside)
      delete doc.edges.k2
      return simulate(readFactory(doc), scenario()).spans.filter((span) => span.kind === 'move' && span.at === 'k').length
    }
    expect(calls('gone')).toBe(0)
    expect(calls('c')).toBe(2)
  })
})

describe('I10 to I14: the run', () => {
  it('I10: work that arrives along a connector that says a way in waits for W as before and goes in there, not at the entry', () => {
    const doc = factoryDoc(outside(), outsideLines(), { in: line() })
    expect(story(simulate(readFactory(doc), scenario()))).toBe('work src 0 > move e1 0 > work w 0-60 done > work w/a 0-10 done > move w/i1 10 > work w/b 10-30 done > move w/i2 30 > work w/c 30-60 done > move e2 60 > work out 60 done')
    say(doc, 'e1', 'target', 'b')
    // I1 stands: one of W's workers at a time, in W's own line.
    doc.nodes.w.factory = { ...doc.nodes.w.factory, workers: 1 }
    const graph = readFactory(doc)
    const run = simulate(graph, scenario({ starts: [{ at: { node: 'src' }, when: 0, count: 2 }] }))
    expect(story(run, 0)).toBe('work src 0 > move e1 0 > work w 0-50 done > work w/b 0-20 done > move w/i2 20 > work w/c 20-50 done > move e2 50 > work out 50 done')
    expect(story(run, 1)).toBe('work src 0 > move e1 0 > wait w 0-50 > work w 50-100 done > work w/b 50-70 done > move w/i2 70 > work w/c 70-100 done > move e2 100 > work out 100 done')
    expect(recordFaults(run, graph)).toEqual([])
  })

  it('I10: a shape inside that waits for every part, reached by two connectors that go in at it, waits for both and leaves once', () => {
    const inner = { shapes: [{ id: 'gather', joins: true, takes: 5 }, { id: 'report', takes: 5 }] as ShapeSpec[], connectors: [flow('i1', 'gather', 'report')] }
    const doc = factoryDoc(
      [src, { id: 'plan', sends: 'all', takes: 1 }, { id: 'lint', takes: 10 }, { id: 'tests', takes: 30 }, { id: 'w', inside: 'in', workers: 2 }, { id: 'out' }],
      [flow('e0', 'src', 'plan'), flow('p1', 'plan', 'lint'), flow('p2', 'plan', 'tests'), flow('g1', 'lint', 'w'), flow('g2', 'tests', 'w'), flow('e2', 'w', 'out')],
      { in: inner },
    )
    // With nothing said the shape inside is the way in, and one hand-off of its own diagram arrives at it: none.
    expect(readFactory(doc).problems.map((problem) => `${problem.code} ${'node' in problem.at ? problem.at.node : ''}`)).toEqual(['joinWithoutSplit gather'])
    say(doc, 'g1', 'target', 'gather')
    say(doc, 'g2', 'target', 'gather')
    const graph = readFactory(doc)
    // I18 e: the two hand-offs count as arriving at the shape they go in at, and the split before them is seen.
    expect(graph.problems).toEqual([])
    const run = simulate(graph, scenario())
    // The part that came first is held until the other has come; one piece of work leaves.
    expect(spansOf(run, { at: 'w/gather', kind: 'hold' }).map((span) => `${span.reason} ${span.start}-${span.end}`)).toEqual(['parts 11-31'])
    expect(spansOf(run, { at: 'w/report', kind: 'work' })).toHaveLength(1)
    expect(spansOf(run, { at: 'out', kind: 'work' })).toHaveLength(1)
    expect([run.totals.done, run.totals.failed, run.totals.open]).toEqual([1, 0, 0])
    expect(recordFaults(run, graph)).toEqual([])
  })

  it('I11: a hand-off that comes out of X is taken at X, the stay ends there with X’s outcome, and the same outcome at another shape does not take it', () => {
    const doc = say(factoryDoc(outside(), outsideLines(), { in: line({ b: { outcomes: { failed: 1 } } }) }), 'e3', 'source', 'b')
    const graph = readFactory(doc)
    const run = simulate(graph, scenario())
    expect(story(run)).toBe('work src 0 > move e1 0 > work w 0-30 failed > work w/a 0-10 done > move w/i1 10 > work w/b 10-30 failed > move e3 30 > work bad 30 done')
    expect(recordFaults(run, graph)).toEqual([])
    // Failed at c: the connector for failed work comes out of b only, so the work comes out when the inside is
    // done and ends at W, failed (I3 with W's hand-offs that say no way out).
    const other = say(factoryDoc(outside(), outsideLines(), { in: line({ c: { outcomes: { failed: 1 } } }) }), 'e3', 'source', 'b')
    const elsewhere = simulate(readFactory(other), scenario())
    expect(story(elsewhere)).toBe('work src 0 > move e1 0 > work w 0-60 failed > work w/a 0-10 done > move w/i1 10 > work w/b 10-30 done > move w/i2 30 > work w/c 30-60 failed')
    expect([elsewhere.totals.done, elsewhere.totals.failed]).toEqual([0, 1])
  })

  it('I11: the kind the work takes on along a way out is read at the shape it comes out of, and a hand-off with `only` outside takes it', () => {
    const inner = { shapes: [{ id: 'a', takes: 10 }, { id: 'make', takes: 20, makes: 'pr' }] as ShapeSpec[], connectors: [flow('i1', 'a', 'make')] }
    const doc = factoryDoc(
      [src, { id: 'w', inside: 'in' }, { id: 'mid', takes: 1 }, { id: 'prs' }, { id: 'rest' }],
      [flow('e1', 'src', 'w'), flow('e2', 'w', 'mid'), flow('o1', 'mid', 'prs', { only: 'pr' }), flow('o2', 'mid', 'rest')],
      { in: inner },
    )
    say(doc, 'e2', 'source', 'make')
    const run = simulate(readFactory(doc), scenario())
    expect(story(run)).toBe('work src 0 > move e1 0 > work w 0-30 done > work w/a 0-10 done > move w/i1 10 > work w/make 10-30 done > move e2 30 > work mid 30-31 done > move o1 31 > work prs 31 done')
    expect(run.items[0].kinds.map(([, kind]) => kind)).toContain('pr')
  })

  it('I12: a unit of a `uses` that comes out of X is taken when X’s visit begins and given back when it ends; W takes none for it', () => {
    const shapes: ShapeSpec[] = [src, { id: 'w', inside: 'in' }, { id: 'out' }, { id: 'pool', workers: 1, takes: 5 }]
    const lines: ConnectorSpec[] = [flow('e1', 'src', 'w'), flow('e2', 'w', 'out'), { id: 'u', from: 'w', to: 'pool', role: 'uses' }]
    // With nothing said W holds one unit for its whole visit (I1), as before.
    const plain = readFactory(factoryDoc(shapes, lines, { in: line() }))
    expect(spansOf(simulate(plain, scenario()), { at: 'pool' }).map((span) => `${span.start}-${span.end} via ${span.via}`)).toEqual(['5-65 via u'])
    const graph = readFactory(say(factoryDoc(shapes, lines, { in: line() }), 'u', 'source', 'b'))
    const run = simulate(graph, scenario())
    expect(story(run)).toBe('work src 0 > move e1 0 > work w 0-65 done > work w/a 0-10 done > move w/i1 10 > hold w/b 10-15 machine > work pool 15-35 > work w/b 15-35 done > move w/i2 35 > work w/c 35-65 done > move e2 65 > work out 65 done')
    expect(recordFaults(run, graph)).toEqual([])
  })

  it('I12: a `uses` that says a way in at X lends X’s units, not W’s', () => {
    const lender = { shapes: [{ id: 'gpu', workers: 1, takes: 3 }, { id: 'other', takes: 1 }] as ShapeSpec[], connectors: [flow('i1', 'other', 'gpu')] }
    const doc = factoryDoc([src, { id: 'agent', takes: 10 }, { id: 'w', inside: 'in' }], [flow('e1', 'src', 'agent'), { id: 'u', from: 'agent', to: 'w', role: 'uses' }], { in: lender })
    say(doc, 'u', 'target', 'gpu')
    const graph = readFactory(doc)
    const run = simulate(graph, scenario())
    expect(spansOf(run, { at: 'w/gpu' }).map((span) => `${span.kind} ${span.start}-${span.end} via ${span.via}`)).toEqual(['work 3-13 via u'])
    expect(spansOf(run, { at: 'w' })).toEqual([])
  })

  it('I13: a call that comes out of X is made by X during its visit; W makes none, with a way said or without', () => {
    const shapes: ShapeSpec[] = [src, { id: 'w', inside: 'in' }, { id: 'out' }, { id: 'model', takes: 7 }]
    const lines: ConnectorSpec[] = [flow('e1', 'src', 'w'), flow('e2', 'w', 'out'), { id: 'k', from: 'w', to: 'model', role: 'call' }]
    expect(spansOf(simulate(readFactory(factoryDoc(shapes, lines, { in: line() })), scenario()), { at: 'model' })).toEqual([])
    const graph = readFactory(say(factoryDoc(shapes, lines, { in: line() }), 'k', 'source', 'b'))
    const run = simulate(graph, scenario())
    // b works 10 s, calls (7 s), works 10 s more: the answer comes back to b.
    expect(spansOf(run, { at: 'model', kind: 'work' }).map((span) => `${span.start}-${span.end}`)).toEqual(['20-27'])
    expect(spansOf(run, { at: 'w/b', kind: 'work' }).map((span) => `${span.start}-${span.end}`)).toEqual(['10-37'])
    expect(run.items[1]).toMatchObject({ call: true, parent: 0, fate: 'done' })
    expect(recordFaults(run, graph)).toEqual([])
  })

  it('I13: a call into W that says X goes in at X and is answered when it comes out', () => {
    const doc = factoryDoc([src, { id: 'agent', takes: 10 }, { id: 'w', inside: 'in' }], [flow('e1', 'src', 'agent'), { id: 'k', from: 'agent', to: 'w', role: 'call' }], { in: line() })
    say(doc, 'k', 'target', 'c')
    const graph = readFactory(doc)
    const run = simulate(graph, scenario())
    expect(story(run, 1)).toBe('move k 5 > work w 5-35 done > work w/c 5-35 done > move k 35 back')
    expect(recordFaults(run, graph)).toEqual([])
  })

  it('I14: work that starts inside is at X with no stay, and takes X’s outer ways out, calls and units like any work at X', () => {
    const shapes: ShapeSpec[] = [...outside(), { id: 'pool', workers: 1, takes: 5 }, { id: 'model', takes: 7 }]
    const lines: ConnectorSpec[] = [...outsideLines(), { id: 'u', from: 'w', to: 'pool', role: 'uses' }, { id: 'k', from: 'w', to: 'model', role: 'call' }]
    const doc = factoryDoc(shapes, lines, { in: line({ b: { outcomes: { failed: 1 } } }) })
    say(doc, 'u', 'source', 'b')
    say(doc, 'k', 'source', 'b')
    say(doc, 'e3', 'source', 'b')
    const graph = readFactory(doc)
    const inside: Scenario = scenario({ starts: [{ at: { node: 'b', diagram: 'in' }, when: 0, count: 1 }] })
    const run = simulate(graph, inside)
    expect(story(run)).toBe('hold w/b 0-5 machine > work pool 5-32 > work w/b 5-32 failed > move e3 32 > work bad 32 done')
    expect(spansOf(run, { at: 'model', kind: 'work' })).toHaveLength(1)
    // W is not visited: its line, its worker and what it holds play no part.
    expect(spansOf(run, { at: 'w' })).toEqual([])
    expect(checkScenario(graph, inside)).toEqual([])
    expect(recordFaults(run, graph)).toEqual([])
  })
})

describe('I15: an arrival along a connector that says where it goes in is a lap of the shape inside', () => {
  // The wrap seat's case 2 a: Ticket, Build (3 laps), Tidy, Check, Done; Check sends what failed back to Build,
  // and Build gives up to another shape. Here every check fails, so every piece goes round three times and gives up.
  const ticket: ShapeSpec = { id: 'src', role: 'source', by: 'system', every: 1800, varies: 0 }
  const build: ShapeSpec = { id: 'build', takes: 10, laps: 3 }
  const tidy: ShapeSpec = { id: 'tidy', takes: 5 }
  const rest: ShapeSpec[] = [{ id: 'check', takes: 5, outcomes: { failed: 1 } }, { id: 'end' }, { id: 'stuck' }]
  const drawn = (): ArchDocument =>
    factoryDoc([ticket, build, tidy, ...rest], [flow('e1', 'src', 'build'), flow('i1', 'build', 'tidy'), flow('e2', 'tidy', 'check'), flow('e3', 'check', 'end'), flow('back', 'check', 'build', { on: 'failed' }), flow('up', 'build', 'stuck', { on: 'gaveUp' })])
  const wrappedLine = (): ArchDocument =>
    factoryDoc(
      [ticket, { id: 'w', inside: 'in' }, ...rest],
      [flow('e1', 'src', 'w'), flow('e2', 'w', 'check'), flow('e3', 'check', 'end'), flow('back', 'check', 'w', { on: 'failed' }), flow('up', 'w', 'stuck', { on: 'gaveUp' })],
      { in: { shapes: [build, tidy], connectors: [flow('i1', 'build', 'tidy')] } },
    )
  const withWays = (): ArchDocument => say(say(say(say(wrappedLine(), 'e1', 'target', 'build'), 'back', 'target', 'build'), 'e2', 'source', 'tidy'), 'up', 'source', 'build')
  const stream = scenario({ load: 'stream', clock: { lasts: 4 * 3600 } })

  it('rework counts a round once: the stream’s `totals.laps` is what it was with no shape round Build and Tidy', () => {
    const before = simulate(readFactory(drawn()), stream)
    const said = simulate(readFactory(withWays()), stream)
    const plain = simulate(readFactory(wrappedLine()), stream)
    // Seven rounds of rework for each piece: Build 3 (its fourth arrival gives up), Tidy 2, Check 2.
    expect(before.totals.laps).toBe(before.totals.started * 7)
    expect([said.totals.started, said.totals.laps]).toEqual([before.totals.started, before.totals.laps])
    // With nothing said every arrival at W is a lap of W as well, and W, not Build, is where the work is counted again.
    expect(plain.totals.laps).not.toBe(before.totals.laps)
    // The stay keeps its true lap in the record: Observe's trace names a row by its shape and its lap.
    expect(said.spans.filter((span) => span.item === 0 && span.at === 'w' && span.kind === 'work').map((span) => span.lap)).toEqual([1, 2, 3, 4])
    expect(recordFaults(said, readFactory(withWays()))).toEqual([])
  })

  it('a single piece of work gives up where it gave up before, at the shape inside with its number of laps, not at W (R19)', () => {
    const before = simulate(readFactory(drawn()), scenario())
    const said = simulate(readFactory(withWays()), scenario())
    expect(story(before).endsWith('wait build 60 gaveUp > move up 60 > work stuck 60 done')).toBe(true)
    expect(story(said).endsWith('wait w/build 60 gaveUp > move up 60 > work stuck 60 done')).toBe(true)
    expect(said.marks.filter((mark) => mark.kind === 'problem')).toEqual(before.marks.filter((mark) => mark.kind === 'problem'))
    expect([said.totals.done, said.totals.failed, said.ended]).toEqual([before.totals.done, before.totals.failed, before.ended])
  })
})

describe('I19: who holds a unit and what a shape uses, as the measures read them', () => {
  it('a unit of a connector that comes out of X is held while the work is at X, not at a later shape inside W; a hold still open knows its lender', () => {
    const shapes: ShapeSpec[] = [src, { id: 'w', inside: 'in' }, { id: 'out' }, { id: 'pool', workers: 1, takes: 5 }]
    const lines: ConnectorSpec[] = [flow('e1', 'src', 'w'), flow('e2', 'w', 'out'), { id: 'u', from: 'w', to: 'pool', role: 'uses' }]
    const graph = readFactory(say(factoryDoc(shapes, lines, { in: line() }), 'u', 'source', 'b'))
    const run = simulate(graph, scenario())
    const unit = run.spans.find((span) => span.via === 'u') as FactoryRun['spans'][number]
    const at = (place: string, kind: 'work' | 'hold' = 'work') => run.spans.find((span) => span.at === place && span.kind === kind && span.via === undefined) as FactoryRun['spans'][number]
    expect([unitStillHeld(unit, at('w/b'), graph), unitStillHeld(unit, at('w/c'), graph), unitStillHeld(unit, at('out'), graph)]).toEqual([true, false, false])
    // The record cut off while b is still held for the machine: the measures' one reading of the lender is the pool.
    const hold = at('w/b', 'hold')
    const cut: FactoryRun = { ...run, spans: run.spans.slice(0, hold.id + 1) }
    expect(lenderOf(cut, graph)(hold.id)).toBe('pool')
    // With nothing said W is the holder, through the whole inside, as before.
    const plain = readFactory(factoryDoc(shapes, lines, { in: line() }))
    const before = simulate(plain, scenario())
    const held = before.spans.find((span) => span.via === 'u') as FactoryRun['spans'][number]
    const inside = before.spans.find((span) => span.at === 'w/c' && span.kind === 'work') as FactoryRun['spans'][number]
    expect(unitStillHeld(held, inside, plain)).toBe(true)
  })
})

describe('I16 a and b: told work', () => {
  const steps = (...edges: Array<[string, string?]>) => edges.map(([edge, diagram], index) => ({ id: `s${index + 1}`, hops: [diagram ? { edge, diagram } : { edge }], say: '' }))

  it('a story through W: in by a connector that says where, along the inside, out by a connector that says where from; every step happens', () => {
    const doc = factoryDoc(outside(), outsideLines(), { in: line() })
    say(doc, 'e1', 'target', 'b')
    say(doc, 'e2', 'source', 'c')
    const graph = readFactory(doc)
    const told = scenario({ starts: [{ at: { node: 'src' }, when: 0, count: 1 }], steps: steps(['e1'], ['i2', 'in'], ['e2']) })
    expect(checkScenario(graph, told)).toEqual([])
    const run = simulate(graph, told)
    expect(story(run)).toBe('work src 0 > move e1 0 > work w 0-50 done > work w/b 0-20 done > move w/i2 20 > work w/c 20-50 done > move e2 50 > work out 50 done')
    expect(run.spans.filter((span) => span.kind === 'move').map((span) => span.step)).toEqual(['s1', 's2', 's3'])
    expect(run.marks.filter((mark) => mark.kind === 'problem')).toEqual([])
  })

  it('b: a told step along a connector that comes out of X gives X the outcome the step asks for (T2), and the stay ends', () => {
    // The wrap seat's case 1: a told outcome was not given to the shape inside.
    const doc = factoryDoc(outside(), outsideLines(), { in: line({ c: { outcomes: { passed: 0.8, failed: 0.2 } } }) })
    say(doc, 'e3', 'source', 'c')
    const graph = readFactory(doc)
    const told = scenario({ starts: [{ at: { node: 'src' }, when: 0, count: 1 }], steps: steps(['e1'], ['i1', 'in'], ['i2', 'in'], ['e3']) })
    expect(checkScenario(graph, told)).toEqual([])
    const run = simulate(graph, told)
    expect(story(run)).toBe('work src 0 > move e1 0 > work w 0-60 failed > work w/a 0-10 done > move w/i1 10 > work w/b 10-30 done > move w/i2 30 > work w/c 30-60 failed > move e3 60 > work bad 60 done')
  })

  it('a story that stays outside lets the inside run from the way in and goes on from W (T7)', () => {
    const doc = factoryDoc(outside(), outsideLines(), { in: line() })
    say(doc, 'e1', 'target', 'b')
    const graph = readFactory(doc)
    const told = scenario({ starts: [{ at: { node: 'src' }, when: 0, count: 1 }], steps: steps(['e1'], ['e2']) })
    expect(checkScenario(graph, told)).toEqual([])
    expect(story(simulate(graph, told))).toBe('work src 0 > move e1 0 > work w 0-50 done > work w/b 0-20 done > move w/i2 20 > work w/c 20-50 done > move e2 50 > work out 50 done')
  })
})

describe('I16 c and d; a split and a waiting place inside (I11)', () => {
  const start = [{ at: { node: 'src' }, when: 0, count: 1 }]
  const hop = (id: string, edge: string, more: { diagram?: string; back?: boolean } = {}) => ({ id, hops: [{ edge, ...more }], say: '' })

  it('I16 c: an inside that is not told sends the work out by an outer hand-off: the story is asked first at W, and travels its own step', () => {
    const doc = factoryDoc(
      [...outside(), { id: 'other' }],
      [...outsideLines(), flow('e4', 'w', 'other')],
      { in: line({ b: { outcomes: { failed: 1 } } }) },
    )
    say(doc, 'e3', 'source', 'b')
    const graph = readFactory(doc)
    // The story has a step from W: the work travels the story's connector, not the one the inside chose.
    const told = scenario({ starts: start, steps: [hop('s1', 'e1'), hop('s2', 'e4')] })
    expect(checkScenario(graph, told)).toEqual([])
    expect(story(simulate(graph, told))).toBe('work src 0 > move e1 0 > work w 0-30 done > work w/a 0-10 done > move w/i1 10 > work w/b 10-30 failed > move e4 30 > work other 30 done')
    // The steps end at W: the journey ends there (T6), with the outcome the work came out with.
    const ends = scenario({ starts: start, steps: [hop('s1', 'e1')] })
    expect(story(simulate(graph, ends))).toBe('work src 0 > move e1 0 > work w 0-30 failed > work w/a 0-10 done > move w/i1 10 > work w/b 10-30 failed')
    // Nothing told: the way out the inside chose is travelled.
    expect(story(simulate(graph, scenario({ starts: start })))).toBe('work src 0 > move e1 0 > work w 0-30 failed > work w/a 0-10 done > move w/i1 10 > work w/b 10-30 failed > move e3 30 > work bad 30 done')
  })

  it('I16 d: a hop told against the arrow reads the two ends the other way round: it starts at the shape the connector goes in at', () => {
    const doc = factoryDoc([src, { id: 'z', takes: 5 }, { id: 'w', inside: 'in' }, { id: 'out' }], [flow('e0', 'src', 'z'), flow('e1', 'z', 'w'), flow('e2', 'w', 'out')], { in: line() })
    say(doc, 'e1', 'target', 'b')
    const graph = readFactory(doc)
    const told = scenario({ starts: start, steps: [hop('s1', 'e0'), hop('s2', 'e1'), hop('s3', 'e1', { back: true }), hop('s4', 'e1'), hop('s5', 'i2', { diagram: 'in' }), hop('s6', 'e2')] })
    expect(checkScenario(graph, told)).toEqual([])
    const run = simulate(graph, told)
    expect(story(run)).toBe(
      'work src 0 > move e0 0 > work z 0-5 done > move e1 5 > work w 5-25 done > work w/b 5-25 done > move e1 25 back > work z 25-30 done > move e1 30 > work w 30-80 done > work w/b 30-50 done > move w/i2 50 > work w/c 50-80 done > move e2 80 > work out 80 done',
    )
    expect(recordFaults(run, graph)).toEqual([])
  })

  it('a split inside: the work itself leaves by the stay, a copy simply goes on outside', () => {
    const inner = (connectors: ConnectorSpec[]) => ({ shapes: [{ id: 'a', takes: 10 }, { id: 'b', takes: 20, sends: 'all' }, { id: 'c', takes: 30 }] as ShapeSpec[], connectors })
    const shapes: ShapeSpec[] = [src, { id: 'w', inside: 'in' }, { id: 'out' }, { id: 'after' }]
    const lines = [flow('e1', 'src', 'w'), flow('e2', 'w', 'out'), flow('e3', 'w', 'after')]
    // b's own hand-off comes first in its list, then the outer one: the work goes on inside, the copy goes out.
    const own = readFactory(say(factoryDoc(shapes, lines, { in: inner([flow('i1', 'a', 'b'), flow('i2', 'b', 'c')]) }), 'e2', 'source', 'b'))
    const first = simulate(own, scenario({ starts: start }))
    expect(story(first, 0)).toBe('work src 0 > move e1 0 > work w 0-60 done > work w/a 0-10 done > move w/i1 10 > work w/b 10-30 done > move w/i2 30 > work w/c 30-60 done > move e3 60 > work after 60 done')
    expect(story(first, 1)).toBe('move e2 30 > work out 30 done')
    expect(recordFaults(first, own)).toEqual([])
    // Both ways are outer ones: the work takes the first and the stay ends; the copy takes the second.
    const doc = factoryDoc(shapes, lines, { in: inner([flow('i1', 'a', 'b')]) })
    const both = readFactory(say(say(doc, 'e2', 'source', 'b'), 'e3', 'source', 'b'))
    const second = simulate(both, scenario({ starts: start }))
    expect(story(second, 0)).toBe('work src 0 > move e1 0 > work w 0-30 done > work w/a 0-10 done > move w/i1 10 > work w/b 10-30 done > move e2 30 > work out 30 done')
    expect(story(second, 1)).toBe('move e3 30 > work after 30 done')
    expect(recordFaults(second, both)).toEqual([])
  })

  it('a waiting place inside whose hand-off is an outer one keeps the work, and the stay, until the shape outside can take it', () => {
    const inner = { shapes: [{ id: 'a', takes: 10 }, { id: 'inbox', role: 'wait' }] as ShapeSpec[], connectors: [flow('i1', 'a', 'inbox')] }
    const doc = factoryDoc([src, { id: 'w', inside: 'in' }, { id: 'desk', workers: 1, takes: 100 }], [flow('e1', 'src', 'w'), flow('e2', 'w', 'desk')], { in: inner })
    const graph = readFactory(say(doc, 'e2', 'source', 'inbox'))
    const run = simulate(graph, scenario({ starts: [{ at: { node: 'src' }, when: 0, count: 2 }] }))
    expect(story(run, 0)).toBe('work src 0 > move e1 0 > work w 0-10 done > work w/a 0-10 done > move w/i1 10 > move e2 10 > work desk 10-110 done')
    expect(story(run, 1)).toBe('work src 0 > move e1 0 > work w 0-110 done > work w/a 0-10 done > move w/i1 10 > wait w/inbox 10-110 > move e2 110 > work desk 110-210 done')
    expect(recordFaults(run, graph)).toEqual([])
  })
})

/* ------------------------------------------------------- the first test */

/**
 * What a wrap will write once it keeps the ways in and out, said here by hand from the
 * document before, so that it holds whether or not the wrap already writes it: on every connector that crossed,
 * `inside` on its end at W naming the shape it had; a connector the wrap folded away comes back from W saying
 * its shape, with the role it had; and a start at a shape that went inside stays at that shape, inside.
 */
function waysSaid(before: ArchDocument, wrappedDoc: ArchDocument, inside: readonly ID[], w: ID, inner: ID): ArchDocument {
  const doc = structuredClone(wrappedDoc)
  const gone = new Set(inside)
  const was = readFactory(before)
  for (const edge of Object.values(before.edges)) {
    const from = gone.has(edge.source.nodeId)
    if (from === gone.has(edge.target.nodeId)) continue
    let now = doc.edges[edge.id]
    if (!now) {
      now = structuredClone(edge)
      if (from) now.source = { nodeId: w, side: 'auto' }
      else now.target = { nodeId: w, side: 'auto' }
      now.factory = { ...now.factory, role: was.links.get(edge.id)?.role }
      doc.edges[edge.id] = now
    }
    if (from) now.source.inside = edge.source.nodeId
    else now.target.inside = edge.target.nodeId
  }
  for (const scenarioBefore of before.factory?.scenarios ?? []) {
    const mine = doc.factory?.scenarios.find((one) => one.id === scenarioBefore.id)
    scenarioBefore.starts?.forEach((start, index) => {
      const now = mine?.starts?.[index]
      if (now && start.at && start.at.diagram === undefined && gone.has(start.at.node)) now.at = { node: start.at.node, diagram: inner }
    })
  }
  return doc
}

describe('I18 f: advice reads a shape’s own connectors and then the outer ones that come out of it', () => {
  it('"Ticket to merged pull request", Pull request, CI pipeline and Reviewer agent wrapped: with the ways said Build’s list gains nothing, ideas included', () => {
    const before = loadSample('ticket-to-pull-request') as ArchDocument
    const ids = ['Pull request', 'CI pipeline', 'Reviewer agent'].map((label) => (Object.values(before.nodes).find((node) => node.label === label) as { id: ID }).id)
    const { next, id: w, inner } = wrapped(before, ids)
    const said = waysSaid(before, next, ids, w, inner)
    const rows = (doc: ArchDocument, scenarioId?: ID): string[] =>
      adviseFactory(doc, readFactory(doc), scenarioId === undefined ? undefined : doc.factory?.scenarios.find((one) => one.id === scenarioId)).map((finding) => `${finding.level} ${finding.code}`)
    expect(rows(before)).toEqual([])
    // Wrapped as the tree stands, the idea "Sent back to nowhere" is said of the shape whose outcome a connector of the diagram outside takes.
    const plain = structuredClone(said)
    for (const edge of Object.values(plain.edges)) {
      delete edge.source.inside
      delete edge.target.inside
    }
    expect(rows(plain)).toEqual(['hint softOutcomeLost'])
    expect(rows(said)).toEqual([])
    for (const one of before.factory?.scenarios ?? []) expect(rows(said, one.id), one.id).toEqual(rows(before, one.id))
  })
})

describe('the first test: "A thousand agents on a hundred computers" with Lead agent, Task board and Swarm wrapped', () => {
  const before = agentPlatform('classic')
  const ids = ['Lead agent', 'Task board', 'Swarm'].map((label) => (Object.values(before.nodes).find((node) => node.label === label) as { id: ID }).id)
  const { next, id: w, inner } = wrapped(before, ids)
  const said = waysSaid(before, next, ids, w, inner)
  /**
   * The same wrap with nothing said, as a wrap wrote it before this feature: no end says a shape, the second
   * `uses` connector to the computers is folded away, and the starts are at W. Made from the document with the
   * ways said, so that it holds whatever the wrap itself writes.
   */
  const nothingSaid = (): ArchDocument => {
    const doc = structuredClone(said)
    for (const edge of Object.values(doc.edges)) {
      delete edge.source.inside
      delete edge.target.inside
    }
    delete doc.edges.e_swarm_to_computers
    for (const one of doc.factory?.scenarios ?? []) for (const start of one.starts ?? []) if (start.at?.diagram === inner) start.at = { node: w }
    return doc
  }
  const of = (doc: ArchDocument, id: ID): Scenario => doc.factory?.scenarios.find((one) => one.id === id) as Scenario
  const figures = (run: FactoryRun): number[] => [run.totals.started, run.totals.done, run.totals.failed, run.totals.open, Math.round(run.ended / 360) / 10]
  const visits = (run: FactoryRun): string[] =>
    run.spans
      .filter((span) => span.item === 0 && span.kind !== 'move' && span.via === undefined && span.at !== w)
      .map((span) => span.at.replace(`${w}/`, ''))
      .filter((at, index, all) => at !== all[index - 1])
  const moves = (run: FactoryRun, edge: ID): number => run.spans.filter((span) => span.kind === 'move' && span.at === edge && !span.back).length
  const units = (run: FactoryRun, edge: ID): number => run.spans.filter((span) => span.via === edge).length

  it('before the wrap 1,000 are done in 2.4 h; wrapped with nothing said, 210', () => {
    expect(figures(simulate(readFactory(before), of(before, 's_swarm')))).toEqual([1000, 1000, 0, 0, 2.4])
    const plain = nothingSaid()
    expect(figures(simulate(readFactory(plain), of(plain, 's_swarm'))).slice(0, 4)).toEqual([1000, 210, 790, 0])
  })

  it('with the ways said: 1,000 done, 0 failed, 0 open, in 2.7 h for $1,028.3; Swarm makes its calls and holds its computers', () => {
    const graph = readFactory(said)
    expect(graph.problems).toEqual([])
    expect(graph.stations.get(`${w}/n_swarm`)?.outer).toEqual({ flows: [], calls: ['e_swarm_to_llm_gateway', 'e_swarm_to_checkpoint'], uses: ['e_swarm_to_computers'] })
    const run = simulate(graph, of(said, 's_swarm'))
    expect(figures(run)).toEqual([1000, 1000, 0, 0, 2.7])
    expect(run.ended / 3600).toBeGreaterThan(2.3)
    expect(run.ended / 3600).toBeLessThan(2.8)
    expect(run.totals.cost).toBeGreaterThan(950)
    expect(run.totals.cost).toBeLessThan(1100)
    expect(Math.round(run.totals.cost * 10) / 10).toBe(1028.3)
    // Swarm's two calls are in the record, once for each piece of work.
    expect([moves(run, 'e_swarm_to_llm_gateway'), moves(run, 'e_swarm_to_checkpoint')]).toEqual([1000, 1000])
    // Every computer is held by work at Swarm, for the length of Swarm's visit; Lead agent, which is not visited, holds none.
    expect([units(run, 'e_swarm_to_computers'), units(run, 'e_lead_to_computers')]).toEqual([1000, 0])
    for (const unit of run.spans) {
      if (unit.via === undefined) continue
      const visit = run.spans.find((span) => span.item === unit.item && span.at === `${w}/n_swarm` && span.kind === 'work' && span.via === undefined)
      expect([unit.at, visit?.start, visit?.end]).toEqual(['n_computers', unit.start, unit.end])
    }
    // The outer shape is not visited by work that starts inside it (I14).
    expect(run.stations[w]?.arrived ?? 0).toBe(0)
    expect(recordFaults(run, graph)).toEqual([])
  })

  it('the lead of that scenario is told: its steps happen, the last "A clone" along Swarm’s call to Checkpoint, and nothing cannot happen', () => {
    const graph = readFactory(said)
    const scenarioSaid = of(said, 's_swarm')
    expect(checkScenario(graph, scenarioSaid)).toEqual([])
    const lead = simulate(graph, scenarioSaid, { part: 'lead' })
    const withHops = (scenarioSaid.steps ?? []).filter((step) => (step.hops ?? []).length > 0).map((step) => step.id)
    expect(withHops).toEqual(['s_swarm_2', 's_swarm_3'])
    expect([...new Set(lead.spans.filter((span) => span.step !== undefined).map((span) => span.step))]).toEqual(withHops)
    expect(lead.spans.find((span) => span.kind === 'move' && span.at === 'e_swarm_to_checkpoint')?.step).toBe('s_swarm_3')
    expect(lead.marks.filter((mark) => mark.kind === 'problem')).toEqual([])
    // Wrapped as the tree stands, two of its steps cannot happen.
    const plain = nothingSaid()
    expect(checkScenario(readFactory(plain), of(plain, 's_swarm')).map((problem) => problem.code)).toEqual(['stepCannotHappen', 'stepCannotHappen'])
  })

  it('one test more, on the same wrap: every step of two other stories happens, in the order it did before the wrap', () => {
    const graph = readFactory(said)
    for (const id of ['s_seen', 's_approval']) {
      const was = simulate(readFactory(before), of(before, id), { part: 'lead' })
      const now = simulate(graph, of(said, id), { part: 'lead' })
      expect(checkScenario(graph, of(said, id)), id).toEqual([])
      const stepsOf = (run: FactoryRun): unknown[] => [...new Set(run.spans.filter((span) => span.step !== undefined).map((span) => span.step))]
      expect(stepsOf(now), id).toEqual(stepsOf(was))
      expect(visits(now), id).toEqual(visits(was))
      // No chance decides for a single piece of work: the time and the sum are those from before the wrap.
      expect([now.totals.done, now.ended, Math.round(now.totals.cost * 100)], id).toEqual([was.totals.done, was.ended, Math.round(was.totals.cost * 100)])
    }
  })

  it('each cause alone: the start left at W; the two uses with no way out said; the calls with none said', () => {
    const run = (doc: ArchDocument): FactoryRun => simulate(readFactory(doc), of(doc, 's_swarm'))
    // The start left at W and all else said: the work goes in at Lead agent, one at a time.
    const atW = structuredClone(said)
    of(atW, 's_swarm').starts = (of(said, 's_swarm').starts ?? []).map((start) => ({ ...start, at: { node: w } }))
    const first = run(atW)
    expect([first.stations[w].arrived, first.stations[`${w}/n_lead`].arrived]).toEqual([1000, 1000])
    expect(first.totals.done).toBeLessThan(1000)
    expect(first.ended / 3600).toBeGreaterThan(100)
    // The two uses with no way out said: work that starts inside holds no computer at all (the faulty run this test was written for).
    const noUses = structuredClone(said)
    delete noUses.edges.e_lead_to_computers.source.inside
    delete noUses.edges.e_swarm_to_computers.source.inside
    const second = run(noUses)
    expect([second.totals.done, second.spans.filter((span) => span.via !== undefined).length, second.stations.n_computers.cost]).toEqual([1000, 0, 0])
    // The calls with none said: Swarm makes none.
    const noCalls = structuredClone(said)
    for (const edge of Object.values(noCalls.edges)) if (edge.source.nodeId === w && readFactory(said).links.get(edge.id)?.role === 'call') delete edge.source.inside
    const third = run(noCalls)
    expect([third.totals.done, moves(third, 'e_swarm_to_llm_gateway'), moves(third, 'e_swarm_to_checkpoint'), units(third, 'e_swarm_to_computers')]).toEqual([1000, 0, 0, 1000])
  })
})

/* ------------------------------------------------------- item 6: ways on, a story through a wrapped line, the order */

describe('ways on (ways.ts): from a shape inside, its own ways on, then its outer ones, then the outer shape’s that say no way out', () => {
  const start = [{ at: { node: 'src' }, when: 0, count: 1 }]
  const hop = (id: string, edge: string, diagram?: string) => ({ id, hops: [diagram ? { edge, diagram } : { edge }], say: '' })
  const base = (): ArchDocument =>
    factoryDoc(
      [...outside(), { id: 'other' }, { id: 'model', takes: 7 }],
      [...outsideLines(), flow('e4', 'w', 'other'), { id: 'k', from: 'w', to: 'model', role: 'call' }, { id: 'k2', from: 'w', to: 'model', role: 'call' }],
      { in: line() },
    )
  /** In at a; b hands on to "other" and calls the model; a calls the model too; failed work comes out of c only. */
  const said = (): ArchDocument => say(say(say(say(say(base(), 'e1', 'target', 'a'), 'e4', 'source', 'b'), 'k', 'source', 'b'), 'k2', 'source', 'a'), 'e3', 'source', 'c')
  const offered = (doc: ArchDocument, steps: ReturnType<typeof hop>[]): string[] => waysOn(readFactory(doc), scenario({ starts: start, steps })).map((way) => `${way.kind} ${way.hop.edge}${way.hop.diagram ? ` in ${way.hop.diagram}` : ''}`)

  it('told work that stands at a shape inside is offered that shape’s outer hand-offs and calls, and not the outer shape’s hand-off that comes out of another shape', () => {
    const graph = readFactory(said())
    const steps = [hop('s1', 'e1'), hop('s2', 'i1', 'in')]
    expect(toldAt(graph, scenario({ starts: start, steps }))).toEqual(['w/b'])
    // b's own hand-off, then the one of the diagram outside that comes out of b, then w's with no way out said, then b's call.
    expect(offered(said(), steps)).toEqual(['next i2 in in', 'next e4', 'next e2', 'next k', 'newWork e1'])
    // At c the hand-off for failed work is c's: it comes first, since it is the first of c's list.
    expect(offered(said(), [...steps, hop('s3', 'i2', 'in')])).toEqual(['next e3', 'next e2', 'newWork e1'])
    // With nothing said the outer shape's hand-offs are all its own, in the order they were drawn, and it makes no call (I2).
    expect(offered(base(), steps)).toEqual(['next i2 in in', 'next e2', 'next e3', 'next e4', 'newWork e1'])
  })

  it('told work that stands at the outer shape is offered the ways on from the shape it went in at, then the outer shape’s hand-offs that say no way out, then the others, and the call of the shape it went in at', () => {
    // I16 a: e1 says it goes in at a, so the step inside from a comes first (a's own hand-off; its row says where it starts).
    expect(offered(said(), [hop('s1', 'e1')])).toEqual(['next i1 in in', 'next e2', 'next e3', 'next e4', 'next k2', 'newWork e1'])
    expect(waysOn(readFactory(said()), scenario({ starts: start, steps: [hop('s1', 'e1')] })).map((way) => way.label)).toEqual(['b, from a', 'out', 'bad, on failed', 'other', 'model, from a, a call', 'w, from src'])
    expect(toldAt(readFactory(said()), scenario({ starts: start, steps: [hop('s1', 'e1')] }))).toEqual(['w'])
    // With nothing said the story stays outside: the first step into the inside is not offered, as before.
    expect(offered(base(), [hop('s1', 'e1')])).toEqual(['next e2', 'next e3', 'next e4', 'newWork e1'])
  })

  it('a call that goes in at a shape inside is served there: that shape’s own calls and the outer ones that come out of it are offered while it is', () => {
    const doc = factoryDoc(
      [src, { id: 'asker', takes: 5 }, { id: 'w', inside: 'in' }, { id: 'model', takes: 7 }, { id: 'out' }],
      [flow('e1', 'src', 'asker'), { id: 'k', from: 'asker', to: 'w', role: 'call' }, { id: 'm', from: 'w', to: 'model', role: 'call' }, flow('e2', 'asker', 'out')],
      { in: { shapes: [{ id: 'a', takes: 10 }, { id: 'b', takes: 20, z: 300 }] as ShapeSpec[], connectors: [] } },
    )
    const steps = [hop('s1', 'e1'), hop('s2', 'k')]
    // With nothing said the call is served at the app's entry, and W makes no call of its own (I2).
    expect(offered(doc, steps)).toEqual(['next e2', 'next k', 'newWork e1'])
    say(say(doc, 'k', 'target', 'b'), 'm', 'source', 'b')
    expect(offered(doc, steps)).toEqual(['next e2', 'next k', 'nested m', 'newWork e1'])
    // And it happens when it is told next.
    const graph = readFactory(doc)
    const next = scenario({ starts: start, steps: [...steps, hop('s3', 'm')] })
    expect(checkScenario(graph, next)).toEqual([])
    expect(simulate(graph, next, { part: 'lead' }).spans.some((span) => span.step === 's3' && span.at === 'm')).toBe(true)
  })

  it('every way offered happens when it is told next', () => {
    const graph = readFactory(said())
    for (const steps of [[hop('s1', 'e1')], [hop('s1', 'e1'), hop('s2', 'i1', 'in')], [hop('s1', 'e1'), hop('s2', 'i1', 'in'), hop('s3', 'i2', 'in')]]) {
      const told = scenario({ starts: start, steps })
      for (const way of waysOn(graph, told)) {
        const next = scenario({ starts: start, steps: [...steps, { id: 'next', hops: [way.hop], say: '' }] })
        expect(checkScenario(graph, next), `${steps.length} steps, then ${way.hop.edge}`).toEqual([])
        const run = simulate(graph, next, { part: 'lead' })
        expect(run.spans.some((span) => span.step === 'next'), `${steps.length} steps, then ${way.hop.edge}`).toBe(true)
        expect(recordFaults(run, graph)).toEqual([])
      }
    }
  })
})

describe('a story through a wrapped line (the wrap brief’s Ticket, Build, Lint, Unit tests, Integration tests, Review)', () => {
  const before = wrapLine()
  const { next, id: w, inner } = wrapped(before, MIDDLE)
  const said = waysSaid(before, next, MIDDLE, w, inner)
  const visits = (run: FactoryRun): string[] => run.spans.filter((span) => span.kind === 'work' && span.via === undefined && span.at !== w).map((span) => span.at.replace(`${w}/`, ''))

  it('a story through the middle four: every step happens, and the lead visits the shapes in the order it did before the wrap', () => {
    const graph = readFactory(said)
    const told = said.factory?.scenarios[0] as Scenario
    expect(graph.links.get('e1')?.toInside).toBe(`${w}/build`)
    expect(graph.links.get('e5')?.fromInside).toBe(`${w}/integration`)
    expect(checkScenario(graph, told)).toEqual([])
    const was = simulate(readFactory(before), before.factory?.scenarios[0] as Scenario, { part: 'lead' })
    const now = simulate(graph, told, { part: 'lead' })
    expect(now.spans.filter((span) => span.kind === 'move').map((span) => span.step)).toEqual(['s1', 's2', 's3', 's4', 's5'])
    expect(visits(now)).toEqual(visits(was))
    expect(visits(now)).toEqual(['ticket', 'build', 'lint', 'unit', 'integration', 'review'])
    expect([now.ended, now.totals.done]).toEqual([was.ended, was.totals.done])
    expect(now.marks.filter((mark) => mark.kind === 'problem')).toEqual([])
    expect(recordFaults(now, graph)).toEqual([])
  })

  it('a story that stays outside (in, then out by the connector that comes out of the last shape) lets the inside run from the way in and goes on from the outer shape (T7)', () => {
    const graph = readFactory(said)
    const all = said.factory?.scenarios[0] as Scenario
    const told: Scenario = { ...all, steps: [all.steps[0], all.steps[4]] }
    expect(checkScenario(graph, told)).toEqual([])
    const lead = simulate(graph, told, { part: 'lead' })
    // The four inside are visited by themselves, under the step that brought the work to the outer shape; the step out is the story's.
    expect(visits(lead)).toEqual(['ticket', 'build', 'lint', 'unit', 'integration', 'review'])
    expect(lead.spans.filter((span) => span.kind === 'move').map((span) => `${span.at} ${span.step}`)).toEqual(['e1 s1', `${w}/e2 s1`, `${w}/e3 s1`, `${w}/e4 s1`, 'e5 s5'])
    expect(toldAt(graph, told, 1)).toEqual([w])
    // The ways on from the outer shape: first the step inside from the shape the work went in at (Build to Lint, the
    // wrap's own second step), then the way out. Before the wrap the first way on after step 1 was that hand-off too.
    expect(waysOn(graph, told, 1).map((way) => `${way.kind} ${way.hop.edge}${way.hop.diagram ? ` in ${way.hop.diagram}` : ''} "${way.label}"`)).toEqual([`next e2 in ${inner} "Lint, from Build"`, 'next e5 "Review"', 'newWork e1 "Step, from Ticket"'])
  })

  it('the hop of every step of the story is among the ways offered before it, as before the wrap', () => {
    const among = (doc: ArchDocument): boolean[] => {
      const graph = readFactory(doc)
      const told = doc.factory?.scenarios[0] as Scenario
      return told.steps.map((step, index) => waysOn(graph, told, index).some((way) => way.hop.edge === step.hops[0].edge && (way.hop.diagram ?? null) === (step.hops[0].diagram ?? null)))
    }
    expect(among(before)).toEqual([true, true, true, true, true])
    expect(among(said)).toEqual([true, true, true, true, true])
  })
})

describe('I11, the order: a shape’s hand-offs are its own and then the outer ones, so the first of two of equal standing can be another after a wrap', () => {
  // b has two hand-offs that ask for nothing: one to z, which stays outside, and one to c, which goes inside with b.
  const drawings = (crossingFirst: boolean, sends?: 'all'): { flat: ArchDocument; wrappedSaid: ArchDocument } => {
    const b: ShapeSpec = { id: 'b', takes: 20, ...(sends ? { sends } : {}) }
    const c: ShapeSpec = { id: 'c', takes: 30 }
    const toC = flow('i', 'b', 'c')
    const flat = factoryDoc([src, b, c, { id: 'z', takes: 5 }, { id: 'end' }], [flow('e1', 'src', 'b'), ...(crossingFirst ? [flow('x', 'b', 'z'), toC] : [toC, flow('x', 'b', 'z')]), flow('e2', 'c', 'end')])
    const wrappedSaid = factoryDoc([src, { id: 'w', inside: 'in' }, { id: 'z', takes: 5 }, { id: 'end' }], [flow('e1', 'src', 'w'), flow('x', 'w', 'z'), flow('e2', 'w', 'end')], { in: { shapes: [b, c], connectors: [toC] } })
    return { flat, wrappedSaid: say(say(say(wrappedSaid, 'e1', 'target', 'b'), 'x', 'source', 'b'), 'e2', 'source', 'c') }
  }
  const ends = (doc: ArchDocument, item = 0): string => story(simulate(readFactory(doc), scenario()), item).split(' > ').slice(-1)[0]

  it('the hand-off that stays inside drawn first: a single piece of work takes the same way before and after', () => {
    const { flat, wrappedSaid } = drawings(false)
    expect([ends(flat), ends(wrappedSaid)]).toEqual(['work end 50 done', 'work end 50 done'])
  })

  it('the hand-off that crosses drawn first: before the wrap the work takes it; with the ways said it takes the one inside, which is now the first', () => {
    const { flat, wrappedSaid } = drawings(true)
    expect([ends(flat), ends(wrappedSaid)]).toEqual(['work z 20-25 done', 'work end 50 done'])
  })

  it('a shape that sends to all: every way gets its part either way; which is the work and which the copy follows the order', () => {
    const { flat, wrappedSaid } = drawings(true, 'all')
    // Before: the work itself crosses and the copy goes on to c. With the ways said: the work goes on inside and the copy crosses.
    expect([ends(flat, 0), ends(flat, 1)]).toEqual(['work z 20-25 done', 'work end 50 done'])
    expect([ends(wrappedSaid, 0), ends(wrappedSaid, 1)]).toEqual(['work end 50 done', 'work z 20-25 done'])
    const same = drawings(false, 'all')
    expect([ends(same.flat, 0), ends(same.flat, 1)]).toEqual([ends(same.wrappedSaid, 0), ends(same.wrappedSaid, 1)])
  })
})

/* ------------------------------------------------------- what is found wrong: I18 c, and I18 b and d on shipped drawings */

describe('I18 c: a hand-off that says a way out is read against the shape it comes out of', () => {
  const found = (doc: ArchDocument, code: string): string[] =>
    readFactory(doc)
      .problems.filter((problem) => problem.code === code)
      .map((problem) => `${'edge' in problem.at ? problem.at.edge : ''}: ${problem.say}`)

  it('"Never ends that way" is said where the shape it comes out of never gives the outcome, and not of the outer shape', () => {
    // c can fail; a and b cannot.
    const base = (): ArchDocument => factoryDoc(outside(), outsideLines(), { in: line({ c: { outcomes: { passed: 0.8, failed: 0.2 } } }) })
    // With nothing said the outer shape can come out with anything: nothing is said, as before.
    expect(found(base(), 'outcomeNeverGiven')).toEqual([])
    expect(found(say(base(), 'e3', 'source', 'c'), 'outcomeNeverGiven')).toEqual([])
    expect(found(say(base(), 'e3', 'source', 'b'), 'outcomeNeverGiven')).toEqual(['e3: This connector waits for the outcome "failed", which b never gives. Add that outcome to the shape, or change what the connector asks for.'])
  })

  it('the answer of a call that comes out of a shape inside is that shape’s outcome (I13), so a hand-off of it that asks for the answer is given', () => {
    const base = (): ArchDocument =>
      factoryDoc(
        [...outside(), { id: 'model', takes: 7, outcomes: { ok: 0.9, refused: 0.1 } }],
        [...outsideLines(), { id: 'k', from: 'w', to: 'model', role: 'call' }, flow('e5', 'w', 'bad', { on: 'refused' })],
        { in: line() },
      )
    // b makes no call: it never ends as "refused".
    expect(found(say(base(), 'e5', 'source', 'b'), 'outcomeNeverGiven').map((row) => row.split(':')[0])).toEqual(['e5'])
    // The call comes out of b: b's visit can end with the model's answer.
    expect(found(say(say(base(), 'e5', 'source', 'b'), 'k', 'source', 'b'), 'outcomeNeverGiven')).toEqual([])
  })

  it('"Never short" is said of the shape a use goes in at, not of the outer shape', () => {
    const lender = { shapes: [{ id: 'gpu', workers: 1, takes: 3 }, { id: 'desk', takes: 1 }] as ShapeSpec[], connectors: [flow('i1', 'desk', 'gpu')] }
    const base = (): ArchDocument => factoryDoc([src, { id: 'agent', takes: 10 }, { id: 'w', inside: 'in' }], [flow('e1', 'src', 'agent'), { id: 'u', from: 'agent', to: 'w', role: 'uses' }], { in: lender })
    expect(found(base(), 'usesWithoutUnits')).toEqual(['u: w is used, but it has no limit, so it is never short. Say how many of it there are at once, or make the connector a relation.'])
    expect(found(say(base(), 'u', 'target', 'gpu'), 'usesWithoutUnits')).toEqual([])
    expect(found(say(base(), 'u', 'target', 'desk'), 'usesWithoutUnits')).toEqual(['u: desk is used, but it has no limit, so it is never short. Say how many of it there are at once, or make the connector a relation.'])
  })
})

describe('I18 b on "AI software factory": the one connector for failed work out of CI pipeline', () => {
  const sample = (): ArchDocument => loadSample('ai-software-factory') as ArchDocument
  const rows = (doc: ArchDocument): string[] => readFactory(doc).problems.map((problem) => `${problem.code} ${'node' in problem.at ? problem.at.node : 'edge' in problem.at ? problem.at.edge : ''}: ${problem.say}`)
  const figures = (doc: ArchDocument): unknown[] => {
    const graph = readFactory(doc)
    return (doc.factory?.scenarios ?? []).map((one) => {
      const run = simulate(graph, one)
      return [one.id, run.totals, run.ended, run.stopped, run.items.length, run.stations.n_coding_agent, run.stations.n_unit_tests]
    })
  }

  it('"Comes out of Lint" gains the row that names the connector spoken for, and the row that Lint never fails (I18 c)', () => {
    const before = rows(sample())
    const said = rows(say(sample(), 'e_ci_pipeline_to_coding_agent', 'source', 'n_inside_ci_lint'))
    expect(said.filter((row) => !before.includes(row))).toEqual([
      'badEndsHere n_ci_pipeline: Work that ends as "failed" at Failed build has no way on from CI pipeline: its connector to Coding agent comes out of Lint only. Draw a hand-off for that outcome, or say nothing on that connector.',
      'outcomeNeverGiven e_ci_pipeline_to_coding_agent: This connector waits for the outcome "failed", which Lint never gives. Add that outcome to the shape, or change what the connector asks for.',
    ])
    expect(before.filter((row) => !said.includes(row))).toEqual([])
  })

  it('"Comes out of Failed build" gains nothing, and the run is, to the number, the run with nothing said', () => {
    const said = say(sample(), 'e_ci_pipeline_to_coding_agent', 'source', 'n_inside_ci_failed_build')
    expect(readFactory(said).links.get('e_ci_pipeline_to_coding_agent')?.fromInside).toBe('n_ci_pipeline/n_inside_ci_failed_build')
    expect(rows(said)).toEqual(rows(sample()))
    expect(figures(said)).toEqual(figures(sample()))
  })
})

describe('I18 d on the reference: Reconcile and Explain exceptions wrapped', () => {
  it('with the ways said no "Goes round for ever" is gained: Explain exceptions, inside, has its number of laps; with nothing said it is', () => {
    const before = agentPlatform('classic')
    const ids = ['Reconcile', 'Explain exceptions'].map((label) => (Object.values(before.nodes).find((node) => node.label.replace(/\s+/g, ' ').trim() === label) as { id: ID }).id)
    const { next, id: w, inner } = wrapped(before, ids)
    const said = waysSaid(before, next, ids, w, inner)
    expect(readFactory(before).problems).toEqual([])
    expect(readFactory(said).links.get('e_gate_to_explain')?.toInside).toBe(`${w}/n_explain`)
    expect(readFactory(said).problems).toEqual([])
    const plain = structuredClone(said)
    for (const edge of Object.values(plain.edges)) {
      delete edge.source.inside
      delete edge.target.inside
    }
    expect(readFactory(plain).problems.map((problem) => `${problem.code} ${'node' in problem.at ? problem.at.node : ''}`)).toEqual([`loopWithoutLimit ${w}`])
  })
})

describe('I16 c through a waiting place inside: the place it got at the shape outside is given back when the story takes the work elsewhere', () => {
  const inner = { shapes: [{ id: 'a', takes: 10 }, { id: 'inbox', role: 'wait' }] as ShapeSpec[], connectors: [flow('i1', 'a', 'inbox')] }
  const drawn = (): ArchDocument =>
    say(
      factoryDoc(
        [src, { id: 'w', inside: 'in' }, { id: 'desk', workers: 1, takes: 100 }, { id: 'other', takes: 5 }, { id: 'src2', role: 'source', by: 'system' }],
        [flow('e1', 'src', 'w'), flow('e2', 'w', 'desk'), flow('e4', 'w', 'other'), flow('e5', 'src2', 'desk')],
        { in: inner },
      ),
      'e2',
      'source',
      'inbox',
    )
  const starts = [
    { at: { node: 'src' }, when: 0, count: 1 },
    { at: { node: 'src2' }, when: 20, count: 1 },
  ]

  it('the inside runs by itself, the waiting place gets the desk’s one place, and the story’s step from the outer shape is the one travelled', () => {
    const graph = readFactory(drawn())
    const told = scenario({ starts, steps: [{ id: 's1', hops: [{ edge: 'e1' }], say: '' }, { id: 's2', hops: [{ edge: 'e4' }], say: '' }] })
    expect(checkScenario(graph, told)).toEqual([])
    const run = simulate(graph, told)
    expect(story(run, 0)).toBe('work src 0 > move e1 0 > work w 0-10 done > work w/a 0-10 done > move w/i1 10 > move e4 10 > work other 10-15 done')
    // The desk is free: the piece that comes to it at 20 s is worked on at once.
    expect(story(run, 1)).toBe('work src2 20 > move e5 20 > work desk 20-120 done')
    expect(recordFaults(run, graph)).toEqual([])
  })

  it('with nothing told the work takes the desk, and the piece that comes after waits for it', () => {
    const graph = readFactory(drawn())
    const run = simulate(graph, scenario({ starts }))
    expect(story(run, 0)).toBe('work src 0 > move e1 0 > work w 0-10 done > work w/a 0-10 done > move w/i1 10 > move e2 10 > work desk 10-110 done')
    expect(story(run, 1)).toBe('work src2 20 > move e5 20 > wait desk 20-110 > work desk 110-210 done')
  })
})

describe('ways on, on the reference with Lead agent, Task board and Swarm wrapped', () => {
  const before = agentPlatform('classic')
  const ids = ['Lead agent', 'Task board', 'Swarm'].map((label) => (Object.values(before.nodes).find((node) => node.label === label) as { id: ID }).id)
  const { next, id: w, inner } = wrapped(before, ids)
  const said = waysSaid(before, next, ids, w, inner)
  /** The steps of one hop of every story whose hop is not among the ways offered before it. */
  const notOffered = (doc: ArchDocument): string[] => {
    const graph = readFactory(doc)
    const out: string[] = []
    for (const one of doc.factory?.scenarios ?? []) {
      one.steps.forEach((step, index) => {
        if (step.hops.length !== 1 || step.hops[0].back) return
        const hop = step.hops[0]
        if (!waysOn(graph, one, index).some((way) => way.hop.edge === hop.edge && (way.hop.diagram ?? null) === (hop.diagram ?? null))) out.push(`${one.id} ${step.id}`)
      })
    }
    return out
  }

  it('the hop of every step of every story is among the ways offered before it, as before the wrap; with nothing said many are not', () => {
    expect(notOffered(before)).toEqual([])
    expect(notOffered(said)).toEqual([])
    const plain = structuredClone(said)
    for (const edge of Object.values(plain.edges)) {
      delete edge.source.inside
      delete edge.target.inside
    }
    expect(notOffered(plain).length).toBeGreaterThan(5)
  })

  it('told work that a step took a call from at a shape inside stands at that shape, and its own hand-off inside is offered', () => {
    const graph = readFactory(said)
    const approval = said.factory?.scenarios.find((one) => one.id === 's_approval') as Scenario
    // After Lead agent's calls and hand-offs of the diagram outside, the lead is at Lead agent, not at the new shape.
    const at = approval.steps.findIndex((step) => step.hops.some((hop) => hop.edge === 'e_lead_to_task_board'))
    expect(at).toBeGreaterThan(0)
    expect(toldAt(graph, approval, at)).toContain(`${w}/n_lead`)
    expect(waysOn(graph, approval, at).map((way) => `${way.hop.edge}${way.hop.diagram ? ` in ${way.hop.diagram}` : ''}`)).toContain(`e_lead_to_task_board in ${inner}`)
  })
})
