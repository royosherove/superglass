import { describe, expect, it } from 'vitest'
import type { ArchDocument, ID } from '../../model/types'
import { loadSample, SAMPLES } from '../../samples'
import { agentPlatform } from '../../samples/factory/agentPlatform'
import { wrapped } from '../../ui/wrap/fixtures'
import { readFactory } from '../engine/graph'
import { simulate } from '../engine/simulate'
import { factoryDoc, scenario } from '../engine/testkit'
import type { ConnectorSpec, ShapeSpec } from '../engine/testkit'
import { adviseFactory } from './advice'
import { couldTakeFirst, leavesAsOnePart, startsInsideHoldsNothing, wayInNotSaid } from './insideEnds'
import { startsOf } from './read'

/**
 * The three ideas about ways in and out of a diagram inside a shape ("doors"): "Starts
 * inside, holds nothing", "Way in not said" and "Leaves as one part". No shipped drawing gains any of them.
 */

const flow = (id: string, from: string, to: string, more: Partial<ConnectorSpec> = {}): ConnectorSpec => ({ id, from, to, ...more })
const src: ShapeSpec = { id: 'src', role: 'source', by: 'system' }
const say = (doc: ArchDocument, edge: ID, end: 'source' | 'target', inside: ID): ArchDocument => {
  doc.edges[edge][end].inside = inside
  return doc
}
const ideas = (doc: ArchDocument): string[] =>
  adviseFactory(doc, readFactory(doc))
    .filter((finding) => finding.code === 'startsInsideHoldsNothing' || finding.code === 'wayInNotSaid' || finding.code === 'leavesAsOnePart')
    .map((finding) => `${finding.level} ${finding.title}: ${finding.say}`)

describe('no shipped drawing gains an idea about ways in and out', () => {
  it('none of the three rules sees anything in any shipped drawing', () => {
    for (const sample of SAMPLES) {
      const doc = loadSample(sample.id) as ArchDocument
      const graph = readFactory(doc)
      expect(startsInsideHoldsNothing(doc, graph), sample.id).toEqual([])
      expect(wayInNotSaid(doc, graph), sample.id).toEqual([])
      expect(leavesAsOnePart(doc, graph), sample.id).toEqual([])
    }
  })
})

