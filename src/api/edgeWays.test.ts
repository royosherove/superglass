import { describe, expect, it } from 'vitest'
import { exactRoutes } from '../geometry/routing'
import type { ArchDocument, ID } from '../model/types'
import { checkReport } from './check'
import type { CheckNote, Finding } from './check'
import { checkSteps } from './checkBound'
import { edgeNotes } from './edgeNotes'
import { edgeRunsIn } from './edgeRuns'
import { laidBy, waysOf } from './edgeWays'
import type { Way } from './edgeWays'
import { findingsApart } from './findingsApart'
import { applyOps, createFromOps } from './ops'

/**
 * What the note of a connector along the edge of a shape names: an operation that brings nothing else to find, or what
 * helps where there is none. The drawings are of a made-up bicycle shop.
 */

const box = (id: string, label: string, x: number, z: number, width = 200) => ({ op: 'addShape', id, kind: 'box', label, position: { x, z }, size: { width, depth: 80 } })
const drawn = (operations: readonly object[]): ArchDocument => createFromOps('Shop', operations as never).doc
const along = (doc: ArchDocument): CheckNote[] => (checkReport(doc).notes ?? []).filter(({ kind }) => kind === 'along-edge')
const findings = (doc: ArchDocument): Finding[] => checkReport(doc).findings
const operationIn = ({ message }: CheckNote): Record<string, unknown> | null => {
  const found = /Send (\{"op".*\}): it (?:leads the connector clear|moves the shape off the line)\.$/.exec(message)
  return found && (JSON.parse(found[1]) as Record<string, unknown>)
}
const sent = (doc: ArchDocument, operation: object): ArchDocument => applyOps(doc, [operation] as never).doc

/** Shelves in rows with thirty connectors between them, by chance but the same each time. */
function shelves(seed: number): object[] {
  let at = seed
  const any = (count: number): number => {
    at = (at * 1103515245 + 12345) % 2147483648
    return Math.floor((at / 2147483648) * count)
  }
  const shapes = Array.from({ length: 24 }, (_, i) => box(`s${i}`, `Shelf ${i}`, (i % 5) * 240 + 20 * any(4), Math.floor(i / 5) * 160 + 20 * any(3), 120 + 20 * any(4)))
  const connectors = Array.from({ length: 30 }, (_, i) => {
    const from = any(24)
    return { op: 'connect', id: `c${i}`, from: `s${from}`, to: `s${(from + 1 + any(23)) % 24}` }
  })
  return [...shapes, ...connectors]
}

/** The line from the lamps to the pumps runs down the left edge of the till. */
const TILL = [box('till', 'Till', 340, 20, 160), box('pumps', 'Pumps', 120, 180), box('tyres', 'Tyres', 200, 320), box('lamps', 'Lamps', 140, 40), { op: 'connect', id: 'e1', from: 'lamps', to: 'pumps', fromSide: 'e' }, { op: 'connect', id: 'e2', from: 'tyres', to: 'lamps', fromSide: 'n' }]
const tillWays = (change: (doc: ArchDocument) => void = () => undefined): Way[] => {
  const doc = structuredClone(drawn(TILL))
  change(doc)
  const run = edgeRunsIn(doc, exactRoutes(doc)).find(({ shape }) => shape === 'till')!
  return [...waysOf(doc, run)]
}
const moves = (ways: readonly Way[]): Way[] => ways.filter((way) => 'shape' in way)
const bends = (ways: readonly Way[]): Way[] => ways.filter((way) => 'waypoints' in way)

