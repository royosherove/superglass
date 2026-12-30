import { describe, expect, it } from 'vitest'
import { resolveEdgeFactory } from '../model/factory'
import type { ArchDocument, LinkRole } from '../model/types'
import { READ_AS_WRITTEN, readAgain } from '../testing/readAgain'
import { describeFactory } from './factoryText'
import { applyOps } from './ops'
import { bakery, emptyBakery, OVEN } from './testing/bakeryOfParts'

/** Connectors at a shape that takes no part in a run: why they are dotted, and what becomes of them once the shape says what it is. */

const roles = (doc: ArchDocument): Record<string, LinkRole> => Object.fromEntries(Object.values(doc.edges).map((edge) => [edge.id, resolveEdgeFactory(doc, edge).role]))
const lines = (doc: ArchDocument) => Object.fromEntries(Object.values(doc.edges).map(({ id, style, flow }) => [id, { style, off: flow?.enabled === false }]))
const ALL = ['oven', 'counter', 'van']
/** The operation that says of every figure of the bakery what it is. */
const SAY = { op: 'updateWhere', shapes: { kind: 'art' }, set: { concept: 'service', parts: 'keep' } }
const STORY = { op: 'setScenario', scenario: 'One loaf', steps: [{ hop: 'bake' }, { hop: 'serve' }, { hop: 'carry' }] }

/** An order and an oven of parts, and the answer of the batch that joins them with `connect`. */
const joined = (connect: object = {}, oven: object = { parts: OVEN }) =>
  applyOps(emptyBakery(), [
    { op: 'addShape', id: 'order', label: 'Order', concept: 'step' },
    { op: 'addShape', id: 'oven', label: 'Oven', ...oven },
    { op: 'connect', id: 'e1', from: 'order', to: 'oven', ...connect },
    { op: 'connect', id: 'e2', from: 'oven', to: 'order', ...connect },
  ])

describe('a batch that draws connectors to a shape that takes no part in a run', () => {
  it('says once which are relations, which shape is the cause and the two ways on', () => {
    expect(joined().warnings).toEqual([
      'e1, e2 are relations, drawn dotted with no heads: "Oven" takes no part in a run. If something travels there, give it a "concept" with "parts": "keep" (updateShape). For a plain arrow that carries nothing: updateConnector with "style": { "dash": "solid", "arrowEnd": "arrow" }.',
    ])
  })

  it.each([
    ['a shape that takes part', {}, { parts: OVEN, concept: 'service' }],
    ['a note', {}, { kind: 'note' }],
    ['a shape that a role keeps out of a run', {}, { parts: OVEN, factory: { role: 'none' } }],
    ['a connector of which the look is said', { style: { dash: 'solid', arrowEnd: 'arrow' } }, { parts: OVEN }],
    ['a connector of which the role is said', { factory: { role: 'link' } }, { parts: OVEN }],
  ])('says nothing of %s', (_what, connect, oven) => {
    expect(joined(connect, oven).warnings).toEqual([])
  })

  it('says nothing where a later operation of the batch says what the shape is', () => {
    const { doc, warnings } = applyOps(emptyBakery(), [
      { op: 'addShape', id: 'order', concept: 'step' },
      { op: 'addShape', id: 'oven', label: 'Oven', parts: OVEN },
      { op: 'connect', id: 'e1', from: 'order', to: 'oven' },
      { op: 'updateShape', shape: 'oven', concept: 'service', parts: 'keep' },
    ])
    expect(warnings).toEqual([])
    expect(roles(doc)).toEqual({ e1: 'flow' })
  })
})

describe('the connectors at a shape that says what it is after they were drawn', () => {
  it('are what they would have been had it said so first: the role, the look and the data flow', () => {
    const first = bakery({ oven: 'service', counter: 'service', van: 'service' })
    const { doc, results } = applyOps(bakery(), [SAY])
    expect(roles(doc)).toEqual(roles(first))
    expect(lines(doc)).toEqual(lines(first))
    expect(results[0].say).toBe('3 connectors at "Oven", "Counter", "Van" carry work now; they were relations while the shapes took no part in a run: bake, serve, carry.')
  })

  it('carry the story', () => {
    expect(applyOps(bakery(), [SAY, STORY]).warnings).toEqual([])
  })

  it('turn for a role as for a concept, one operation at a time, and the answer names them', () => {
    let doc = bakery()
    const said: unknown[] = []
    for (const shape of ALL) {
      const next = applyOps(doc, [{ op: 'updateShape', shape, factory: { role: 'work' } }])
      doc = next.doc
      said.push(next.results[0].say)
    }
    expect(roles(doc)).toEqual({ bake: 'flow', serve: 'flow', carry: 'flow' })
    expect(said).toEqual([
      '1 connector at "Oven" carries work now; it was a relation while the shape took no part in a run: bake.',
      '1 connector at "Counter" carries work now; it was a relation while the shape took no part in a run: serve.',
      '1 connector at "Van" carries work now; it was a relation while the shape took no part in a run: carry.',
    ])
  })

  it('stay as they are for a person who works in Basic', () => {
    const doc = bakery()
    const { doc: after, results } = applyOps(doc, [SAY], { interface: 'basic' })
    expect(after.edges).toEqual(doc.edges)
    expect(results[0].say).toBeUndefined()
  })
})

