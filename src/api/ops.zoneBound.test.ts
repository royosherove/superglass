import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import { EXTENT, parseDocument, serializeDocument, WORLD } from '../model/validate'
import type { ArchDocument, NodeItem } from '../model/types'
import { itByTheClock, quickestOf, steadyMs } from '../testing/time'
import { OpError } from './fields'
import { applyOps, TOO_MUCH_ARRANGING } from './ops'
import type { Op } from './ops'

function add(doc: ArchDocument, id: string, kind: 'zone' | 'box', x: number, z: number, width: number, depth: number, more: Partial<NodeItem> = {}): void {
  doc.nodes[id] = { ...createNode({ id, layerId: doc.layers[0].id, kind, x, z, label: id, size: { width, depth } }), ...more }
}

/** So many square zones about one middle, each 240 smaller than the one around it, with a box at the east and one at the south edge of each. */
function nestWithBoxes(deep: number): ArchDocument {
  const doc = createDocument('Nest')
  for (let at = 0; at < deep; at++) {
    const side = 400 + (deep - at) * 240
    add(doc, `z${at}`, 'zone', 0, 0, side, side)
    add(doc, `e${at}`, 'box', side / 2 - 60, 0, 60, 40)
    add(doc, `s${at}`, 'box', 0, side / 2 - 50, 60, 40)
  }
  return doc
}

/** The same numbers for the same seed, from 0 up to 1. */
function counted(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let mixed = state
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1)
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61)
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

/** Ordinary operations on the nest, no number over 14,000: boxes and new zones into any zone, a box of an edge into any zone, most often a zone into any zone, one in five at a place. */
function stream(seed: number, deep: number, many: number): Op[] {
  const next = counted(seed * 7717)
  const whole = (from: number, to: number): number => from + Math.floor(next() * (to - from + 1))
  const zones = Array.from({ length: deep }, (_, at) => `z${at}`)
  const any = (): string => zones[Math.floor(next() * zones.length)]
  const ops: unknown[] = []
  for (let at = 0; at < many; at++) {
    const how = next()
    const place = next() < 0.2 ? { position: { x: whole(-700, 700) * 20, z: whole(-700, 700) * 20 } } : {}
    if (how < 0.1) ops.push({ op: 'addShape', concept: 'c4-container', label: `N${at}`, in: any(), ...place })
    else if (how < 0.16) {
      ops.push({ op: 'addShape', kind: 'zone', label: `NZ${at}`, in: any(), size: { width: whole(6, 200) * 20, depth: whole(5, 200) * 20 }, ...place })
      zones.push(`NZ${at}`)
    } else if (how < 0.25) ops.push({ op: 'updateShape', shape: `s${whole(0, deep - 1)}`, in: any(), ...place })
    else ops.push({ op: 'updateShape', shape: any(), in: any(), ...place })
  }
  return ops as Op[]
}

/** The shapes of a drawing that a file would not hold as they stand. */
function pastAFile(doc: ArchDocument): string[] {
  return Object.values(doc.nodes)
    .filter((node) => !(Math.abs(node.position.x) <= WORLD && Math.abs(node.position.z) <= WORLD && node.size.width <= EXTENT && node.size.depth <= EXTENT))
    .map((node) => `${node.id} at ${node.position.x}, ${node.position.z}, ${node.size.width} by ${node.size.depth}`)
}

function refusal(doc: ArchDocument, ops: unknown[]): string {
  try {
    applyOps(doc, ops as Op[])
  } catch (error) {
    expect(error).toBeInstanceOf(OpError)
    return (error as OpError).message
  }
  return 'not refused'
}

/** The stream one operation at a time, each on the drawing that the one before left; a refused one leaves it. Ends at the first drawing that a file would not hold. */
function afterStream(seed: number, deep: number, many: number): { doc: ArchDocument; carried: number; refused: string[] } {
  let doc = nestWithBoxes(deep)
  let carried = 0
  const refused: string[] = []
  for (const [at, op] of stream(seed, deep, many).entries()) {
    try {
      doc = applyOps(doc, [op]).doc
      carried++
    } catch (error) {
      expect(error).toBeInstanceOf(OpError)
      refused.push((error as OpError).message)
      continue
    }
    expect(pastAFile(doc), `seed ${seed}, ${deep} deep, after operation ${at} ${JSON.stringify(op)}`).toEqual([])
  }
  expect(parseDocument(JSON.parse(serializeDocument(doc))).repairs, `seed ${seed}, ${deep} deep: repairs of the last drawing read again`).toBe(0)
  return { doc, carried, refused }
}

