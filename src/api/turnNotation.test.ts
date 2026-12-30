import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { runsFrom } from '../model/factory'
import type { ArchDocument, NodeItem } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { loadSample, SAMPLES } from '../samples'
import { applyOps } from './ops'
import { LEFT_NAMED, MAP_MOST } from './turnNotation'

/** The operation `setNotation`, on a bakery: what turns, what stays and is named, and the way back. */

const bakery = (): ArchDocument =>
  applyOps(createDocument('Bakery'), [
    { op: 'addShape', id: 'baker', concept: 'user', label: 'Baker' },
    { op: 'addShape', id: 'till', concept: 'service', label: 'Till' },
    { op: 'addShape', id: 'ledger', concept: 'database', label: 'Ledger' },
    { op: 'addShape', id: 'orders', concept: 'queue', label: 'Orders' },
    { op: 'addShape', id: 'oven', concept: 'aws-lambda', label: 'Oven' },
    { op: 'addShape', id: 'nightly', concept: 'schedule', label: 'Nightly' },
    { op: 'addShape', id: 'note', kind: 'box', label: 'By hand' },
    { op: 'connect', id: 'sells', from: 'baker', to: 'till' },
    { op: 'connect', id: 'keeps', from: 'till', to: 'ledger' },
    { op: 'createSubDiagram', shape: 'oven', name: 'Inside the oven' },
    { op: 'addShape', id: 'heat', concept: 'service', label: 'Heat', diagram: 'Inside the oven' },
  ]).doc

const turn = (doc: ArchDocument, over: Record<string, unknown>) => applyOps(doc, [{ op: 'setNotation', ...over }])
const said = (doc: ArchDocument, over: Record<string, unknown>): string => turn(doc, over).results[0].say ?? ''
const refused = (over: Record<string, unknown>, doc = bakery()): string => {
  try {
    turn(doc, over)
  } catch (error) {
    return (error as Error).message
  }
  return ''
}
const inside = (doc: ArchDocument): Record<string, NodeItem> => Object.values(doc.diagrams ?? {})[0].nodes
const concepts = (nodes: Record<string, NodeItem>): Record<string, string | undefined> => Object.fromEntries(Object.values(nodes).map(({ id, concept }) => [id, concept]))

