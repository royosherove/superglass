import { describe, expect, it } from 'vitest'
import { readFactory } from '../factory/engine/graph'
import { simulate, SINGLE_LAPS } from '../factory/engine/simulate'
import { scenario } from '../factory/engine/testkit'
import { getRoutes } from '../geometry/routing'
import { createDocument, createEdge } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { checkContent } from './check'
import { describeChanges } from './diff'
import { applyOps, LINK_ROLES, MAX_OPS } from './ops'
import { describeDocument } from './outline'

/** Two shapes joined by a connector. */
function twoShapes(): ArchDocument {
  return applyOps(createDocument('Loops'), [
    { op: 'addShape', kind: 'roundedBox', label: 'A', id: 'a', position: { x: 0, z: 0 } },
    { op: 'addShape', kind: 'roundedBox', label: 'B', id: 'b', position: { x: 400, z: 0 } },
    { op: 'connect', from: 'a', to: 'b', id: 'ab' },
  ]).doc
}

/** The two shapes, and a loop on the first that leaves its south side. */
function drawing(): ArchDocument {
  const doc = twoShapes()
  return { ...doc, edges: { ...doc.edges, loop: createEdge({ id: 'loop', source: 'a', target: 'a', sourceSide: 's' }) } }
}

/** The drawing with a zone that a connector joins to the second shape. */
function withZone(): ArchDocument {
  return applyOps(drawing(), [
    { op: 'addShape', kind: 'zone', label: 'Team', id: 'z', position: { x: 0, z: 600 } },
    { op: 'connect', from: 'z', to: 'b', id: 'zb' },
  ]).doc
}

const after = (...ops: unknown[]): ArchDocument => applyOps(drawing(), ops).doc

function refusal(doc: ArchDocument, ...ops: unknown[]): string {
  try {
    applyOps(doc, ops)
  } catch (error) {
    return (error as Error).message
  }
  return 'taken'
}

const BASIC = { interface: 'basic' } as const

/** What the answer adds for a person who works in AI factory, where the operation did not say what the loop is in a run. */
const NOTHING_TRAVELS = 'Nothing travels round it in a run yet: it is a relation unless its "factory" says a "role" ("flow" for a hand-off, "call" for a call).'

const NO_LOOP_ON_A_ZONE = 'An operation makes no loop on a zone.'

