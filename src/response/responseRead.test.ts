import { describe, expect, it } from 'vitest'
import type { ArchDocument, NodeItem } from '../model/types'
import { stepsOf } from '../threats/bound'
import { INCIDENT, STRIDE_MARK } from '../threats/stride'
import { EVIDENCE, FORK, readResponse, readResponseOrNot, RESPONSE_ACTION, RESPONSE_NOT_READ, RESPONSE_STEPS_BOUND } from './responseRead'
import type { ResponseRead } from './responseRead'
import { drawn } from './responseTesting'

/*
 * What a drawing shows as an incident response, as lists: which shapes are read as what, in which order, and
 * what stands in which Response phase. The lines made of the lists are held by responseSaid.test.ts.
 */

const labels = (things: readonly { label: string }[]): string[] => things.map(({ label }) => label)

/** The names of the shapes said under each Response phase, by the name of the phase. */
const under = (read: ResponseRead): Record<string, string[]> => Object.fromEntries(read.phases.map((phase) => [phase.label, labels(phase.shapes)]))

describe('the order of what is read', () => {
  it('says two Response phases that the file lays east first from west to east', () => {
    const d = drawn()
    d.phase('rinse', 'ground', [900, 0, 400, 400])
    d.phase('soak', 'ground', [0, 0, 400, 400])
    expect(labels(readResponse(d.doc).phases)).toEqual(['soak', 'rinse'])
  })

  it('says Response phases at one place from west to east by their place from north to south, then in the order of the file', () => {
    const d = drawn()
    d.phase('low', 'ground', [0, 600, 400, 400])
    d.phase('second of two', 'ground', [0, -600, 400, 400])
    d.phase('first of two', 'ground', [0, -600, 400, 400])
    expect(labels(readResponse(d.doc).phases)).toEqual(['second of two', 'first of two', 'low'])
  })

  it('says the shapes of a Response phase from north to south, then from west to east, then in the order of the file', () => {
    const d = drawn()
    d.phase('soak', 'ground', [0, 0, 1000, 1000])
    d.thing('south', 'ground', 0, 300)
    d.thing('north east', 'ground', 200, -300)
    d.thing('north west, second', 'ground', -200, -300)
    d.thing('north west', 'ground', -200, -300)
    expect(under(readResponse(d.doc))).toEqual({ soak: ['north west, second', 'north west', 'north east', 'south'] })
  })
})

describe('what stands in a Response phase', () => {
  it('is a shape of its own layer whose middle the outline holds: a step on another layer over the phase is not in it', () => {
    const d = drawn(['ground', 'upper'])
    d.phase('soak', 'ground', [0, 0, 400, 400])
    d.thing('inside', 'ground', 100, 100)
    d.thing('beside', 'ground', 500, 0)
    d.thing('over it', 'upper', 0, 0)
    expect(under(readResponse(d.doc))).toEqual({ soak: ['inside'] })
  })

  it('says a shape that two Response phases hold once, under the smallest', () => {
    const d = drawn()
    d.phase('wide', 'ground', [0, 0, 2000, 2000])
    d.phase('narrow', 'ground', [300, 0, 300, 300])
    d.thing('in both', 'ground', 300, 0)
    d.thing('in the wide one', 'ground', -500, 0)
    expect(under(readResponse(d.doc))).toEqual({ wide: ['in the wide one'], narrow: ['in both'] })
  })

  it('leaves out a zone, a note, a STRIDE mark and an Incident, and says every other shape as what it is', () => {
    const d = drawn()
    d.phase('soak', 'ground', [0, 0, 2000, 2000])
    d.zone('a zone', 'ground', [0, 0, 100, 100], null)
    d.thing('a note', 'ground', 0, 0).kind = 'note'
    d.thing('a mark', 'ground', 0, 0, STRIDE_MARK)
    d.thing('a case', 'ground', 0, 0, INCIDENT)
    d.thing('plain', 'ground', -400, 0)
    d.thing('changes', 'ground', -200, 0, RESPONSE_ACTION)
    d.thing('asks', 'ground', 0, 0, FORK)
    d.thing('kept', 'ground', 200, 0, EVIDENCE)
    const [phase] = readResponse(d.doc).phases
    expect(phase.shapes.map(({ label, is }) => [label, is])).toEqual([
      ['plain', 'step'],
      ['changes', 'action'],
      ['asks', 'fork'],
      ['kept', 'evidence'],
    ])
  })

  it('reads a Response action in no Response phase apart, and no other shape outside every phase', () => {
    const d = drawn()
    d.phase('soak', 'ground', [0, 0, 400, 400])
    d.thing('far action', 'ground', 5000, 0, RESPONSE_ACTION, 'Miller')
    d.thing('far step', 'ground', 5000, 300, undefined, 'Miller')
    d.thing('far fork', 'ground', 5000, 600, FORK)
    const read = readResponse(d.doc)
    expect(read.apart.map(({ label, owner }) => [label, owner])).toEqual([['far action', 'Miller']])
    expect(under(read)).toEqual({ soak: [] })
  })
})