describe('a connector whose look somebody gave it', () => {
  const styled = (ops: object[]) => applyOps(applyOps(bakery(), ops).doc, [SAY])

  it.each([
    ['its dots were said as it was drawn', { op: 'connect', id: 'own', from: 'order', to: 'van', style: { dash: 'dotted' } }, 'own'],
    ['its dots were said later', { op: 'updateConnector', connector: 'bake', style: { dash: 'dotted' } }, 'bake'],
    ['its dots were said by a rule', { op: 'updateWhere', connectors: { from: { concept: 'step' } }, set: { style: { dash: 'dotted' } } }, 'bake'],
    ['its width was said', { op: 'updateConnector', connector: 'bake', style: { width: 6 } }, 'bake'],
    ['it is dashed', { op: 'updateConnector', connector: 'bake', style: { dash: 'dashed' } }, 'bake'],
  ])('stays, and the answer names it, where %s', (_how, op, id) => {
    const before = applyOps(bakery(), [op]).doc
    const { doc, results } = styled([op])
    expect(doc.edges[id]).toEqual(before.edges[id])
    expect(results[0].say).toContain(`${id} keeps the look or the data flow it was given and stays a relation: updateConnector with "factory": { "role": "flow" } makes it carry work.`)
    expect(readAgain(before)).toMatchObject(READ_AS_WRITTEN)
  })

  it('keeps a head and a colour that were said, and its dots, which the app chose, go', () => {
    const { doc } = styled([{ op: 'updateConnector', connector: 'bake', style: { arrowEnd: 'dot', color: '#2f7d5b' } }])
    expect(doc.edges.bake.style).toMatchObject({ dash: 'solid', arrowEnd: 'dot', color: '#2f7d5b' })
    expect(roles(doc).bake).toBe('flow')
  })

  it('leaves the mark off every other connector', () => {
    const doc = applyOps(bakery({ oven: 'service' }), [
      { op: 'connect', id: 'dots', from: 'order', to: 'oven', style: { dash: 'dotted' } },
      { op: 'connect', id: 'dashes', from: 'order', to: 'van', style: { dash: 'dashed' } },
    ]).doc
    expect(Object.values(doc.edges).filter((edge) => 'dashSaid' in edge)).toEqual([])
    const dotted = applyOps(doc, [{ op: 'updateConnector', connector: 'dashes', style: { dash: 'dotted' } }]).doc
    expect(dotted.edges.dashes.dashSaid).toBe(true)
    expect('dashSaid' in applyOps(dotted, [{ op: 'updateConnector', connector: 'dashes', style: { dash: 'solid' } }]).doc.edges.dashes).toBe(false)
  })
})

describe('a step of a story along a relation', () => {
  it('says that a shape takes no part in a run, and which operation says what it is', () => {
    const { doc, warnings } = applyOps(bakery({ counter: 'service', van: 'service' }), [STORY])
    expect(warnings[0]).toBe(
      'Scenario "One loaf": Step 1 goes along a connector of Oven, which takes no part in a run, so nothing travels along it: let Oven take part, or choose another connector. ' +
        'To let "Oven" take part in a run: { "op": "updateShape", "shape": "oven", "factory": { "role": "work" } }. In place of "factory", "concept": "…", "parts": "keep" also says what it is.',
    )
    expect(describeFactory(doc)).toContain('{ "op": "updateShape", "shape": "oven", "factory": { "role": "work" } }')
  })

  it('says the operation on the connector where both its shapes take part', () => {
    const { warnings } = applyOps(bakery({ oven: 'service', counter: 'service', van: 'service' }), [{ op: 'updateConnector', connector: 'serve', factory: { role: 'link' } }, STORY])
    expect(warnings[0]).toContain('To let work travel along serve: { "op": "updateConnector", "connector": "serve", "factory": { "role": "flow" } }, or "call" for a question that is answered.')
  })

  it('that starts at a shape which takes no part names the shape and the operation, and with it sent the story goes on', () => {
    const from = { op: 'setScenario', scenario: 'One loaf', starts: [{ at: 'oven' }] }
    const { doc, warnings } = applyOps(bakery({ counter: 'service', van: 'service' }), [from])
    const LETS = '{ "op": "updateShape", "shape": "oven", "factory": { "role": "work" } }'
    expect(warnings).toEqual([expect.stringContaining(`starts work at Oven, which takes no part in a run: choose a shape that does. To let "Oven" take part in a run: ${LETS}.`)])
    expect(describeFactory(doc)).toContain(LETS)
    expect(applyOps(doc, [JSON.parse(LETS) as { op: string }, { ...STORY, steps: [{ hop: 'serve' }, { hop: 'carry' }] }]).warnings).toEqual([])
  })

  it('names operations that do what they say', () => {
    const { warnings } = applyOps(bakery({ counter: 'service', van: 'service' }), [STORY, { op: 'updateShape', shape: 'oven', concept: 'service', parts: 'keep' }])
    expect(warnings).toEqual([])
  })
})
