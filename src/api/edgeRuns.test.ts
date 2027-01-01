import { describe, expect, it } from 'vitest'
import { exampleDocument, examples } from '../samples/list'
import type { ArchDocument } from '../model/types'
import { openLaidApart } from '../model/layersApart'
import { checkReport } from './check'
import type { CheckNote, Leg } from './check'
import { metIn, planTidy, tidied, TIDY_WEIGHTS } from './connectorTidy'
import { edgeRunsIn, runsAlongEdge } from './edgeRuns'
import { applyOps, createFromOps } from './ops'

/**
 * A connector that runs along the edge of a shape that it does not join: how it is found, what the check notes of it
 * and that a tidy leads it clear. The drawings are of a made-up bicycle shed.
 */

const BENCH = { minX: 0, maxX: 200, minZ: 0, maxZ: 80 }
const down = (line: number, from = -100, to = 300): Leg => ({ horizontal: false, line, from, to })
const across = (line: number, from = -100, to = 300): Leg => ({ horizontal: true, line, from, to })

describe('a line and the edge of a shape', () => {
  it.each([
    ['on the left edge', down(0)],
    ['on the right edge', down(200)],
    ['on the upper edge', across(0)],
    ['on the lower edge', across(80)],
    ['the width of a line outside', down(-3)],
    ['a little under the edge, where it is not through the shape yet', down(4)],
    ['along the last of the edge and past the corner', down(0, 70, 300)],
  ])('%s: it runs along the edge', (_, leg) => {
    expect(runsAlongEdge([leg], BENCH)).toBe(true)
  })

  it.each([
    ['further outside', down(-4)],
    ['through the shape', down(100)],
    ['past it, on the same line', down(0, 80, 300)],
    ['at the corner alone', down(0, 73, 300)],
  ])('%s: it does not', (_, leg) => {
    expect(runsAlongEdge([leg], BENCH)).toBe(false)
  })
})

const box = (id: string, label: string, x: number, z: number, width = 160) => ({ op: 'addShape', id, kind: 'box', label, position: { x, z }, size: { width, depth: 80 } })
/** The desk stands over the book, and the line between them goes down the left edge of the bench. */
const shed = (...more: object[]): ArchDocument =>
  createFromOps('Shed', [box('desk', 'Desk', -140, 140), box('bench', 'Bench', -20, 340, 200), box('book', 'Book', -120, 620), { op: 'connect', id: 'e1', from: 'desk', to: 'book', fromSide: 's', toSide: 'n', waypoints: [{ x: -140, z: 240 }, { x: -120, z: 240 }] }, ...more] as never).doc
const notes = (doc: ArchDocument): CheckNote[] => (checkReport(doc).notes ?? []).filter(({ kind }) => kind === 'along-edge')
const said = ({ message }: CheckNote): object | null => {
  const found = /Send (\{.*\}): it leads the connector clear\.$/.exec(message)
  return found && (JSON.parse(found[1]) as object)
}

describe('the note of a connector along the edge of a shape', () => {
  it('names the connector and the shape, is nothing to fix, and its operation leads the connector clear', () => {
    const doc = createFromOps('Shed', [box('desk', 'Desk', -120, 140), box('bench', 'Bench', -20, 340, 200), box('book', 'Book', -120, 620), { op: 'connect', id: 'e1', from: 'desk', to: 'book', fromSide: 's', toSide: 'n', waypoints: [{ x: -120, z: 240 }] }] as never).doc
    const [note, ...others] = notes(doc)
    expect(others).toEqual([])
    expect(checkReport(doc).findings).toEqual([])
    expect(note).toMatchObject({ kind: 'along-edge', shapes: ['bench'], connectors: ['e1'] })
    expect(note.message).toMatch(/^Connector e1 \("Desk" \(desk\) to "Book" \(book\)\) runs along the edge of "Bench" \(bench\), which it does not join, so it seems to come out of that shape\. /)
  })

  it('has an operation that was tried where another side is clear', () => {
    const doc = shed()
    const [note] = notes(doc)
    const operation = said(note)
    expect(operation).toMatchObject({ op: 'updateConnector', connector: 'e1' })
    const after = applyOps(doc, [operation] as never).doc
    expect(notes(after)).toEqual([])
    expect(checkReport(after).findings).toEqual([])
  })

  it('is none for a shape that the connector joins, nor for a curve', () => {
    const doc = shed()
    expect(notes(applyOps(doc, [{ op: 'updateConnector', connector: 'e1', routing: 'curved' }] as never).doc)).toEqual([])
    expect(edgeRunsIn(doc).map(({ shape }) => shape)).toEqual(['bench'])
  })
})