describe('"Starts inside, holds nothing"', () => {
  const inner = { shapes: [{ id: 'a', takes: 10 }, { id: 'b', takes: 20 }] as ShapeSpec[], connectors: [flow('i1', 'a', 'b')] }
  const base = (): ArchDocument => {
    const doc = factoryDoc(
      [src, { id: 'w', inside: 'in' }, { id: 'out' }, { id: 'pool', workers: 1, takes: 5 }, { id: 'model', takes: 7 }],
      [flow('e1', 'src', 'w'), flow('e2', 'w', 'out'), { id: 'u', from: 'w', to: 'pool', role: 'uses' }, { id: 'k', from: 'w', to: 'model', role: 'call' }],
      { in: inner },
    )
    const scenarios = [
      scenario({ id: 'inside', name: 'Starts at b', starts: [{ at: { node: 'b', diagram: 'in' }, when: 0, count: 1 }] }),
      scenario({ id: 'outside', name: 'Starts at the trigger', starts: [{ at: { node: 'src' }, when: 0, count: 1 }] }),
    ]
    doc.factory = { kinds: [], office: { from: 9, to: 17, weekends: false }, kept: [], ...doc.factory, scenarios }
    return doc
  }

  it('is said once for the shape and the scenario that starts inside it, names what is not held, and lights the connectors', () => {
    const doc = base()
    expect(ideas(doc)).toEqual(['hint Starts inside, holds nothing: “Starts at b” starts its work inside w, so w holds no pool for it and makes none of its calls: say on those connectors which shape inside they come out of.'])
    const finding = adviseFactory(doc, readFactory(doc)).find((one) => one.code === 'startsInsideHoldsNothing')
    expect(finding?.at).toEqual({ node: 'w' })
    expect(finding?.involves).toEqual({ nodes: ['w'], edges: ['u', 'k'] })
    expect(finding?.id).toBe('startsInsideHoldsNothing:w:inside')
  })

  it('says only what is so: the use alone, the call alone; and nothing once both say which shape they come out of', () => {
    expect(ideas(say(base(), 'k', 'source', 'b'))).toEqual(['hint Starts inside, holds nothing: “Starts at b” starts its work inside w, so w holds no pool for it: say on that connector which shape inside it comes out of.'])
    expect(ideas(say(base(), 'u', 'source', 'b'))).toEqual(['hint Starts inside, holds nothing: “Starts at b” starts its work inside w, so w makes none of its calls for it: say on that connector which shape inside it comes out of.'])
    expect(ideas(say(say(base(), 'u', 'source', 'b'), 'k', 'source', 'a'))).toEqual([])
  })

  it('on the reference with Lead agent, Task board and Swarm wrapped: nothing as the wrap writes it; with the two uses not said, once for each scenario that starts inside', () => {
    const before = agentPlatform('classic')
    const ids = ['Lead agent', 'Task board', 'Swarm'].map((label) => (Object.values(before.nodes).find((node) => node.label === label) as { id: ID }).id)
    const { next } = wrapped(before, ids)
    // Whatever the wrap writes, the ways are said here by hand on the two uses, and then taken off.
    const said = structuredClone(next)
    said.edges.e_lead_to_computers.source.inside = 'n_lead'
    if (said.edges.e_swarm_to_computers) said.edges.e_swarm_to_computers.source.inside = 'n_swarm'
    const unsaid = structuredClone(said)
    delete unsaid.edges.e_lead_to_computers.source.inside
    if (unsaid.edges.e_swarm_to_computers) delete unsaid.edges.e_swarm_to_computers.source.inside
    const rows = startsInsideHoldsNothing(unsaid, readFactory(unsaid))
    expect(rows.length).toBeGreaterThan(0)
    for (const row of rows) expect(row.say).toMatch(/^“.+” starts its work inside Step, so Step holds no Cloud computers for it/)
    if (Object.values(said.edges).every((edge) => edge.source.nodeId !== 'w' || edge.source.inside !== undefined || readFactory(said).links.get(edge.id)?.role === 'link' || readFactory(said).links.get(edge.id)?.role === 'flow')) {
      expect(startsInsideHoldsNothing(said, readFactory(said))).toEqual([])
    }
  })
})

describe('"Way in not said"', () => {
  // Two shapes inside that nothing hands work to, and none starts work: the app goes in at the first.
  const inner = { shapes: [{ id: 'a', takes: 10 }, { id: 'b', takes: 20, z: 300 }, { id: 'c', takes: 5, x: 300 }] as ShapeSpec[], connectors: [flow('i1', 'a', 'c'), flow('i2', 'b', 'c')] }
  const base = (): ArchDocument => factoryDoc([src, { id: 'w', inside: 'in' }, { id: 'out' }], [flow('e1', 'src', 'w'), flow('e2', 'w', 'out')], { in: inner })

  it('is said where the app chose among two or more shapes, and not once the connector says where it goes in', () => {
    const graph = readFactory(base())
    expect(couldTakeFirst(graph, graph.stations.get('w')!).map((station) => station.id)).toEqual(['w/a', 'w/b'])
    expect(ideas(base())).toEqual(['hint Way in not said: Work that comes to w goes in at a, which the app chose among 2 shapes inside it: say on the connector where it goes in, and it stays so.'])
    expect(ideas(say(base(), 'e1', 'target', 'b'))).toEqual([])
  })

  it('is not said where one shape could take the work first, nor where a shape inside starts work', () => {
    const line = { shapes: [{ id: 'a', takes: 10 }, { id: 'b', takes: 20 }] as ShapeSpec[], connectors: [flow('i1', 'a', 'b')] }
    expect(ideas(factoryDoc([src, { id: 'w', inside: 'in' }], [flow('e1', 'src', 'w')], { in: line }))).toEqual([])
    const withTrigger = { shapes: [{ id: 't', role: 'source', by: 'system' }, { id: 'a', takes: 10 }, { id: 'b', takes: 20, z: 300 }] as ShapeSpec[], connectors: [flow('i1', 't', 'a')] }
    expect(ideas(factoryDoc([src, { id: 'w', inside: 'in' }], [flow('e1', 'src', 'w')], { in: withTrigger }))).toEqual([])
  })

  it('is one row for a diagram that two shapes open', () => {
    const doc = factoryDoc([src, { id: 'w', inside: 'in' }, { id: 'w2', inside: 'in' }], [flow('e1', 'src', 'w'), flow('e2', 'w', 'w2')], { in: inner })
    expect(ideas(doc)).toHaveLength(1)
  })
})

