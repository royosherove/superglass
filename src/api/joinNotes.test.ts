import { describe, expect, it } from 'vitest'
import type { ArchDocument } from '../model/types'
import { loadSample } from '../samples'
import { examples } from '../samples/list'
import { checkDiagram, checkReport, describeCheck } from './check'
import type { CheckNote } from './check'
import { findingsApart } from './findingsApart'
import { applyOps, createFromOps } from './ops'
import { shelves } from './testing/shelfDrawings'

/**
 * The check names two connectors that meet at a shape so that one is taken for the other, and the operation that
 * leads them apart. Each operation is sent to the letter here. The words are of a made-up bakery.
 */

const notes = (doc: ArchDocument, diagram?: string): CheckNote[] => (checkReport(doc, diagram ? { diagram } : {}).notes ?? []).filter(({ kind }) => kind === 'joined-in-words' || kind === 'joined-at-end')
/** The operation that a note ends in. */
const said = ({ message }: CheckNote): object | null => (/Send (\{.*\}): it leads the two apart\.$/.exec(message) ? (JSON.parse(/Send (\{.*\}): it/.exec(message)![1]) as object) : null)
const send = (doc: ArchDocument, operations: object[]): ArchDocument => applyOps(doc, operations as never).doc

const box = (id: string, label: string, x: number, z: number) => ({ op: 'addShape', id, kind: 'box', label, position: { x, z }, size: { width: 100, depth: 80 } })
/** The flour comes down onto the line from the oven to the counter, in the middle of the word on it. */
const flour = (): object[] => [
  box('oven', 'Oven', 0, 0),
  box('counter', 'Counter', 400, 0),
  box('mill', 'Mill', 0, -300),
  { op: 'connect', id: 'e1', from: 'oven', to: 'counter', label: 'bread', fromSide: 'e', toSide: 'w' },
  { op: 'connect', id: 'e2', from: 'mill', to: 'counter', fromSide: 'e', toSide: 'w' },
]
/** The crumbs leave the counter where the bread arrives. */
const crumbs = (): object[] => [
  { op: 'addLayer', name: 'Yard', where: 'below' },
  box('oven', 'Oven', 0, 0),
  box('counter', 'Counter', 400, 0),
  { ...box('bin', 'Bin', 160, 300), layer: 'Yard' },
  { op: 'connect', id: 'e1', from: 'oven', to: 'counter', fromSide: 'e', toSide: 'w' },
  { op: 'connect', id: 'e2', from: 'counter', to: 'bin', fromSide: 'w', toSide: 'e' },
]
const made = (ops: object[]): ArchDocument => createFromOps('Bakery', ops as never).doc

describe('the note of a connector that comes onto the line of another under its words', () => {
  it('names both, their ids and their shape, and its operation leads them apart', () => {
    const doc = made(flour())
    const [note, ...others] = notes(doc)
    expect(others).toEqual([])
    expect(note).toMatchObject({ kind: 'joined-in-words', connectors: ['e2', 'e1'], shapes: ['counter'] })
    expect(note.message).toMatch(/^Connector e2 \("Mill" \(mill\) to "Counter" \(counter\)\) comes onto the line of e1 "bread" \("Oven" \(oven\) to "Counter" \(counter\)\) under the words of that one, so it seems to end at them\. Send \{"op":"updateConnector","connector":"e2","toSide":"n"\}: it leads the two apart\.$/)
    const after = send(doc, [said(note)!])
    expect(notes(after)).toEqual([])
    expect(checkDiagram(after)).toEqual([])
  })
})

describe('the note of a connector that arrives beside another that leaves, the two on one line further on', () => {
  it('says so, and its operation leads them apart', () => {
    const doc = made([
      box('mill', 'Mill', 300, -300),
      box('oven', 'Oven', 0, 0),
      box('counter', 'Counter', 300, 300),
      { op: 'connect', id: 'e1', from: 'mill', to: 'oven', fromSide: 's', toSide: 'e' },
      { op: 'connect', id: 'e2', from: 'oven', to: 'counter', fromSide: 'e', toSide: 'n' },
    ])
    const [note, ...others] = notes(doc)
    expect(others).toEqual([])
    expect(note).toMatchObject({ kind: 'joined-at-end', connectors: ['e1', 'e2'], shapes: ['oven'] })
    expect(note.message).toMatch(/^Connector e1 \(.*\) arrives at "Oven" \(oven\) on the side where e2 \(.*\) leaves it, and further on the two run along one line, so they read as one that passes the shape by\. Send /)
    expect(notes(send(doc, [said(note)!]))).toEqual([])
  })
})