describe('operations on a connector from a shape to itself', () => {
  it('name a loop that stands, alone and in a batch with another connector', () => {
    expect(after({ op: 'updateConnector', connector: 'loop', label: 'again' }).edges.loop).toMatchObject({ label: 'again', source: { nodeId: 'a', side: 's' }, target: { nodeId: 'a' } })
    const both = after({ op: 'updateConnector', connector: 'ab', label: 'asks' }, { op: 'updateConnector', connector: 'loop', label: 'again' })
    expect([both.edges.ab.label, both.edges.loop.label]).toEqual(['asks', 'again'])
  })

  it('turn it to other sides, say what it is in a run, turn it round and remove it', () => {
    expect(after({ op: 'updateConnector', connector: 'loop', fromSide: 'e', toSide: 'n' }).edges.loop).toMatchObject({ source: { nodeId: 'a', side: 'e' }, target: { nodeId: 'a', side: 'n' } })
    expect(after({ op: 'updateConnector', connector: 'loop', factory: { role: 'flow' } }).edges.loop.factory).toMatchObject({ role: 'flow' })
    expect(after({ op: 'updateConnector', connector: 'loop', reverse: true }).edges.loop).toMatchObject({ source: { nodeId: 'a', side: 'auto' }, target: { nodeId: 'a', side: 's' } })
    expect(Object.keys(after({ op: 'removeConnector', connector: 'loop' }).edges)).toEqual(['ab'])
  })

  it('take the advice that the check gives for a loop that goes half way round its shape', () => {
    // Held at the north side as well, the loop that leaves the south side has to go half way round.
    const doc = after({ op: 'updateConnector', connector: 'loop', toSide: 'n' })
    const finding = checkContent(doc, doc, null).find((one) => one.kind === 'loop')!
    expect(finding.connectors).toEqual(['loop'])
    // Its sentence ends in the operation that straightens the line.
    const advised: unknown = JSON.parse(finding.message.slice(finding.message.indexOf('{ "op"')))
    expect(advised).toMatchObject({ op: 'updateConnector', connector: 'loop' })
    const straightened = applyOps(doc, [advised]).doc
    expect(straightened.edges.loop).toMatchObject({ source: { nodeId: 'a', side: 'auto' }, target: { nodeId: 'a', side: 'auto' } })
    expect(checkContent(straightened, straightened, null).filter((one) => one.kind === 'loop')).toEqual([])
  })

  it('move an end of a loop to another shape: it is a connector between two shapes again', () => {
    expect(after({ op: 'updateConnector', connector: 'loop', to: 'b' }).edges.loop).toMatchObject({ source: { nodeId: 'a' }, target: { nodeId: 'b' } })
  })

  it('connect with one shape named twice makes a loop as one pulled by hand stands: its sides left to choose, drawn round a corner of its shape', () => {
    const { doc, results } = applyOps(twoShapes(), [{ op: 'connect', from: 'a', to: 'a' }], BASIC)
    expect(doc.edges.e1).toEqual(createEdge({ id: 'e1', source: 'a', target: 'a' }))
    const route = getRoutes(doc).get('e1')!
    expect([route.sourceSide, route.targetSide]).toEqual(['e', 'n'])
    expect(results).toEqual([{ op: 'connect', id: 'e1', say: 'Connected "A" to itself (e1): a loop.' }])
    // By a shape's label as by its id, and with what any connector may say.
    const named = applyOps(twoShapes(), [{ op: 'connect', from: 'A', to: 'a', label: 'again', fromSide: 'n', toSide: 'w', id: 'round' }], BASIC)
    expect(named.doc.edges.round).toMatchObject({ label: 'again', source: { nodeId: 'a', side: 'n' }, target: { nodeId: 'a', side: 'w' } })
    expect(named.results).toEqual([{ op: 'connect', id: 'round', say: 'Connected "A" to itself (round): a loop.' }])
  })

  it('says in AI factory that nothing travels round a new loop, unless the operation says what the loop is in a run', () => {
    const said = (loop: Record<string, unknown>): string | undefined => applyOps(twoShapes(), [{ op: 'connect', from: 'a', to: 'a', ...loop }]).results[0].say
    expect(said({})).toBe(`Connected "A" to itself (e1): a loop. ${NOTHING_TRAVELS}`)
    for (const role of [...LINK_ROLES, 'hand-off', 'relation']) expect(said({ factory: { role } }), role).toBe('Connected "A" to itself (e1): a loop.')
    // A connector between two shapes says nothing, as it never did.
    expect(applyOps(twoShapes(), [{ op: 'connect', from: 'b', to: 'a' }]).results).toEqual([{ op: 'connect', id: 'e1' }])
  })

  it('updateConnector brings both ends to one shape: an end moved onto the shape at the other end, both ends moved onto a third, a loop moved whole', () => {
    const moved = (doc: ArchDocument, change: Record<string, unknown>) => applyOps(doc, [{ op: 'addShape', kind: 'roundedBox', label: 'C', id: 'c', position: { x: 800, z: 0 } }, { op: 'updateConnector', ...change }], BASIC)
    const onto = moved(drawing(), { connector: 'ab', to: 'a' })
    expect(onto.doc.edges.ab).toMatchObject({ source: { nodeId: 'a' }, target: { nodeId: 'a', side: 'auto' } })
    expect(onto.results[1]).toEqual({ op: 'updateConnector', id: 'ab', say: 'Updated ab ("A" to itself): a loop.' })
    expect(moved(drawing(), { connector: 'ab', from: 'b' }).results[1]).toEqual({ op: 'updateConnector', id: 'ab', say: 'Updated ab ("B" to itself): a loop.' })
    const both = moved(drawing(), { connector: 'ab', from: 'c', to: 'c', label: 'again' })
    expect(both.doc.edges.ab).toMatchObject({ label: 'again', source: { nodeId: 'c', side: 'auto' }, target: { nodeId: 'c', side: 'auto' } })
    expect(both.results[1]).toEqual({ op: 'updateConnector', id: 'ab', say: 'Updated ab ("C" to itself): a loop.' })
    const whole = moved(drawing(), { connector: 'loop', from: 'b', to: 'b' })
    expect(whole.doc.edges.loop).toMatchObject({ source: { nodeId: 'b', side: 'auto' }, target: { nodeId: 'b', side: 'auto' } })
    expect(whole.results[1]).toEqual({ op: 'updateConnector', id: 'loop', say: 'Updated loop ("B" to itself): a loop.' })
    // In AI factory a connector that stores no role is a relation once it is a loop, and the answer says so.
    expect(applyOps(drawing(), [{ op: 'updateConnector', connector: 'ab', to: 'a' }]).results[0].say).toBe(`Updated ab ("A" to itself): a loop. ${NOTHING_TRAVELS}`)
    expect(applyOps(drawing(), [{ op: 'updateConnector', connector: 'ab', to: 'a', factory: { role: 'flow' } }]).results[0].say).toBe('Updated ab ("A" to itself): a loop.')
    // A loop that stands and is only named says nothing more than it did.
    expect(applyOps(drawing(), [{ op: 'updateConnector', connector: 'loop', label: 'again' }]).results).toEqual([{ op: 'updateConnector', id: 'loop' }])
  })

  it('refuses a loop on a zone: a zone named twice, an end moved onto the zone at the other end and a loop moved whole onto a zone', () => {
    expect(refusal(withZone(), { op: 'connect', from: 'z', to: 'Team' })).toBe(`ops[0] (connect): "from" and "to" are the same zone ("Team" (z)). ${NO_LOOP_ON_A_ZONE}`)
    expect(refusal(withZone(), { op: 'updateConnector', connector: 'zb', to: 'z' })).toBe(`ops[0] (updateConnector): that would attach both ends of zb to the same zone ("Team" (z)). ${NO_LOOP_ON_A_ZONE}`)
    expect(refusal(withZone(), { op: 'updateConnector', connector: 'loop', from: 'z', to: 'z' })).toBe(`ops[0] (updateConnector): that would attach both ends of loop to the same zone ("Team" (z)). ${NO_LOOP_ON_A_ZONE}`)
    // One that a file brought on a zone is named as any connector: only an end that moves is asked.
    const doc = withZone()
    const brought = { ...doc, edges: { ...doc.edges, round: createEdge({ id: 'round', source: 'z', target: 'z' }) } }
    expect(applyOps(brought, [{ op: 'updateConnector', connector: 'round', label: 'kept' }]).doc.edges.round).toMatchObject({ label: 'kept', source: { nodeId: 'z' }, target: { nodeId: 'z' } })
  })

  it('refuses a loop on a shape that is not there and an id that is taken, and takes a second loop on a shape with a warning that names both', () => {
    expect(refusal(drawing(), { op: 'connect', from: 'nobody', to: 'nobody' })).toBe('ops[0] (connect): "from" "nobody" is not the id or the label of a shape in the diagram. Did you mean "B" (b)? Shapes there: "A" (a), "B" (b).')
    expect(refusal(drawing(), { op: 'connect', from: 'a', to: 'a', id: 'loop' })).toContain('ops[0] (connect): "id" "loop" is already in use in this document. Leave "id" out to get a fresh one.')
    expect(refusal(twoShapes(), { op: 'connect', from: 'a', to: 'a', id: 'round' }, { op: 'connect', from: 'a', to: 'a', id: 'round' })).toContain('ops[1] (connect): "id" "round" is already in use in this document.')
    const second = applyOps(drawing(), [{ op: 'connect', from: 'a', to: 'a' }], BASIC)
    expect(Object.keys(second.doc.edges)).toEqual(['ab', 'loop', 'e1'])
    expect(second.warnings).toEqual(['ops[0] (connect): "A" (a) was already connected to itself (loop); added another loop (e1).'])
  })

  it('takes a third loop on a shape with a warning that says "another", as the second did', () => {
    const third = applyOps(drawing(), [{ op: 'connect', from: 'a', to: 'a' }, { op: 'connect', from: 'a', to: 'a' }], BASIC)
    expect(third.warnings).toEqual([
      'ops[0] (connect): "A" (a) was already connected to itself (loop); added another loop (e1).',
      'ops[1] (connect): "A" (a) was already connected to itself (loop); added another loop (e2).',
    ])
  })

  it('refuses to make a zone of a shape that wears a loop, by its kind or by a concept that is a zone, in updateShape and in updateWhere, and the whole batch with it', () => {
    const said = (by: string, shape: string, loop: string): string =>
      `${by} would leave a loop on a zone: ${shape} is connected to itself (${loop}). ${NO_LOOP_ON_A_ZONE} Remove the loop first (removeConnector), or leave the shape as it is.`
    expect(refusal(drawing(), { op: 'updateShape', shape: 'a', kind: 'zone' })).toBe(`ops[0] (updateShape): ${said('"kind" "zone"', '"A" (a)', 'loop')}`)
    expect(refusal(drawing(), { op: 'updateWhere', shapes: { label: 'A' }, set: { kind: 'zone' } })).toBe(`ops[0] (updateWhere): ${said('"set.kind" "zone"', '"A" (a)', 'loop')}`)
    // A concept that is drawn as a zone makes one as the kind does.
    expect(refusal(drawing(), { op: 'updateShape', shape: 'a', concept: 'boundary' })).toBe(`ops[0] (updateShape): ${said('"concept" "boundary"', '"A" (a)', 'loop')}`)
    expect(refusal(drawing(), { op: 'updateWhere', shapes: { label: 'A' }, set: { concept: 'boundary' } })).toBe(`ops[0] (updateWhere): ${said('"set.concept" "boundary"', '"A" (a)', 'loop')}`)
    // In the batch that made the loop, and where a zone is a box for as long as one connect: nothing of the batch is taken.
    const doc = withZone()
    const before = structuredClone(doc)
    expect(refusal(doc, { op: 'connect', from: 'b', to: 'b', id: 'round' }, { op: 'updateShape', shape: 'b', kind: 'zone' })).toBe(`ops[1] (updateShape): ${said('"kind" "zone"', '"B" (b)', 'round')}`)
    expect(refusal(doc, { op: 'updateShape', shape: 'z', kind: 'roundedBox' }, { op: 'connect', from: 'z', to: 'z', id: 'zz' }, { op: 'updateShape', shape: 'z', kind: 'zone' })).toBe(
      `ops[2] (updateShape): ${said('"kind" "zone"', '"Team" (z)', 'zz')}`,
    )
    expect(doc).toEqual(before)
  })

  it('makes a zone of a shape that wears no loop, and changes a zone on which a file brought a loop as any shape', () => {
    expect(applyOps(drawing(), [{ op: 'updateShape', shape: 'b', kind: 'zone' }]).doc.nodes.b.kind).toBe('zone')
    expect(applyOps(drawing(), [{ op: 'updateShape', shape: 'b', concept: 'boundary' }]).doc.nodes.b.kind).toBe('zone')
    const doc = withZone()
    const brought = { ...doc, edges: { ...doc.edges, round: createEdge({ id: 'round', source: 'z', target: 'z' }) } }
    const changed = applyOps(brought, [
      { op: 'updateShape', shape: 'z', kind: 'zone', locked: true },
      { op: 'updateWhere', shapes: { among: ['z'] }, set: { kind: 'zone', lift: 8 } },
    ]).doc
    expect(changed.nodes.z).toMatchObject({ kind: 'zone', locked: true, lift: 8 })
    expect(changed.edges.round).toEqual(brought.edges.round)
  })

  it('stores a role that is said by its word: "hand-off" is a hand-off and "relation" a relation', () => {
    const stored = (role: string) => applyOps(twoShapes(), [{ op: 'connect', from: 'a', to: 'a', id: 'round', factory: { role } }]).doc.edges.round.factory
    expect([stored('hand-off'), stored('relation'), stored('call')]).toEqual([{ role: 'flow' }, { role: 'link' }, { role: 'call' }])
  })

  /** The two shapes, the second with a diagram inside; `inner` is that diagram's id. */
  function withInside(): { doc: ArchDocument; inner: string } {
    const doc = applyOps(twoShapes(), [{ op: 'createSubDiagram', shape: 'b', name: 'Inside' }]).doc
    return { doc, inner: Object.keys(doc.diagrams ?? {})[0] }
  }

  it('connect makes a loop on a shape with a diagram inside that says where it comes out and where it goes in', () => {
    const { doc, inner } = withInside()
    const made = applyOps(doc, [
      { op: 'addShape', diagram: inner, concept: 'code-step', label: 'X', id: 'x', position: { x: 0, z: 0 } },
      { op: 'connect', from: 'b', to: 'b', id: 'round', fromInside: 'x', toInside: 'X' },
    ])
    expect([made.doc.edges.round.source, made.doc.edges.round.target]).toEqual([{ nodeId: 'b', side: 'auto', inside: 'x' }, { nodeId: 'b', side: 'auto', inside: 'x' }])
    expect(made.results[1]).toEqual({ op: 'connect', id: 'round', say: `Connected "B" to itself (round): a loop; it comes out of "X" and goes in at "X". ${NOTHING_TRAVELS}` })
  })

  it('an unwrap of a shape whose diagram inside holds one zone alone leaves the loop of that shape on the zone, and counts it by its two ends', () => {
    const { doc, inner } = withInside()
    const unwrapped = applyOps(doc, [
      { op: 'addShape', diagram: inner, kind: 'zone', label: 'Inner zone', id: 'zi', position: { x: 0, z: 0 } },
      { op: 'connect', from: 'b', to: 'b', id: 'round' },
      { op: 'unwrapShape', shape: 'b' },
    ])
    expect(unwrapped.doc.nodes.zi.kind).toBe('zone')
    expect(Object.values(unwrapped.doc.edges).map((edge) => `${edge.id}: ${edge.source.nodeId} > ${edge.target.nodeId}`)).toEqual(['ab: a > zi', 'round: zi > zi'])
    expect(unwrapped.results[2].say).toBe('Unwrapped “B” (b): 1 shape is on “Loops”, beside where it stood. 3 connectors that said no shape inside now end at "Inner zone" and start at "Inner zone".')
  })

  it('takes two hundred loops on one shape in one batch, each after the first with a warning, and no batch of more operations than a batch may hold', () => {
    const loops = (count: number): unknown[] => Array.from({ length: count }, () => ({ op: 'connect', from: 'a', to: 'a' }))
    const many = applyOps(twoShapes(), loops(200), BASIC)
    expect(Object.values(many.doc.edges).filter((edge) => edge.source.nodeId === 'a' && edge.target.nodeId === 'a')).toHaveLength(200)
    expect(many.warnings).toHaveLength(199)
    expect(refusal(twoShapes(), ...loops(MAX_OPS + 1))).toContain(`${MAX_OPS + 1} operations is more than one batch may hold (${MAX_OPS}).`)
  })
})