describe('"Leaves as one part"', () => {
  // Inside: a, then b, which sends a copy each way, to c and to d; outside: where c's work leaves to.
  const split = (more: ShapeSpec[] = [], lines: ConnectorSpec[] = []) => ({
    shapes: [{ id: 'a', takes: 10 }, { id: 'b', takes: 20, sends: 'all' }, { id: 'c', takes: 30 }, { id: 'd', takes: 5, z: 300 }, ...more] as ShapeSpec[],
    connectors: [flow('i1', 'a', 'b'), flow('i2', 'b', 'c'), flow('i3', 'b', 'd'), ...lines],
  })
  const base = (inner = split()): ArchDocument => factoryDoc([src, { id: 'w', inside: 'in' }, { id: 'out' }], [flow('e1', 'src', 'w'), flow('e2', 'w', 'out')], { in: inner })

  it('is said where a way out comes out of a shape that one of the parts of a split inside reaches, at the outer shape, with the connector', () => {
    expect(ideas(base())).toEqual([])
    const doc = say(base(), 'e2', 'source', 'c')
    expect(ideas(doc)).toEqual(['hint Leaves as one part: c works on one of 2 parts: what leaves here leaves alone, and the other parts go on.'])
    const finding = adviseFactory(doc, readFactory(doc)).find((one) => one.code === 'leavesAsOnePart')
    expect([finding?.at, finding?.involves, finding?.id]).toEqual([{ node: 'w' }, { nodes: ['w'], edges: ['e2'] }, 'leavesAsOnePart:w/c'])
  })

  it('is not said of the shape that splits, of a shape that waits for every part, nor of a shape after one', () => {
    // Out of b itself: b is the split, and the copy that leaves is a part by the drawing's own word.
    expect(ideas(say(base(), 'e2', 'source', 'b'))).toEqual([])
    const joined = split(
      [{ id: 'g', takes: 1, joins: true, x: 600 }, { id: 'h', takes: 1, x: 900 }],
      [flow('i4', 'c', 'g'), flow('i5', 'd', 'g'), flow('i6', 'g', 'h')],
    )
    expect(ideas(say(base(joined), 'e2', 'source', 'g'))).toEqual([])
    expect(ideas(say(base(joined), 'e2', 'source', 'h'))).toEqual([])
    // Before the parts are joined it is said, as above.
    expect(ideas(say(base(joined), 'e2', 'source', 'd'))).toEqual(['hint Leaves as one part: d works on one of 2 parts: what leaves here leaves alone, and the other parts go on.'])
  })
})