describe('the note of a connector that arrives where another leaves', () => {
  it('names both, their ids and their shape, and its operation leads them apart', () => {
    const doc = made(crumbs())
    const [note, ...others] = notes(doc)
    expect(others).toEqual([])
    expect(note).toMatchObject({ kind: 'joined-at-end', connectors: ['e1', 'e2'], shapes: ['counter'] })
    expect(note.message).toMatch(/^Connector e1 \(.*\) arrives at "Counter" \(counter\) where e2 \(.*\) leaves it, so its arrowhead lies on the start of that line\. Send /)
    expect(notes(send(doc, [said(note)!]))).toEqual([])
  })

  it('drawn inside a shape, has the id of that diagram and so has its operation', () => {
    const outer = made([box('shop', 'Shop', 0, 0), { op: 'createSubDiagram', shape: 'shop', id: 'g1' }])
    const { layers, groundLayerId, nodes, edges } = made(crumbs())
    Object.assign(Object.values(outer.diagrams!)[0], { layers, groundLayerId, nodes, edges })
    const [note] = notes(outer)
    const [inside] = Object.keys(outer.diagrams!)
    expect(note.diagram).toBe(inside)
    expect(said(note)).toMatchObject({ op: 'updateConnector', diagram: inside })
    expect(notes(send(outer, [said(note)!]))).toEqual([])
  })
})

describe('the note of two connectors that turn away from each other on one line', () => {
  /** The bread goes up to the shop and the flour down to the cellar, both from the right and from one place on. */
  const forked = (): ArchDocument =>
    made([
      box('shop', 'Shop', 0, -300),
      box('cellar', 'Cellar', 0, 300),
      box('oven', 'Oven', 300, 0),
      box('mill', 'Mill', 300, 160),
      { op: 'connect', id: 'e1', from: 'oven', to: 'shop', fromSide: 'w', toSide: 's' },
      { op: 'connect', id: 'e2', from: 'mill', to: 'cellar', fromSide: 'w', toSide: 'n', waypoints: [{ x: 200, z: 160 }, { x: 200, z: 8 }, { x: 0, z: 8 }] },
    ])

  it('names both and their two shapes, and its operation leads them apart', () => {
    const doc = forked()
    const [note, ...others] = notes(doc)
    expect(others).toEqual([])
    expect(note).toMatchObject({ kind: 'joined-at-end', connectors: ['e1', 'e2'], shapes: ['shop', 'cellar'] })
    expect(note.message).toMatch(/^Connector e1 \(.*\) turns off to "Shop" \(shop\) on the line on which e2 \(.*\) turns off to "Cellar" \(cellar\), so the two read as one connector between these shapes with a head at each end\. Send /)
    const after = send(doc, [said(note)!])
    expect(notes(after)).toEqual([])
    expect(checkDiagram(after)).toEqual([])
  })
})

describe('the note of a connector that comes along the line on which another leaves', () => {
  it('names both and how far they go so, and its operation leads them apart', () => {
    const doc = made([
      box('oven', 'Oven', 0, 0),
      box('counter', 'Counter', 400, 0),
      box('bin', 'Bin', 120, 300),
      { op: 'connect', id: 'e1', from: 'oven', to: 'counter', fromSide: 'e', toSide: 'w' },
      { op: 'connect', id: 'e2', from: 'counter', to: 'bin', fromSide: 's', toSide: 'n', waypoints: [{ x: 400, z: 90 }, { x: 260, z: 90 }, { x: 260, z: 0 }, { x: 120, z: 0 }] },
    ])
    const [note, ...others] = notes(doc)
    expect(others).toEqual([])
    expect(note).toMatchObject({ kind: 'joined-at-end', connectors: ['e1', 'e2'], shapes: ['counter'] })
    expect(note.message).toMatch(/^Connector e1 \(.*\) comes to "Counter" \(counter\) along the line on which e2 \(.*\) leaves it, for 140 units, so the two read as one\. Send /)
    expect(notes(send(doc, [said(note)!]))).toEqual([])
    // Without its arrowhead it is one of two lines that share a stretch from the counter.
    expect(notes(send(doc, [{ op: 'updateConnector', connector: 'e1', style: { arrowEnd: 'none' } }]))).toEqual([])
  })

  it('is what no other cure brings about: the turn that is said lays neither along the line of a third', () => {
    const doc = made([
      ...crumbs(),
      box('shelf', 'Shelf', 100, -400),
      { op: 'connect', id: 'e3', from: 'counter', to: 'shelf', fromSide: 'e', toSide: 's', waypoints: [{ x: 480, z: 0 }, { x: 480, z: -68 }, { x: 100, z: -68 }] },
    ])
    const [note] = notes(doc)
    expect(note).toMatchObject({ kind: 'joined-at-end', connectors: ['e1', 'e2'] })
    expect(notes(send(doc, [said(note)!]))).toEqual([])
    expect(notes(send(doc, [{ op: 'updateConnector', connector: 'e1', toSide: 'n' }]))).toMatchObject([{ kind: 'joined-at-end', connectors: ['e1', 'e3'] }])
  })
})