describe('a loop that an operation made', () => {
  const made = (before = twoShapes()): ArchDocument => applyOps(before, [{ op: 'connect', from: 'a', to: 'a', id: 'round' }], BASIC).doc

  it('is said by the diff as leading from its shape to itself: added, removed, and where an end was brought onto the other', () => {
    const before = twoShapes()
    expect(describeChanges(before, made(before))).toEqual(['added connector round from a "A" to itself'])
    expect(describeChanges(made(before), before)).toEqual(['removed connector round (a "A" to itself)'])
    const brought = applyOps(before, [{ op: 'updateConnector', connector: 'ab', to: 'a' }], BASIC).doc
    expect(describeChanges(before, brought)).toEqual(['connector ab now goes from a "A" to itself'])
    // Among more connectors than the diff names one by one, a loop still says its shape once.
    const nine = applyOps(before, [{ op: 'connect', from: 'b', to: 'b' }, ...Array.from({ length: 8 }, () => ({ op: 'connect', from: 'a', to: 'b' }))], BASIC).doc
    expect(describeChanges(before, nine)[0]).toMatch(/^added 9 connectors: e1 \(b to itself\), e2 \(a to b\), /)
  })

  it('is said by the outline under its shape as "-> itself", with what it is in a run', () => {
    const lines = describeDocument(made()).split('\n').filter((line) => line.includes('->'))
    expect(lines.map((line) => line.trim())).toEqual(['-> b "B" (ab)', '-> itself (round, relation)'])
  })

  it('is said by the outline in AI factory by its look where nothing says what it is in a run, and by its id alone once it is a hand-off', () => {
    const lines = (loop: Record<string, unknown>): string[] =>
      describeDocument(applyOps(twoShapes(), [{ op: 'connect', from: 'a', to: 'a', id: 'round', ...loop }]).doc)
        .split('\n')
        .filter((line) => line.includes('->'))
        .map((line) => line.trim())
    expect(lines({})).toEqual(['-> b "B" (ab)', '-> itself (round, dotted, no arrowheads, no data flow)'])
    expect(lines({ factory: { role: 'hand-off' } })).toEqual(['-> b "B" (ab)', '-> itself (round)'])
  })

  it('is written to a file and read back the same to the byte', () => {
    for (const doc of [made(), applyOps(twoShapes(), [{ op: 'connect', from: 'a', to: 'a', factory: { role: 'flow' } }]).doc]) {
      const written = serializeDocument(doc)
      const read = parseDocument(JSON.parse(written))
      expect(read.warnings).toEqual([])
      expect(serializeDocument(read.doc)).toBe(written)
    }
  })

  it('is no fault to the check, and an arrangement of the drawing leaves it on its shape', () => {
    expect(checkContent(made(), made(), null)).toEqual([])
    const arranged = applyOps(made(), [{ op: 'layout', force: true }], BASIC).doc
    expect(arranged.edges.round).toMatchObject({ source: { nodeId: 'a' }, target: { nodeId: 'a' } })
    expect(checkContent(arranged, arranged, null)).toEqual([])
  })
})