describe('Build’s rows for a way out (I18 b and c): what the engine found, in words that name the connector and the shape inside', () => {
  /** Inside W a line a, b, c where c always fails; failed work leaves W by e3. */
  const base = (): ArchDocument =>
    factoryDoc([src, { id: 'w', inside: 'in' }, { id: 'out' }, { id: 'bad' }], [flow('e1', 'src', 'w'), flow('e2', 'w', 'out'), flow('e3', 'w', 'bad', { on: 'failed' })], {
      in: { shapes: [{ id: 'a', takes: 10 }, { id: 'b', takes: 20 }, { id: 'c', takes: 30, outcomes: { failed: 1 } }] as ShapeSpec[], connectors: [flow('i1', 'a', 'b'), flow('i2', 'b', 'c')] },
    })
  const rows = (doc: ArchDocument) => adviseFactory(doc, readFactory(doc)).map((finding) => ({ title: finding.title, say: finding.say, lights: finding.involves, fixes: finding.fixes.map((fix) => fix.label) }))

  it('"No way on" names the connector that is spoken for, lights it, and offers to say nothing on it instead of a second connector', () => {
    expect(rows(base())).toEqual([])
    const doc = say(base(), 'e3', 'source', 'b')
    const row = rows(doc).find((one) => one.title === 'No way on')
    expect(row).toEqual({
      title: 'No way on',
      say: 'Work that ends as "failed" at c has no way on from w: its connector to bad comes out of b only. Draw a hand-off for that outcome, or say nothing on that connector.',
      lights: { nodes: ['w'], edges: ['e3'] },
      fixes: ['Say nothing on that connector', 'Send it to a person', 'Let it end there'],
    })
    // The fix takes the way out off the connector: the row is gone, and so is the row that b never fails.
    const fix = adviseFactory(doc, readFactory(doc)).find((one) => one.title === 'No way on')?.fixes[0]
    expect(fix?.say).toBe('The connector to bad takes failed work from any shape inside w now.')
    expect(fix?.apply(doc)).toEqual({ nodes: [], edges: ['e3'] })
    expect('inside' in doc.edges.e3.source).toBe(false)
    expect(rows(doc)).toEqual([])
  })

  it('"Never ends that way" names the shape the hand-off comes out of, not the outer shape', () => {
    const doc = say(base(), 'e3', 'source', 'b')
    expect(rows(doc).filter((one) => one.title === 'Never ends that way').map((one) => one.say)).toEqual(['The connector to bad waits for failed, but b never ends that way.'])
    // With nothing said, and where it comes out of the shape that fails, nothing is found.
    expect(rows(say(base(), 'e3', 'source', 'c'))).toEqual([])
  })

  it('on "AI software factory", "Comes out of Lint" on the one connector for failed work: the two rows agree, and no fix draws a second connector to Coding agent', () => {
    const doc = loadSample('ai-software-factory') as ArchDocument
    const before = rows(doc).map((one) => one.title)
    doc.edges.e_ci_pipeline_to_coding_agent.source.inside = 'n_inside_ci_lint'
    const gained = rows(doc).filter((one) => one.title === 'No way on' || one.title === 'Never ends that way')
    expect(before.filter((title) => title === 'No way on' || title === 'Never ends that way')).toEqual([])
    expect(gained.map((one) => one.say)).toEqual([
      'Work that ends as "failed" at Failed build has no way on from CI pipeline: its connector to Coding agent comes out of Lint only. Draw a hand-off for that outcome, or say nothing on that connector.',
      'The connector to Coding agent waits for failed, but Lint never ends that way.',
    ])
    expect(gained[0].fixes[0]).toBe('Say nothing on that connector')
    expect(gained[0].fixes.some((label) => label.startsWith('Send failed work back'))).toBe(false)
    expect(gained[0].lights.edges).toEqual(['e_ci_pipeline_to_coding_agent'])
  })

  /** Applies one fix of the row "No way on" and says what it drew: each new connector as "from -> to on outcome", with the way out it says. */
  const press = (doc: ArchDocument, id: string) => {
    const fix = adviseFactory(doc, readFactory(doc)).find((one) => one.code === 'badEndsHere')?.fixes.find((one) => one.id === id)
    const before = new Set(Object.keys(doc.edges))
    const done = fix?.apply(doc)
    const name = (node: ID): string => doc.nodes[node]?.label || node
    const drawn = Object.values(doc.edges)
      .filter((edge) => !before.has(edge.id))
      .map((edge) => `${name(edge.source.nodeId)} -> ${name(edge.target.nodeId)} on ${edge.factory?.on || 'any'}${edge.source.inside === undefined ? '' : `, out of ${edge.source.inside}`}`)
    return { shapes: done?.nodes.length, drawn, again: fix?.apply(doc), left: rows(doc).filter((one) => one.title === 'No way on').map((one) => one.say) }
  }

  it('the fixes of that row that draw a hand-off draw it, beside the connector that is spoken for: the row asks for one', () => {
    // "Send it to a person": a new person, and a hand-off for failed work from W that says no way out. What fails at
    // c takes it; pressed again from the same list it adds nothing.
    const doc = say(base(), 'e3', 'source', 'b')
    const sent = press(doc, 'toPerson')
    expect(sent).toEqual({ shapes: 1, drawn: ['w -> Human in the loop on failed'], again: { nodes: [], edges: [] }, left: [] })
    // The connector that was spoken for still says where it comes out of, and the work that failed at c goes to the person.
    expect(doc.edges.e3.source.inside).toBe('b')
    const person = Object.values(doc.nodes).find((node) => node.label === 'Human in the loop')
    expect(simulate(readFactory(doc), scenario()).spans.filter((span) => span.kind === 'work' && span.at === person?.id).length).toBe(1)
    // With nothing said on the connector the row is the plain one and the fix is the same.
    const plain = base()
    delete plain.edges.e3
    expect(press(plain, 'toPerson').drawn).toEqual(['w -> Human in the loop on failed'])
  })

  it('on "AI software factory" with "Comes out of Lint": "Send it to a person: Developer" and "Add a CI fixer, 3 laps" each draw the hand-off for failed work out of CI pipeline', () => {
    const lint = (): ArchDocument => {
      const doc = loadSample('ai-software-factory') as ArchDocument
      doc.edges.e_ci_pipeline_to_coding_agent.source.inside = 'n_inside_ci_lint'
      return doc
    }
    expect(press(lint(), 'toPerson')).toEqual({ shapes: 0, drawn: ['CI pipeline -> Developer on failed'], again: { nodes: [], edges: [] }, left: [] })
    expect(press(lint(), 'ciFixer')).toEqual({
      shapes: 1,
      drawn: ['CI pipeline -> CI fixer on failed', 'CI fixer -> CI pipeline on any', 'CI fixer -> Developer on gaveUp'],
      again: { nodes: [], edges: [] },
      left: [],
    })
    // Once the connector says nothing it is the hand-off for failed work, and neither fix draws a second one.
    const said = lint()
    const fixes = adviseFactory(said, readFactory(said)).find((one) => one.code === 'badEndsHere')?.fixes ?? []
    delete said.edges.e_ci_pipeline_to_coding_agent.source.inside
    expect(fixes.filter((fix) => fix.id === 'toPerson' || fix.id === 'ciFixer').map((fix) => fix.apply(said))).toEqual([
      { nodes: [], edges: [] },
      { nodes: [], edges: [] },
    ])
  })
})