describe('the operation that a note names', () => {
  it.each([16, 31, 33, 38])('brings nothing to find that was not there, sent in order and sent alone (drawing %i)', (seed) => {
    const given = drawn(shelves(seed))
    let now = given
    let named = 0
    for (const note of along(given)) {
      const operation = operationIn(note)
      if (!operation) continue
      named++
      expect(findingsApart(findings(given), findings(sent(given, operation))).more, note.message).toBe(false)
      const next = sent(now, operation)
      expect(findingsApart(findings(now), findings(next)).more, note.message).toBe(false)
      expect(edgeRunsIn(next).some(({ edge, shape }) => edge.id === note.connectors![0] && shape === note.shapes[0]), note.message).toBe(false)
      now = next
    }
    expect(named).toBeGreaterThan(0)
  })

  it('is not one that takes a finding away and brings another', () => {
    const doc = drawn([
      { op: 'addLayer', id: 'up', name: 'Upstairs' },
      { ...box('office', 'Office', 220, 160, 120), layer: 'up' },
      { ...box('store', 'Store', 140, 300, 120), layer: 'up' },
      box('bench', 'Bench', 260, 460, 160),
      box('door', 'Door', 40, 40),
      box('counter', 'Counter', 120, 140),
      box('till', 'Till', 220, 320),
      { op: 'connect', id: 'e1', from: 'counter', to: 'bench' },
    ])
    const through = { op: 'updateConnector', connector: 'e1', fromSide: 'e' }
    const [was, traded] = [findings(doc), findings(sent(doc, through))]
    expect(traded.length).toBe(was.length)
    expect(findingsApart(was, traded).more).toBe(true)
    const [note] = along(doc)
    const operation = operationIn(note)
    expect(operation).not.toEqual(through)
    if (operation) expect(findingsApart(was, findings(sent(doc, operation))).more).toBe(false)
  })

  it.each([
    ['bend points', 16, 'updateConnector', 'waypoints'],
    ['another place for the shape', 38, 'updateShape', 'position'],
  ])('is %s where no side is clear', (_, seed, op, field) => {
    const operations = along(drawn(shelves(seed))).map(operationIn)
    expect(operations).toContainEqual(expect.objectContaining({ op, [field]: expect.anything() }))
  })
})

describe('the ways that are tried', () => {
  it('lead the line past the edge of the shape by one lane, by two and by three', () => {
    const past = bends(tillWays()).slice(0, 3).map((way) => ('waypoints' in way ? way.waypoints![0].x : 0))
    expect(past.map((x) => 260 - x)).toEqual([16, 32, 48])
  })

  it('move the shape straight off the line', () => {
    expect(moves(tillWays())).toEqual([16, 32, 48].map((off) => ({ shape: 'till', position: { x: 340 + off, z: 20 } })))
  })

  it.each<[string, (doc: ArchDocument) => void]>([
    ['is locked', ({ nodes }) => void (nodes.till.locked = true)],
    ['stands on a locked layer', ({ layers }) => void (layers[0].locked = true)],
    ['stands elsewhere in a later phase', ({ nodes }) => void (nodes.till.later = [{ phase: 'p2', position: { x: 900, y: 0, z: 900 } }] as never)],
  ])('do not move a shape that %s', (_, change) => {
    expect(moves(tillWays(change))).toEqual([])
    expect(bends(tillWays(change)).length).toBeGreaterThan(0)
  })

  it('are sides alone where the flat view lays the layers apart', () => {
    const ways = tillWays(({ settings }) => void (settings.layersApart = true))
    expect([...moves(ways), ...bends(ways)]).toEqual([])
    expect(ways).toHaveLength(24)
  })
})

describe('a note without an operation', () => {
  /** The note where every try brings something to find, or costs `steps`. */
  const said = (change: (doc: ArchDocument) => void, steps = 0): string => {
    const doc = structuredClone(drawn(TILL))
    change(doc)
    const fault = (shapes: ID[]): Finding => ({ kind: 'overlap', message: 'Two racks overlap.', shapes, connectors: [] })
    const notes = edgeNotes(doc, undefined, checkSteps(), [], (_, tries) => {
      tries.count(steps)
      return [fault(['lamps', 'pumps'])]
    })
    return notes[0].message.split('come out of that shape. ')[1]
  }
  const ROOM = 'move "Till" (till) or a shape beside it with updateShape "position", then check again.'

  it('says what was tried, that it may stay, and which shape to move', () => {
    expect(said(() => undefined)).toBe(`No other side, no bend points and no short move of the shape lead it clear without a new fault. Leave it, or make room: ${ROOM}`)
    expect(said(({ nodes }) => void (nodes.till.locked = true))).toBe(`No other side and no bend points lead it clear without a new fault. Leave it, or make room: ${ROOM}`)
    expect(said(({ settings }) => void (settings.layersApart = true))).toBe(`No other side leads it clear without a new fault. Leave it, or make room: ${ROOM}`)
  })

  it('promises no way where the tries ended before the last', () => {
    expect(said(() => undefined, 1e9)).toBe(`Nothing tried so far leads it clear, and the drawing is too large to try every way: ${ROOM}`)
  })
})

it('a way is laid in a copy of the drawing', () => {
  const doc = drawn(TILL)
  const before = JSON.stringify(doc)
  for (const way of tillWays()) laidBy(doc, way)
  expect(JSON.stringify(doc)).toBe(before)
})