describe('who holds a step', () => {
  it('is the fact owner where it holds a letter: a step with none beside steps with one has no owner', () => {
    const d = drawn()
    d.phase('soak', 'ground', [0, 0, 1000, 1000])
    d.thing('held', 'ground', -200, 0, undefined, 'Miller')
    d.thing('blank owner', 'ground', 0, 0, undefined, '  ')
    d.thing('no owner', 'ground', 200, 0)
    expect(readResponse(d.doc).phases[0].shapes.map(({ owner }) => owner)).toEqual(['Miller', '', ''])
  })
})

describe('the ways out of a fork', () => {
  it('are the connectors that leave it, in the order of the file: the word on each, else its outcome, else no word, and the shape it leads to', () => {
    const d = drawn()
    d.phase('soak', 'ground', [0, 0, 1000, 1000])
    d.thing('asks', 'ground', 0, 0, FORK)
    d.thing('one', 'ground', 200, 0).label = 'Wring out'
    d.thing('two', 'ground', 200, 200)
    d.thing('three', 'ground', 200, 400)
    d.way('asks', 'one', 'clean', 'done')
    d.way('asks', 'two', ' ', 'stained')
    d.way('asks', 'three', '', ' ')
    d.way('one', 'asks', 'back')
    expect(readResponse(d.doc).phases[0].shapes[0].ways).toEqual([
      { word: 'clean', to: { id: 'one', label: 'Wring out' } },
      { word: 'stained', to: { id: 'two', label: 'two' } },
      { word: '', to: { id: 'three', label: 'three' } },
    ])
  })

  it('are none for a fork that no connector leaves, and a step has no list of them', () => {
    const d = drawn()
    d.phase('soak', 'ground', [0, 0, 1000, 1000])
    d.thing('asks', 'ground', 0, 0, FORK)
    d.thing('plain', 'ground', 200, 0)
    d.way('plain', 'asks')
    expect(readResponse(d.doc).phases[0].shapes.map(({ ways }) => ways)).toEqual([[], undefined])
  })
})

describe('Incidents, Evidence and the diagrams inside shapes', () => {
  it('names each Incident in the order of the file, wherever it stands', () => {
    const d = drawn(['ground', 'upper'])
    d.thing('second', 'upper', -900, 0, INCIDENT)
    d.thing('first', 'ground', 900, 0, INCIDENT)
    expect(labels(readResponse(d.doc).incidents)).toEqual(['second', 'first'])
  })

  it('names Evidence wherever it stands, with the Response phase that it stands in where it stands in one', () => {
    const d = drawn(['below', 'ground'])
    d.phase('soak', 'ground', [0, 0, 400, 400])
    d.thing('in the phase', 'ground', 0, 0, EVIDENCE)
    d.thing('on the layer below', 'below', 0, 0, EVIDENCE)
    expect(readResponse(d.doc).evidence.map(({ label, phase }) => [label, phase?.label])).toEqual([
      ['in the phase', 'soak'],
      ['on the layer below', undefined],
    ])
  })

  it('counts the diagrams inside shapes that hold a shape of the pack, and reads nothing of them', () => {
    const d = drawn()
    d.thing('a case', 'ground', 0, 0, INCIDENT)
    const inner = drawn()
    inner.thing('kept inside', 'ground', 0, 0, EVIDENCE)
    const plain = drawn()
    plain.thing('plain inside', 'ground', 0, 0)
    const doc: ArchDocument = { ...d.doc, diagrams: { a: { ...inner.doc, id: 'a', name: 'a' }, b: { ...plain.doc, id: 'b', name: 'b' } } as ArchDocument['diagrams'] }
    const read = readResponse(doc)
    expect([read.inside, read.evidence]).toEqual([1, []])
  })

  it('says of a drawing of plain shapes that nothing of the pack is drawn, and lists nothing', () => {
    const d = drawn()
    d.thing('asks', 'ground', 0, 0, FORK)
    d.way('asks', 'asks', 'again')
    expect(readResponse(d.doc)).toEqual({ drawn: false, incidents: [], phases: [], apart: [], evidence: [], inside: 0 })
  })
})