describe('"Goes round for ever" where the loop leaves the diagram inside and comes back into it: the row lights what the engine lit', () => {
  /** Check sends failed work back to W; Build and Tidy stand inside W; no number of laps anywhere. */
  const base = (): ArchDocument =>
    factoryDoc(
      [src, { id: 'w', inside: 'in' }, { id: 'check', takes: 5, outcomes: { failed: 1 } }, { id: 'end' }],
      [flow('e1', 'src', 'w'), flow('e2', 'w', 'check'), flow('e3', 'check', 'end'), flow('back', 'check', 'w', { on: 'failed' })],
      { in: { shapes: [{ id: 'build', takes: 10 }, { id: 'tidy', takes: 5 }] as ShapeSpec[], connectors: [flow('i1', 'build', 'tidy')] } },
    )
  const loops = (doc: ArchDocument) => adviseFactory(doc, readFactory(doc)).filter((finding) => finding.code === 'loopWithoutLimit').map((finding) => ({ say: finding.say, at: finding.at, lights: finding.involves }))

  it('with nothing said the loop is the outer diagram’s, as before; with the ways said it is said of the shape inside and lights the way round inside', () => {
    expect(loops(base())).toEqual([{ say: 'Work can go round w and check for ever.', at: { node: 'w' }, lights: { nodes: ['w', 'check'], edges: ['e2', 'back'] } }])
    const said = say(say(say(base(), 'e1', 'target', 'build'), 'back', 'target', 'build'), 'e2', 'source', 'tidy')
    expect(loops(said)).toEqual([{ say: 'Work can go round build for ever.', at: { node: 'build', diagram: 'in' }, lights: { nodes: ['build', 'tidy'], edges: ['i1'] } }])
    // In with nothing said, out by a connector that says where from: the same row.
    expect(loops(say(base(), 'e2', 'source', 'tidy'))).toEqual([{ say: 'Work can go round build for ever.', at: { node: 'build', diagram: 'in' }, lights: { nodes: ['build', 'tidy'], edges: ['i1'] } }])
  })
})