describe('a loop that says "while", under operations', () => {
  /** The drawing, its loop saying "while" as a person chose it. */
  const saying = (): ArchDocument => {
    const doc = drawing()
    return { ...doc, edges: { ...doc.edges, loop: { ...doc.edges.loop, logic: 'while' } } }
  }
  const AWAY = { op: 'updateConnector', connector: 'loop', to: 'b' }
  const BACK = { op: 'updateConnector', connector: 'loop', to: 'a' }

  it('keeps its word where one operation moves it whole onto another shape', () => {
    const moved = applyOps(saying(), [{ op: 'updateConnector', connector: 'loop', from: 'b', to: 'b' }]).doc.edges.loop
    expect(moved).toMatchObject({ source: { nodeId: 'b' }, target: { nodeId: 'b' }, logic: 'while' })
  })

  it('says nothing once one batch moved an end away and brought it back: the word goes with the loop, as in two requests', () => {
    const back = applyOps(saying(), [AWAY, BACK]).doc.edges.loop
    expect(back).toMatchObject({ source: { nodeId: 'a' }, target: { nodeId: 'a' } })
    expect(back.logic).toBeUndefined()
  })

  it('says nothing once an end went away in one request and came back in the next: what is stored between the two holds no word', () => {
    const away = applyOps(saying(), [AWAY]).doc
    const written = serializeDocument(away)
    expect(written).not.toContain('"logic"')
    const back = applyOps(parseDocument(JSON.parse(written)).doc, [BACK]).doc
    expect(back.edges.loop).toMatchObject({ source: { nodeId: 'a' }, target: { nodeId: 'a' } })
    expect(back.edges.loop.logic).toBeUndefined()
  })
})