it('is nothing to fix: it stands among what is noted, and the check counts no finding for it', () => {
  const doc = made(crumbs())
  const report = checkReport(doc)
  expect(report.findings).toEqual([])
  expect(describeCheck(report)).toMatch(/Noted, nothing to fix:\n(- .*\n)*- Connector e1 /)
  expect(checkReport(doc, {}, undefined, { notes: false }).notes ?? []).toEqual([])
})

it.each([44, 49, 65])('no operation brings anything to find that was not there, sent in order and sent alone (drawing %i)', (seed) => {
  const given = made(shelves(seed))
  let now = given
  const operations = notes(given).flatMap((note) => said(note) ?? [])
  expect(operations.length).toBeGreaterThan(0)
  for (const operation of operations) {
    const next = send(now, [operation])
    expect(findingsApart(checkReport(now).findings, checkReport(next).findings).more, JSON.stringify(operation)).toBe(false)
    expect(findingsApart(checkReport(given).findings, checkReport(send(given, [operation])).findings).more, JSON.stringify(operation)).toBe(false)
    now = next
  }
})

it('names five one by one and counts the rest', () => {
  const ops: object[] = [{ op: 'addLayer', name: 'Yard', where: 'below' }, box('counter', 'Counter', 0, 0), { ...box('bin', 'Bin', -300, 1200), layer: 'Yard' }, { op: 'connect', id: 'out', from: 'counter', to: 'bin', fromSide: 'w' }]
  for (let at = 0; at < 7; at++) ops.push(box(`oven${at}`, `Oven ${at}`, -500, (at - 3) * 200), { op: 'connect', id: `in${at}`, from: `oven${at}`, to: 'counter', fromSide: 'e', toSide: 'w' })
  const all = notes(made(ops))
  expect(all).toHaveLength(6)
  expect(all[5]).toMatchObject({ kind: 'joined-at-end', message: '2 more pairs of connectors meet so. Send the operations above, then check again.', connectors: ['in5', 'out', 'in6'], shapes: ['counter'] })
})

describe('in the examples that come with the app, with every connector back at the middle of its sides', () => {
  /** The drawing without the places along a side that its connectors say: some then meet in the middle. */
  const atTheMiddle = (doc: ArchDocument): ArchDocument => ({
    ...doc,
    edges: Object.fromEntries(Object.entries(doc.edges).map(([id, edge]) => [id, { ...edge, source: { ...edge.source, offset: undefined }, target: { ...edge.target, offset: undefined } }])),
  })
  const named = examples().flatMap(({ id }) => {
    const doc = atTheMiddle(loadSample(id) as ArchDocument)
    const found = notes(doc)
    return found.length > 0 ? [{ id, doc, found }] : []
  })

  it('the operations of the notes, sent together, leave fewer such meetings and no more to fix', () => {
    expect(named.length).toBeGreaterThan(0)
    for (const { id, doc, found } of named) {
      const operations = found.flatMap((note) => said(note) ?? [])
      const after = send(doc, operations)
      if (operations.length > 0) expect(notes(after).length, id).toBeLessThan(found.length)
      expect(checkReport(after).findings.length, id).toBeLessThanOrEqual(checkReport(doc).findings.length)
    }
  })
})