describe('where work from outside comes in (the dock’s line and the lens that reads the starts): the shapes the ways in say', () => {
  const inner = { shapes: [{ id: 'a', takes: 10 }, { id: 'b', takes: 20, z: 300 }, { id: 'c', takes: 5, x: 300 }] as ShapeSpec[], connectors: [flow('i1', 'a', 'c'), flow('i2', 'b', 'c')] }
  const base = (): ArchDocument => factoryDoc([src, { id: 'other', role: 'source', by: 'system' }, { id: 'w', inside: 'in' }, { id: 'out' }], [flow('e1', 'src', 'w'), flow('e5', 'other', 'w'), flow('e3', 'w', 'out')], { in: inner })
  const comesIn = (doc: ArchDocument): string[] => startsOf(readFactory(doc), 'w').map((station) => station.id)

  it('names the app’s entry with nothing said, the entry and the shape said where one connector says it, and the shape said alone where every connector does', () => {
    expect(comesIn(base())).toEqual(['w/a'])
    expect(comesIn(say(base(), 'e1', 'target', 'b'))).toEqual(['w/a', 'w/b'])
    expect(comesIn(say(say(base(), 'e1', 'target', 'b'), 'e5', 'target', 'b'))).toEqual(['w/b'])
    // A way that does not hold is read as nothing said.
    expect(comesIn(say(say(base(), 'e1', 'target', 'gone'), 'e5', 'target', 'b'))).toEqual(['w/a', 'w/b'])
  })

  it('names the entry too where work starts at the shape itself, though the one hand-off that arrives says another shape', () => {
    // Nothing starts work, so W stands in as the start; Check sends failed work back to W, in at b.
    const loop = (): ArchDocument => factoryDoc([{ id: 'w', inside: 'in' }, { id: 'check', takes: 5, outcomes: { done: 0.5, failed: 0.5 }, laps: 3 }, { id: 'end' }], [flow('e2', 'w', 'check'), flow('e3', 'check', 'end'), flow('back', 'check', 'w', { on: 'failed' })], { in: inner })
    expect(readFactory(loop()).entries).toEqual(['w'])
    expect(comesIn(loop())).toEqual(['w/a'])
    const back = say(loop(), 'back', 'target', 'b')
    expect(comesIn(back)).toEqual(['w/a', 'w/b'])
    // As the run has it: the work that starts at W goes in at a.
    expect(simulate(readFactory(back), scenario({ starts: [{ at: { node: 'w' }, when: 0, count: 1 }] })).spans.find((span) => span.at.startsWith('w/'))?.at).toBe('w/a')
    // A shape inside another that is itself where work goes in: its own way in is named beside the one a connector says.
    const nested = factoryDoc([src, { id: 'p', inside: 'mid' }, { id: 'out' }], [flow('e1', 'src', 'p'), flow('e2', 'p', 'out')], {
      mid: { shapes: [{ id: 'w', inside: 'in' }, { id: 'again', takes: 5, x: 300, outcomes: { failed: 1 }, laps: 2 }] as ShapeSpec[], connectors: [flow('m1', 'w', 'again'), flow('m2', 'again', 'w', { on: 'failed' })] },
      in: inner,
    })
    expect(startsOf(readFactory(nested), 'p/w').map((station) => station.id)).toEqual(['p/w/a'])
    const named = structuredClone(nested)
    const way = named.diagrams?.mid.edges.m2
    if (way) way.target.inside = 'b'
    expect(readFactory(named).links.get('p/m2')?.toInside).toBe('p/w/b')
    expect(startsOf(readFactory(named), 'p/w').map((station) => station.id)).toEqual(['p/w/a', 'p/w/b'])
  })
})