describe('ids that are names of every object', () => {
  it.each(['__proto__', 'constructor'])('reads a shape, a layer and an outcome with the id %s as any other', (id) => {
    const d = drawn([id])
    d.phase('soak', id, [0, 0, 1000, 1000])
    const fork = d.thing('asks', id, 0, 0, FORK)
    const step = d.thing('next', id, 200, 0)
    const nodes: Record<string, NodeItem> = JSON.parse(`{${JSON.stringify(id)}: ${JSON.stringify({ ...step, id })}}`)
    d.doc.nodes = { ...d.doc.nodes, ...nodes }
    d.way('asks', 'next', '', id).target.nodeId = id
    expect(fork.layerId).toBe(id)
    const [phase] = readResponse(d.doc).phases
    expect(labels(phase.shapes)).toEqual(['asks', 'next', 'next'])
    expect(phase.shapes[0].ways).toEqual([{ word: id, to: { id, label: 'next' } }])
  })
})

describe('the bound of placing shapes into Response phases', () => {
  /** So many Response phases at one place, and so many shapes that all of them hold. */
  function pile(phases: number, shapes: number): ArchDocument {
    const d = drawn()
    for (let at = 0; at < phases; at++) d.phase(`phase ${at}`, 'ground', [0, 0, 1000, 1000])
    for (let at = 0; at < shapes; at++) d.thing(`shape ${at}`, 'ground', 0, 0)
    return d.doc
  }

  it('does not read 2,000 Response phases that all hold the same 5,000 shapes: one sentence, and no list', () => {
    const doc = pile(2_000, 5_000)
    expect(readResponseOrNot(doc)).toEqual({ notRead: RESPONSE_NOT_READ })
    const steps = stepsOf(RESPONSE_STEPS_BOUND)
    expect(() => readResponse(doc, steps)).toThrow()
    // The count stops with the shape that passes the bound: one shape against its phases more than the bound, and no more.
    expect(steps.taken).toBeLessThanOrEqual(RESPONSE_STEPS_BOUND + 2_000)
  })

  it('reads a drawing under the bound whole, and counts one step for each shape against each Response phase of its layer', () => {
    const steps = stepsOf(RESPONSE_STEPS_BOUND)
    const read = readResponse(pile(30, 500), steps)
    expect(read.phases.reduce((sum, phase) => sum + phase.shapes.length, 0)).toBe(500)
    expect(steps.taken).toBe(530 + 30 * 500)
  })
})

describe('a drawing as a server might answer it', () => {
  it('is read without a throw: a thing with no place stands in no phase, and a thing with no name is said by its id', () => {
    const half = (shape: object): NodeItem => shape as NodeItem
    const doc = {
      layers: [],
      nodes: {
        soak: half({ kind: 'zone', concept: 'incident-phase', layerId: 'ground', position: { x: 0, z: 0 }, size: { width: 400, depth: 400 } }),
        'no size': half({ kind: 'zone', concept: 'incident-phase', layerId: 'ground', position: { x: 0, z: 0 } }),
        'no place': half({ kind: 'zone', concept: 'incident-phase', layerId: 'ground', size: { width: 400, depth: 400 }, label: 7 }),
        'placed by words': half({ kind: 'zone', concept: 'incident-phase', layerId: 'ground', position: { x: 'west', z: null }, size: { width: 1e308, depth: 1e308 } }),
        held: half({ layerId: 'ground', position: { x: 0, z: 0 }, factory: { facts: { owner: 12 } } }),
        'facts are words': half({ layerId: 'ground', position: { x: 10, z: 0 }, factory: { facts: 'Miller' } }),
        'no layer': half({ position: { x: 0, z: 0 }, concept: 'incident-action' }),
        'layer gone': half({ layerId: 'attic', position: { x: 0, z: 0 }, concept: 'incident-evidence' }),
        asks: half({ layerId: 'ground', position: { x: 20, z: 0 }, concept: 'decision' }),
        nothing: null,
        number: 4,
      },
      edges: {
        nowhere: { source: { nodeId: 'asks' }, target: { nodeId: 'gone' }, label: 9, factory: { on: 3 } },
        'no end': { source: { nodeId: 'asks' } },
        'ends are numbers': { source: { nodeId: 'asks' }, target: { nodeId: 5 } },
        nothing: null,
      },
    } as unknown as ArchDocument
    const read = readResponse(doc)
    expect(labels(read.phases)).toEqual(['', '', '', ''])
    expect(read.phases.map(({ id }) => id)).toEqual(['soak', 'no size', 'no place', 'placed by words'])
    expect(read.phases[0].shapes.map(({ id, owner, ways }) => [id, owner, ways])).toEqual([
      ['held', '', undefined],
      ['facts are words', '', undefined],
      ['asks', '', [{ word: '', to: { id: 'gone', label: '' } }]],
    ])
    expect(read.apart.map(({ id }) => id)).toEqual(['no layer'])
    expect(read.evidence.map(({ id, phase }) => [id, phase])).toEqual([['layer gone', undefined]])
  })
})