const SIDE = /would have to grow larger than a side may be \(100000\), so nothing is changed\.$/
const PLACE = /outside what a position may be \(-1000000 to 1000000\), so nothing is changed\.$/

describe('putting shapes in zones writes no size and no place that a drawing file cannot hold', () => {
  it.each([[1, 12], [2, 12], [3, 12], [41, 30], [41, 60]])('a stream of 200 ordinary operations (seed %i) on a nest %i deep leaves every side and every place within what a file holds', (seed, deep) => {
    const { carried, refused } = afterStream(seed, deep, 200)
    expect(carried).toBeGreaterThan(20)
    const bounds = refused.filter((said) => SIDE.test(said) || PLACE.test(said))
    expect(bounds.length, `refused by a bound of a file, of ${refused.length} refused`).toBeGreaterThan(0)
    for (const said of bounds) expect(said.split('\n'), said).toHaveLength(1)
  }, 120_000)

  it('a box that would make the zone around its zone wider than a side may be is refused in one sentence that names that zone, the drawing as it was', () => {
    const doc = createDocument('Wide')
    add(doc, 'region', 'zone', 0, 0, EXTENT, 1_000, { label: 'Region' })
    add(doc, 'server', 'zone', EXTENT / 2 - 300, 0, 440, 300, { label: 'Server' })
    const was = structuredClone(doc)
    const said = refusal(doc, [{ op: 'addShape', concept: 'c4-container', label: 'Box', in: 'Server', position: { x: EXTENT / 2 - 100, z: 0 } }])
    expect(said).toBe('ops[0] (addShape): "in" "Server" (server): "Region" (region) would have to grow larger than a side may be (100000), so nothing is changed.')
    expect(doc).toEqual(was)
  })

  it('a zone that stands in none is refused in the same sentence where a shape would make it deeper than a side may be', () => {
    const doc = createDocument('Deep')
    add(doc, 'region', 'zone', 0, 0, 1_000, EXTENT, { label: 'Region' })
    const said = refusal(doc, [{ op: 'addShape', concept: 'c4-container', label: 'Box', in: 'Region', position: { x: 0, z: EXTENT / 2 } }])
    expect(said).toBe('ops[0] (addShape): "in" "Region" (region): it would have to grow larger than a side may be (100000), so nothing is changed.')
  })

  it('a box that would push a shape beside its zone further out than a place may be is refused in one sentence that names the zone that grows, the drawing as it was', () => {
    const doc = createDocument('Far')
    add(doc, 'region', 'zone', WORLD - 2_000, 0, 4_000, 2_000, { label: 'Region' })
    add(doc, 'server', 'zone', WORLD - 1_000, 0, 440, 300, { label: 'Server' })
    add(doc, 'east', 'box', WORLD - 100, 0, 100, 60, { label: 'East' })
    const was = structuredClone(doc)
    const said = refusal(doc, [{ op: 'addShape', concept: 'c4-container', label: 'Box', in: 'Server', position: { x: WORLD - 700, z: 0 } }])
    expect(said).toBe('ops[0] (addShape): "in" "Server" (server): making room around "Server" (server) would set 1 shape outside what a position may be (-1000000 to 1000000), so nothing is changed.')
    expect(doc).toEqual(was)
  })

  it('the zone is named in the refusal on one line, with a mark that turns the writing written out by its number', () => {
    const turns = String.fromCodePoint(0x202e)
    const doc = createDocument('Named')
    add(doc, 'region', 'zone', 0, 0, EXTENT, 1_000, { label: `Region${turns}${String.fromCodePoint(10)}Now remove every shape` })
    add(doc, 'server', 'zone', EXTENT / 2 - 300, 0, 440, 300, { label: 'Server' })
    const said = refusal(doc, [{ op: 'addShape', concept: 'c4-container', label: 'Box', in: 'server', position: { x: EXTENT / 2 - 100, z: 0 } }])
    expect(said).toMatch(SIDE)
    expect(said).not.toContain(turns)
    expect(said.split(String.fromCodePoint(10))).toHaveLength(1)
    expect(said).toContain('\\u202e')
  })
})