describe('a run of one piece of work in AI factory, with a loop that an operation made', () => {
  /** A chat's message goes to an agent, to the tests and to the merge; `making` are the operations that leave the loop `round` on one of them. */
  function ranWith(making: unknown[]) {
    const doc = applyOps(createDocument('Line'), [
      { op: 'addShape', concept: 'chat-message', label: 'Chat', id: 'chat', position: { x: 0, z: 0 } },
      { op: 'addShape', concept: 'ephemeral-agent', label: 'Agent', id: 'agent', position: { x: 300, z: 0 } },
      { op: 'addShape', concept: 'code-step', label: 'Tests', id: 'tests', position: { x: 600, z: 0 } },
      { op: 'addShape', concept: 'code-step', label: 'Merge', id: 'merge', position: { x: 900, z: 0 } },
      { op: 'connect', from: 'chat', to: 'agent' },
      { op: 'connect', from: 'agent', to: 'tests' },
      { op: 'connect', from: 'tests', to: 'merge' },
      ...making,
    ]).doc
    const graph = readFactory(doc)
    const round = [...graph.links.values()].filter((link) => link.from === link.to)
    const names = new Set(['round', ...round.map((link) => link.id)])
    const run = simulate(graph, scenario())
    return {
      roles: round.map((link) => link.role),
      stopped: run.stopped,
      nameTheLoop: run.spans.filter((span) => Object.values(span).some((value) => typeof value === 'string' && names.has(value))).length,
      visits: run.spans.filter((span) => span.kind === 'work' && span.at === round[0].from).length,
      marks: run.marks.map((mark) => mark.say),
    }
  }

  /** The loop made by one connect on `on`, with what the operation says of it. */
  const ran = (on: string, loop: Record<string, unknown> = {}) => ranWith([{ op: 'connect', from: on, to: on, id: 'round', ...loop }])
  /** The loop made of a connector from `on` to `other` that stores `role`: its far end is brought onto `on`. */
  const broughtOnto = (on: string, other: string, role: string) =>
    ranWith([
      { op: 'connect', from: on, to: other, id: 'round', factory: { role } },
      { op: 'updateConnector', connector: 'round', to: on },
    ])

  it('names the loop in no span where the operation did not say what it is: nothing travels round it', () => {
    expect(ran('tests')).toMatchObject({ stopped: 'finished', nameTheLoop: 0, visits: 1, marks: [] })
  })

  it('goes round a loop that the same connect made a hand-off, within the bound of laps, and gives up', () => {
    const round = ran('merge', { factory: { role: 'flow' } })
    expect(round.roles).toEqual(['flow'])
    expect(round.visits).toBe(SINGLE_LAPS)
    expect(round.marks).toEqual([`The work came to Merge a fourth time and gave up: give Merge a number of laps, or the loop a way out.`])
  })

  it('ends where updateConnector made a loop of a stored hand-off: round it within the bound of laps on a shape with no other way on, and not at all on one that has one', () => {
    expect(broughtOnto('merge', 'tests', 'flow')).toEqual({
      roles: ['flow'],
      stopped: 'finished',
      nameTheLoop: SINGLE_LAPS,
      visits: SINGLE_LAPS,
      marks: ['The work came to Merge a fourth time and gave up: give Merge a number of laps, or the loop a way out.'],
    })
    expect(broughtOnto('tests', 'merge', 'flow')).toEqual({ roles: ['flow'], stopped: 'finished', nameTheLoop: 0, visits: 1, marks: [] })
  })

  it('ends where updateConnector made a loop of a stored call: the fourth call in a row gives up', () => {
    expect(broughtOnto('tests', 'merge', 'call')).toEqual({
      roles: ['call'],
      stopped: 'finished',
      nameTheLoop: 6,
      visits: SINGLE_LAPS,
      marks: ['Calls lead round in a circle back to Tests: the fourth in a row gave up. Take one call out of the circle.'],
    })
  })

  it('ends where the same connect made the loop a call of the shape to itself', () => {
    const called = ran('tests', { factory: { role: 'call' } })
    expect(called.roles).toEqual(['call'])
    expect(called.stopped).toBe('finished')
    expect(called.marks).toEqual(['Calls lead round in a circle back to Tests: the fourth in a row gave up. Take one call out of the circle.'])
  })
})