describe('the fix of an idea about ways in and out, and of a way said that does not hold, goes to the shape’s list "Ways in and out"', () => {
  const inner = { shapes: [{ id: 'a', takes: 10 }, { id: 'b', takes: 20, z: 300 }, { id: 'c', takes: 5, x: 300 }] as ShapeSpec[], connectors: [flow('i1', 'a', 'c'), flow('i2', 'b', 'c')] }
  const base = (): ArchDocument => factoryDoc([src, { id: 'w', inside: 'in' }, { id: 'out' }, { id: 'plain' }], [flow('e1', 'src', 'w'), flow('e2', 'w', 'out'), flow('e4', 'src', 'plain')], { in: inner })
  const fixesOf = (doc: ArchDocument, code: string) => adviseFactory(doc, readFactory(doc)).filter((finding) => finding.code === code).map((finding) => finding.fixes.map((fix) => [fix.label, fix.go ?? null]))

  it('"Way in not said": the first fix opens the diagram inside the shape, where the panel lists its ways; the last marks it as intended, and the row is gone', () => {
    const doc = base()
    expect(fixesOf(doc, 'wayInNotSaid')).toEqual([[['Show its ways in and out', { inside: { node: 'w' } }], ['That is intended', null]]])
    const row = adviseFactory(doc, readFactory(doc)).find((finding) => finding.code === 'wayInNotSaid')
    expect(row?.fixes[0].say).toBe('Opens the diagram inside w: the panel lists its ways in and out.')
    // A place to go changes nothing.
    expect(row?.fixes[0].apply(doc)).toEqual({ nodes: [], edges: [] })
    row?.fixes[1].apply(doc)
    expect(fixesOf(doc, 'wayInNotSaid')).toEqual([])
  })

  it('"Names no shape inside": the fix goes to the shape at the end the sentence is about; none where that shape has no diagram inside', () => {
    expect(fixesOf(say(base(), 'e1', 'target', 'gone'), 'insideNamesNothing')).toEqual([[['Show its ways in and out', { inside: { node: 'w' } }]]])
    expect(fixesOf(say(base(), 'e2', 'source', 'gone'), 'insideNamesNothing')).toEqual([[['Show its ways in and out', { inside: { node: 'w' } }]]])
    expect(fixesOf(say(base(), 'e4', 'target', 'a'), 'insideNamesNothing')).toEqual([[]])
  })

  it('"Leaves as one part" and "Starts inside, holds nothing" have it too', () => {
    const split = factoryDoc([src, { id: 'w', inside: 'in' }, { id: 'out' }, { id: 'pool', workers: 1, takes: 5 }], [flow('e1', 'src', 'w'), flow('e2', 'w', 'out'), { id: 'u', from: 'w', to: 'pool', role: 'uses' }], {
      in: { shapes: [{ id: 'a', takes: 10, sends: 'all' }, { id: 'b', takes: 20, z: 300 }, { id: 'c', takes: 5, x: 300 }] as ShapeSpec[], connectors: [flow('i1', 'a', 'b'), flow('i2', 'a', 'c')] },
    })
    say(split, 'e2', 'source', 'b')
    expect(fixesOf(split, 'leavesAsOnePart')).toEqual([[['Show its ways in and out', { inside: { node: 'w' } }], ['That is intended', null]]])
    split.factory = { ...(split.factory as NonNullable<ArchDocument['factory']>), scenarios: [scenario({ id: 'inside', name: 'Starts at b', starts: [{ at: { node: 'b', diagram: 'in' }, when: 0, count: 1 }] })] }
    expect(fixesOf(split, 'startsInsideHoldsNothing')).toEqual([[['Show its ways in and out', { inside: { node: 'w' } }], ['That is intended', null]]])
  })
})

describe('the count of "Way in not said" is worked out here and not handed out by the graph: an alarm for the day the two drift apart', () => {
  it('on every shipped drawing the way in the graph chose is among the shapes that could take the work first', () => {
    let asked = 0
    for (const sample of SAMPLES) {
      const graph = readFactory(loadSample(sample.id) as ArchDocument)
      for (const door of graph.stations.values()) {
        if (!door.inner || door.inner.entries.length !== 1) continue
        const entry = graph.stations.get(door.inner.entries[0])
        if (!entry || entry.role === 'source') continue
        asked += 1
        expect(couldTakeFirst(graph, door).map((station) => station.id), `${sample.id} ${door.id}`).toContain(entry.id)
      }
    }
    expect(asked).toBeGreaterThan(0)
  })

  it('and on the shapes of this file’s fixtures: two that nothing hands work to, the first read is the one the graph chose', () => {
    const doc = factoryDoc([src, { id: 'w', inside: 'in' }, { id: 'out' }], [flow('e1', 'src', 'w'), flow('e2', 'w', 'out')], {
      in: { shapes: [{ id: 'a', takes: 10 }, { id: 'b', takes: 20, z: 300 }, { id: 'c', takes: 5, x: 300 }, { id: 'pool', workers: 1, takes: 5, x: 600 }] as ShapeSpec[], connectors: [flow('i1', 'a', 'c'), flow('i2', 'b', 'c'), { id: 'u', from: 'c', to: 'pool', role: 'uses' }] },
    })
    const graph = readFactory(doc)
    const door = graph.stations.get('w')!
    expect(door.inner?.entries).toEqual(['w/a'])
    // The pool is only used: it is not one of the shapes the app chose among.
    expect(couldTakeFirst(graph, door).map((station) => station.id)).toEqual(['w/a', 'w/b'])
  })
})