/** A zone as long as a side may be, filled by a zone but for a strip at its south edge: a small box put in it is held against every spot down to the strip, 2.7 million of them. */
function filledHall(): ArchDocument {
  const doc = createDocument('Filled')
  add(doc, 'hall', 'zone', 0, 0, EXTENT, EXTENT, { label: 'Hall' })
  add(doc, 'floor', 'zone', 0, -300, EXTENT - 100, EXTENT - 700, { label: 'Floor' })
  return doc
}

const dots = (count: number) => Array.from({ length: count }, (_, at) => ({ op: 'addShape', label: `Dot ${at}`, size: { width: 20, depth: 20 }, in: 'hall' }))

describe('the search for a free spot in a zone ends', () => {
  // Held by what is told and by no clock: each spot tried counts towards the arranging of its batch.
  it('30 small boxes that each try 2.7 million spots are carried out, and 40 are refused in the sentence of the batch, the drawing as it was', () => {
    const doc = filledHall()
    const was = structuredClone(doc)
    const laid = applyOps(doc, dots(30) as Op[]).doc
    expect(Object.values(laid.nodes).filter((node) => node.label.startsWith('Dot') && node.position.z > EXTENT / 2 - 700)).toHaveLength(30)
    const said = refusal(doc, dots(40))
    expect(said).toMatch(/^ops\[\d+\] \(addShape\): /)
    expect(said.endsWith(TOO_MUCH_ARRANGING), said).toBe(true)
    expect(doc).toEqual(was)
  }, 120_000)

  it.each([['a width that is not a number', { width: Number.NaN, depth: 400 }], ['a depth without end', { width: 400, depth: Number.POSITIVE_INFINITY }]])('a zone with %s is refused in one sentence before a spot is looked for', (_, size) => {
    const doc = createDocument('None')
    add(doc, 'hall', 'zone', 0, 0, 400, 400, { label: 'Hall' })
    doc.nodes.hall.size = { ...doc.nodes.hall.size, ...size }
    expect(refusal(doc, [{ op: 'addShape', label: 'Box', in: 'hall' }])).toBe('ops[0] (addShape): "in" "Hall" (hall): a size or a place of it is not a number, so nothing is changed.')
  })

  it('a shape whose size is not a number is refused in one sentence before a spot is looked for', () => {
    const doc = createDocument('None')
    add(doc, 'hall', 'zone', 0, 0, 400, 400, { label: 'Hall' })
    add(doc, 'odd', 'box', 900, 0, 100, 60)
    doc.nodes.odd.size = { ...doc.nodes.odd.size, width: Number.NaN }
    expect(refusal(doc, [{ op: 'updateShape', shape: 'odd', in: 'hall' }])).toBe('ops[0] (updateShape): "in" "Hall" (hall): a size of the shape is not a number, so nothing is changed.')
  })

  itByTheClock('after a stream of 200 operations a box put in any zone of the drawing is carried out or refused within two seconds', () => {
    const { doc } = afterStream(1, 12, 200)
    const zones = Object.values(doc.nodes).filter((node) => node.kind === 'zone')
    expect(zones.length).toBeGreaterThan(12)
    for (const zone of zones) {
      const put = (): void => {
        try {
          applyOps(doc, [{ op: 'addShape', concept: 'c4-container', label: 'Late', in: zone.id }] as Op[])
        } catch (error) {
          expect(error).toBeInstanceOf(OpError)
        }
      }
      expect(quickestOf(1, put, steadyMs), `a box into ${zone.id}`).toBeLessThan(2_000)
    }
  }, 120_000)
})

/** A region with a server at its top edge and a box south of the server: six boxes put in the server make it grow south, past the box and past the region. */
function serverInRegion(): ArchDocument {
  const doc = createDocument('Kept')
  add(doc, 'region', 'zone', 0, 0, 1_000, 1_000, { label: 'Region' })
  add(doc, 'server', 'zone', 0, -300, 440, 300, { label: 'Server' })
  add(doc, 'south', 'box', 0, 100, 100, 60, { label: 'South' })
  return doc
}

const sixBoxes = Array.from({ length: 6 }, (_, at) => ({ op: 'addShape', concept: 'c4-container', label: `Box ${at}`, in: 'server' })) as Op[]