describe('setNotation', () => {
  it('writes every diagram as a C4 model: names, places and connectors stay, and each shape says what it was', () => {
    const before = bakery()
    const { doc, results } = turn(before, { to: 'c4' })
    expect(concepts(doc.nodes)).toEqual({ baker: 'c4-person', till: 'c4-container', ledger: 'c4-database', orders: 'c4-queue', oven: 'c4-software-system', nightly: 'schedule', note: undefined })
    expect(concepts(inside(doc))).toEqual({ heat: 'c4-container' })
    expect(doc.edges).toEqual(before.edges)
    for (const node of Object.values(doc.nodes)) {
      const { label, position, concept } = before.nodes[node.id]
      expect(node).toMatchObject({ label, position })
      expect(runsFrom(node).concept).toBe(concept)
    }
    expect(results[0].ids).toEqual(['baker', 'till', 'ledger', 'orders', 'oven', 'heat'])
  })

  it('says what turned by its roles, names what stays, and says what to send next', () => {
    expect(said(bakery(), { to: 'c4' })).toBe(
      'Notation C4 model: 6 of 8 shapes in 2 diagrams turned: 1 person, 3 apps, 1 store, 1 queue. Names, places and connectors stay. 2 stay as they are. ' +
        'No counterpart: "Nightly" (nightly, schedule), "By hand" (note, a plain box). To choose one: "map": { "schedule": "c4-container" }. ' +
        'A plain outline takes a "concept" with updateShape; then send this again. Some changed size: run check. To turn it back: "to": "none".',
    )
  })

  it('turns by "map" what the table has no counterpart for, and what it has another one for', () => {
    const { doc, warnings } = turn(bakery(), { to: 'threat', map: { schedule: 'threat-external-entity', queue: 'threat-process' } })
    expect(doc.nodes.nightly).toMatchObject({ concept: 'threat-external-entity', was: 'schedule' })
    expect(doc.nodes.orders).toMatchObject({ concept: 'threat-process', was: 'queue' })
    expect(warnings).toEqual([])
  })

  it('turns one diagram alone, by its name and "root" for the main one', () => {
    const one = turn(bakery(), { to: 'c4', diagram: 'Inside the oven' }).doc
    expect([one.nodes.till.concept, inside(one).heat.concept]).toEqual(['service', 'c4-container'])
    const main = turn(bakery(), { to: 'c4', diagram: 'root' }).doc
    expect([main.nodes.till.concept, inside(main).heat.concept]).toEqual(['c4-container', 'service'])
  })

  it('goes from C4 to a threat model as straight from the drawing, and back to it', () => {
    const before = bakery()
    const c4 = turn(before, { to: 'c4' }).doc
    expect(turn(c4, { to: 'threat' }).doc).toEqual(turn(before, { to: 'threat' }).doc)
    const back = turn(turn(c4, { to: 'threat' }).doc, { to: 'none' })
    expect(back.doc).toEqual(before)
    expect(back.results[0].say).toBe('6 shapes are what they were again.')
  })

  it('makes a service of AWS one again, and asks which one a shape of no service is', () => {
    const c4 = turn(bakery(), { to: 'c4' }).doc
    const { doc, results } = turn(c4, { to: 'aws', map: { queue: 'aws-simple-queue-service' } })
    expect(doc.nodes.oven.concept).toBe('aws-lambda')
    expect(doc.nodes.oven.was).toBeUndefined()
    expect(doc.nodes.orders).toMatchObject({ concept: 'aws-simple-queue-service', was: 'queue' })
    expect(results[0].say).toContain('No service of AWS is said for: "Baker" (baker, user), "Till" (till, service), "Ledger" (ledger, database)')
    expect(results[0].say).toContain('"map": { "service": "aws-lambda" }')
  })

  it('says so where nothing turned', () => {
    expect(said(bakery(), { to: 'none' })).toBe('No shape has another notation: nothing changed.')
    expect(said(createDocument('Empty'), { to: 'c4' })).toBe('There is no shape here to turn: nothing changed.')
    expect(said(turn(bakery(), { to: 'c4' }).doc, { to: 'c4' })).toMatch(/^Notation C4 model: no shape turned\. 6 are written so already\. 2 stay as they are\./)
  })

  it('names so many of those that stay, from every cause, and counts the rest', () => {
    const many = applyOps(bakery(), Array.from({ length: 30 }, (_, at) => ({ op: 'addShape', id: `s${at}`, concept: 'schedule', label: `Round ${at}` }))).doc
    const drawn = applyOps(many, [{ op: 'addShape', id: 'crest', artSvg: '<svg viewBox="0 0 8 8"><rect width="8" height="8" fill="#123456"/></svg>', label: 'Crest' }]).doc
    const say = said(drawn, { to: 'c4' })
    expect(say).toContain('33 stay as they are.')
    expect(say.match(/"[^"]*" \(/g)).toHaveLength(LEFT_NAMED)
    expect(say).toContain(' 25 more.')
    expect(say).toContain('A figure, a picture or an outline of their own: "Crest" (crest')
  })

  it('says the key of a threat model once, where the drawing has none', () => {
    expect(said(bakery(), { to: 'threat' })).toContain('{ "op": "addShape", "concept": "threat-legend" }')
    const keyed = applyOps(bakery(), [{ op: 'addShape', concept: 'threat-legend' }]).doc
    expect(said(keyed, { to: 'threat' })).not.toContain('threat-legend" }')
    expect(said(bakery(), { to: 'c4' })).not.toContain('key')
  })

  it('names a shape that would lose a change of a later phase, and knows the words of "map" that only a later phase has', () => {
    const doc = structuredClone(applyOps(createDocument('Orders'), [{ op: 'addShape', id: 'orders', concept: 'service', label: 'Orders' }]).doc)
    doc.phases = [{ id: 'p1', name: 'Now' }, { id: 'p2', name: 'Next' }]
    doc.nodes.orders.later = [{ from: 'p2', concept: 'c4-container' }]
    expect(said(doc, { to: 'c4' })).toContain('Turned, they would lose what they say of a later phase: "Orders" (orders, service).')
    expect(turn(doc, { to: 'c4', map: { 'c4-container': 'c4-component' } }).warnings).toEqual([])
  })

  it('warns of a word of "map" that no shape here was', () => {
    expect(turn(bakery(), { to: 'c4', map: { cache: 'c4-database' } }).warnings.join()).toContain('"map" names what no shape here was: "cache"')
  })

  it('keeps a colour and a size that somebody set, there and back, in a look too', () => {
    const own = applyOps(bakery(), [{ op: 'updateShape', shape: 'till', style: { fill: '#123456' }, size: { width: 333 } }]).doc
    const dark = applyOps(own, [{ op: 'setSettings', palette: 'dark' }]).doc
    const c4 = turn(dark, { to: 'c4' }).doc
    expect(c4.nodes.till).toMatchObject({ style: { fill: '#123456' }, size: { width: 333 } })
    expect(turn(c4, { to: 'none' }).doc.nodes).toEqual(dark.nodes)
    expect(applyOps(c4, [{ op: 'setSettings', palette: 'none' }]).doc.nodes).toEqual(turn(own, { to: 'c4' }).doc.nodes)
  })

  it('brings each example back to the drawing it was, through its file too', () => {
    for (const { id } of SAMPLES) {
      const before = applyOps(loadSample(id) as ArchDocument, [{ op: 'setNotation', to: 'none' }]).doc
      const c4 = parseDocument(serializeDocument(turn(before, { to: 'c4' }).doc)).doc
      expect(turn(turn(c4, { to: 'threat' }).doc, { to: 'none' }).doc.nodes, id).toEqual(before.nodes)
    }
  })
})

describe('setNotation is refused, and nothing changes', () => {
  it.each([
    ['with no notation', {}, /"to" is required\. Notations: "c4" \(C4 model\), "threat" \(threat model\), "plain" \(plain shapes\), "aws" \(AWS services\), "none" \(as it was\)\.$/],
    ['for a notation there is not', { to: 'uml' }, /"to" "uml" is not a notation\. Notations: "c4"/],
    ['for a word of an object that every object has', { to: 'constructor' }, /"to" "constructor" is not a notation/],
    ['for a map that is a list', { to: 'c4', map: ['schedule'] }, /"map" must be an object .* not a list\.$/],
    ['for a map that says a number', { to: 'c4', map: { schedule: 4 } }, /"map" gives "schedule" 4: give the id of a shape of the catalogue\.$/],
    ['for a shape that is in no catalogue', { to: 'c4', map: { schedule: 'c4-job' } }, /"map" gives "schedule" "c4-job" is not in the catalogue/],
    ['for a shape that nothing can have been', { to: 'c4', map: { skedule: 'c4-container' } }, /"map" names "skedule" is not in the catalogue/],
    ['for a map on the way back', { to: 'none', map: { schedule: 'c4-container' } }, /leave "map" out\.$/],
    ['for a field that it has not', { to: 'c4', everywhere: true }, /everywhere/],
  ])('%s', (_name, over, says) => expect(refused(over)).toMatch(says))

  it('for more pairs than one operation takes', () => {
    const map = Object.fromEntries(Array.from({ length: MAP_MOST + 1 }, (_, at) => [`w${at}`, 'c4-container']))
    expect(refused({ to: 'c4', map })).toMatch(/holds 201 pairs, and one operation takes 200/)
  })

  it('where a shape that is connected to itself would become a zone', () => {
    const looped = applyOps(bakery(), [{ op: 'connect', from: 'till', to: 'till' }]).doc
    expect(refused({ to: 'c4', map: { service: 'c4-boundary' } }, looped)).toMatch(/would leave a zone connected to itself/)
  })

  it('and an icon set of that name says which operation writes a notation', () => {
    expect(() => applyOps(bakery(), [{ op: 'setSettings', shapeTheme: 'c4' }])).toThrow(/"c4" is a notation, not an icon set: \{ "op": "setNotation", "to": "c4" \}\./)
  })
})