/** The desk, a bench and a shelf on the way to the book, and a rack whose wire to the bench closes the way round on the right. Each way round on the left takes the room of the wide arrowhead. */
const crowdedShed = (): ArchDocument =>
  createFromOps('Shed', [
    box('desk', 'Desk', -140, 140), box('bench', 'Bench', -40, 260, 200), box('shelf', 'Shelf', -240, 370, 200), box('book', 'Book', -240, 900), box('rack', 'Rack', 600, 260),
    { op: 'connect', id: 'e1', from: 'desk', to: 'book', style: { width: 8 } }, { op: 'connect', id: 'e2', from: 'rack', to: 'bench' },
  ] as never).doc

/** The desk straight over the book, and the line between them on the left edge of the bench. */
const facing = (...more: object[]): ArchDocument =>
  createFromOps('Shed', [box('desk', 'Desk', -120, 140), box('bench', 'Bench', -20, 340, 200), box('book', 'Book', -120, 620), { op: 'connect', id: 'e1', from: 'desk', to: 'book' }, ...more] as never).doc
const RACK = box('rack', 'Rack', 600, 340)
const WIRE = { op: 'connect', id: 'e2', from: 'rack', to: 'bench' }
const WIDE = { op: 'updateConnector', connector: 'e1', style: { width: 8 } }

describe('a tidy', () => {
  it('leads a connector clear of the edge that it runs along', () => {
    const doc = shed()
    expect(metIn(doc).alongEdge).toBe(1)
    const after = tidied(doc, planTidy(doc, ['e1'], false))
    expect(metIn(after)).toEqual({ crossings: 0, joins: 0, cramped: 0, alongEdge: 0 })
  })

  it('leaves a connector along two edges where every way clear of them crosses another or takes the room of its arrowhead', () => {
    const doc = crowdedShed()
    const along = { crossings: 0, joins: 0, cramped: 0, alongEdge: 2 }
    expect(metIn(doc)).toEqual(along)
    for (const whole of [false, true]) expect(metIn(tidied(doc, planTidy(doc, ['e1'], whole)))).toEqual(along)
  })

  it.each([false, true])('leads a straight connector between two that face each other clear of the edge, everything selected: %s', (whole) => {
    const doc = facing()
    expect(metIn(doc).alongEdge).toBe(1)
    expect(metIn(tidied(doc, planTidy(doc, ['e1'], whole)))).toEqual({ crossings: 0, joins: 0, cramped: 0, alongEdge: 0 })
  })

  it.each([
    ['another side', facing(), 'fromSide'],
    ['another side, away from a wire', facing(RACK, WIRE), 'fromSide'],
    ['bend points', facing(RACK, WIRE, WIDE), 'waypoints'],
  ])('leaves a connector where the operation of the check led it clear, by %s', (_, doc, by) => {
    const operation = said(notes(doc)[0])
    expect(operation).toHaveProperty(by)
    const cured = applyOps(doc, [operation] as never).doc
    expect(metIn(cured).alongEdge).toBe(0)
    const after = applyOps(cured, [{ op: 'layout', connectorsOnly: true }]).doc
    expect(after.edges).toEqual(cured.edges)
    expect(notes(after)).toEqual([])
  })

  it.each([
    ['crosses another connector', 'e', { crossings: 1, cramped: 0 }],
    ['takes the room of its arrowhead', 'w', { crossings: 0, cramped: 1 }],
  ])('gives a side back that %s', (_, side, costs) => {
    const doc = facing(RACK, WIRE, WIDE, { op: 'updateConnector', connector: 'e1', fromSide: side, toSide: side })
    expect(metIn(doc)).toMatchObject({ ...costs, alongEdge: 0 })
    expect(metIn(tidied(doc, planTidy(doc, ['e1'], false)))).toEqual({ crossings: 0, joins: 0, cramped: 0, alongEdge: 1 })
  })

  it('takes no crossing and no arrowhead without room for it', () => {
    expect(TIDY_WEIGHTS.alongEdge).toBeLessThan(TIDY_WEIGHTS.cramped)
    expect(TIDY_WEIGHTS.cramped).toBeLessThan(TIDY_WEIGHTS.crossing)
  })
})

it('no example that comes with the app has a connector along the edge of a shape', () => {
  expect(examples().filter((example) => edgeRunsIn(openLaidApart(exampleDocument(example))).length > 0).map(({ id }) => id)).toEqual([])
})