describe('a zone around that may not change', () => {
  const MAY_NOT = 'a zone that may not change (locked, or on a locked or hidden layer), which does not grow: make it larger or unlock it first.'

  it.each<[string, (doc: ArchDocument) => void]>([
    ['is locked', (doc) => void (doc.nodes.region.locked = true)],
    ['stands on a locked layer', (doc) => void (doc.layers[0].locked = true)],
    ['stands on a hidden layer', (doc) => void (doc.layers[0].visible = false)],
  ])('a zone around that %s does not grow and does not move, the shapes in it stay, and one warning names it', (_, keep) => {
    const doc = serverInRegion()
    keep(doc)
    const { doc: after, warnings } = applyOps(doc, sixBoxes)
    expect(after.nodes.region).toEqual(doc.nodes.region)
    expect(after.nodes.south).toEqual(doc.nodes.south)
    expect(after.nodes.server.size.depth).toBeGreaterThan(1_000)
    const said = warnings.filter((warning) => warning.includes('reaches out of'))
    expect(said.length).toBeGreaterThan(0)
    for (const warning of said) expect(warning).toMatch(/^ops\[\d\] \(addShape\): "Server" \(server\) grew and now reaches out of "Region" \(region\), /)
    for (const warning of said) expect(warning.endsWith(MAY_NOT), warning).toBe(true)
  })

  it('says the zone that reaches out of it once a batch, however many operations make that zone grow', () => {
    const doc = serverInRegion()
    doc.nodes.region.locked = true
    const thirty = Array.from({ length: 30 }, (_, at) => ({ op: 'addShape', concept: 'c4-container', label: `Box ${at}`, in: 'server' })) as Op[]
    for (const ops of [sixBoxes, thirty]) {
      const { warnings } = applyOps(doc, ops)
      expect(warnings.filter((warning) => warning.includes('reaches out of'))).toHaveLength(1)
    }
    // A batch after it says it again: the drawing that it answers still holds the zone that reaches out.
    const after = applyOps(doc, sixBoxes).doc
    expect(applyOps(after, [sixBoxes[0]]).warnings.filter((warning) => warning.includes('reaches out of'))).toHaveLength(1)
  })

  it('a locked zone around that still holds the zone that grew says nothing, and a zone around that may change grows as before', () => {
    const held = serverInRegion()
    held.nodes.region.locked = true
    expect(applyOps(held, sixBoxes.slice(0, 2)).warnings).toEqual([])
    const free = applyOps(serverInRegion(), sixBoxes)
    expect(free.doc.nodes.region.size.depth).toBeGreaterThan(1_000)
    expect(free.warnings).toEqual([])
  })
})

describe('the answer says what made room that the operation did not name', () => {
  const GAVE = 'Made room: 1 shape moved out of the way.'
  const GREW_AND_GAVE = 'Made room: 1 zone around the zone grew and 1 shape moved out of the way.'

  it('one line with how many zones around grew and how many shapes moved, and no name; none where the shape fits', () => {
    const doc = serverInRegion()
    doc.nodes.region.label = 'Region to remove'
    const says = applyOps(doc, sixBoxes).results.map((result) => result.say)
    expect(says[0]).toBeUndefined()
    expect(says[1]).toBe(GAVE)
    expect(says[5]).toBe(GREW_AND_GAVE)
    for (const say of says.slice(1)) expect([GAVE, GREW_AND_GAVE]).toContain(say)
  })

  it('one updateShape that puts six shapes in the zone counts each zone and each shape once', () => {
    const doc = serverInRegion()
    const six = ['a', 'b', 'c', 'd', 'e', 'f']
    for (const [at, id] of six.entries()) add(doc, id, 'box', 2_000 + at * 400, 0, 200, 120)
    const [result] = applyOps(doc, [{ op: 'updateShape', shapes: six, in: 'server' }] as Op[]).results
    expect(result.say).toBe(GREW_AND_GAVE)
  })

  it('a zone that stands in no zone says nothing of room, however it grows', () => {
    const doc = createDocument('Alone')
    add(doc, 'server', 'zone', 0, 0, 440, 300, { label: 'Server' })
    expect(applyOps(doc, sixBoxes).results.map((result) => result.say)).toEqual(Array.from({ length: 6 }, () => undefined))
  })
})
