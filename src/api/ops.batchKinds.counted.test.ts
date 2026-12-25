import { describe, expect, it, vi } from 'vitest'
import { createDocument } from '../model/defaults'
import { heldInAll } from '../model/held'
import type { ArchDocument } from '../model/types'
import { SAMPLES, loadSample } from '../samples'
import { roomFor } from '../testing/time'
import { BATCH_KINDS_TELL, RULE_THING_WORK } from './batchKindsTell'
import { OpError } from './fields'
import { applyOps, BATCH_WORK_AT_MOST, MAX_OPS, OP_NAMES, TOO_MUCH_WORK } from './ops'
import type { OpName } from './ops'
import { FORMS } from './testing/batchForms'
import { laidByHand, NEAR_THE_BOUNDS } from './testing/drawingsLaidByHand'
import { twelveMoreEverywhere } from './testing/spotDrawings'
import type { Op } from './testing/spotDrawings'

/**
 * Heard at the doors of a batch since the counts were last set to nought: the sizes that the table had read and the
 * units that it told for them, the units of the shapes counted on their layers, the legends that read their
 * connectors, and the batches that came to their end.
 */
const heard = vi.hoisted(() => ({ sizes: 0, told: 0, layers: 0, legends: 0, ended: 0 }))
const NOTHING_HEARD = { sizes: 0, told: 0, layers: 0, legends: 0, ended: 0 }

vi.mock('./batchKindsTell', async (importOriginal) => {
  const real = await importOriginal<typeof import('./batchKindsTell')>()
  const toldBeforehand: typeof real.toldBeforehand = (kind, diagram) => {
    const told = real.toldBeforehand(kind, diagram, (things) => {
      heard.sizes++
      return Object.keys(things).length
    })
    heard.told += told
    return told
  }
  return { ...real, toldBeforehand }
})

// A count of the layers before an operation is followed by one after it: each shape is heard twice. The count itself is the real one.
vi.mock('../model/layersLeft', async (importOriginal) => {
  const real = await importOriginal<typeof import('../model/layersLeft')>()
  const thingsOnLayers: typeof real.thingsOnLayers = (nodes) => {
    heard.layers += 2 * Object.keys(nodes).length
    return real.thingsOnLayers(nodes)
  }
  return { ...real, thingsOnLayers }
})

vi.mock('./lineLegendRows', async (importOriginal) => {
  const real = await importOriginal<typeof import('./lineLegendRows')>()
  const lineLegendRows: typeof real.lineLegendRows = (content) => {
    heard.legends++
    return real.lineLegendRows(content)
  }
  return { ...real, lineLegendRows }
})

vi.mock('./packsForBatch', async (importOriginal) => {
  const real = await importOriginal<typeof import('./packsForBatch')>()
  const outlinesSaid: typeof real.outlinesSaid = (before, after) => {
    heard.ended++
    return real.outlinesSaid(before, after)
  }
  return { ...real, outlinesSaid }
})

/** Carries a batch out with the counts at nought before it, in Basic where the row says so; says the drawing. */
function carriedOut(doc: ArchDocument, ops: Op[], basic = false): ArchDocument {
  Object.assign(heard, NOTHING_HEARD)
  return applyOps(doc, ops, basic ? { interface: 'basic' } : undefined).doc
}

/** Where a batch is refused and with what: the index and the whole sentence. */
function refusal(doc: ArchDocument, ops: Op[], basic = false): { index: number; message: string } {
  try {
    carriedOut(doc, ops, basic)
  } catch (error) {
    if (error instanceof OpError) return { index: error.index, message: error.message }
    throw error
  }
  throw new Error('the batch was carried out')
}

/** The index of the first operation, never the first of its batch, that takes the count past the number, by what each operation tells in turn. */
function firstPast(tells: (nth: number) => number, count = MAX_OPS): number {
  let told = 0
  for (let nth = 0; nth < count; nth++) {
    told += tells(nth)
    if (told > BATCH_WORK_AT_MOST && nth > 0) return nth
  }
  throw new Error('the batch stays under the number')
}

const many = (make: (nth: number) => Op, count = MAX_OPS): Op[] => Array.from({ length: count }, (_, nth) => make(nth))

/** How many connectors stand before each of the removals that take bay0 and up away, one bay each. */
function connectorsAsBaysGo(doc: ArchDocument, count: number): number[] {
  const at = new Map<string, string[]>()
  for (const edge of Object.values(doc.edges)) for (const end of [edge.source.nodeId, edge.target.nodeId]) at.set(end, [...(at.get(end) ?? []), edge.id])
  const gone = new Set<string>()
  const all = Object.keys(doc.edges).length
  return Array.from({ length: count }, (_, nth) => {
    const standing = all - gone.size
    for (const id of at.get(`bay${nth}`) ?? []) gone.add(id)
    return standing
  })
}

/** Carries a batch out without the operations that the drawing refuses for a reason of its own, one at a time; says how many were left out. */
function carriedOutWithout(doc: ArchDocument, ops: Op[]): number {
  let left = ops
  for (;;) {
    try {
      carriedOut(doc, left)
      return ops.length - left.length
    } catch (error) {
      if (!(error instanceof OpError) || error.message.endsWith(TOO_MUCH_WORK)) throw error
      const refused = error.index
      left = left.filter((_, nth) => nth !== refused)
    }
  }
}

/** What an agent sends that works a drawing over: twelve shapes more on every layer, then on the first layer of the main diagram connectors between the twelve, a change of each, a legend, an alignment and two removals. */
function everyKindThatTells(doc: ArchDocument): Op[] {
  const spot = (nth: number): string => `spot-0-0-${nth}`
  const links = Array.from({ length: 11 }, (_, nth) => `link${nth}`)
  return [
    ...twelveMoreEverywhere(doc),
    ...links.map((id, nth) => ({ op: 'connect', id, from: spot(nth), to: spot(nth + 1) })),
    ...links.map((connector, nth) => ({ op: 'updateConnector', connector, label: `Link ${nth}` })),
    { op: 'addLegend' },
    { op: 'alignShapes', shapes: [spot(0), spot(1)], how: 'left' },
    { op: 'removeShape', shape: spot(11) },
    { op: 'removeShape', shape: spot(10) },
  ]
}

const { shapes: S, connectors: C } = NEAR_THE_BOUNDS
const T = BATCH_KINDS_TELL
/** The shapes of a legend of one row. */
const LEGEND = Object.keys(applyOps(laidByHand(4, 3), [{ op: 'addLegend', at: { x: -4_000, z: -4_000 } }]).doc.nodes).length - 4
/** Twice the shapes of the drawing: the count of the layers around an operation that may take the last thing off one. */
const layers = (shapes: number): number => 2 * shapes

/** `connectorsAsBaysGo` of the drawing near the bounds, worked out once. */
let asBaysGo: number[] | undefined

interface Kind {
  kind: OpName
  /** The nth operation of a batch of this kind alone. */
  op: (nth: number) => Op
  /** What that operation tells, by the table and the sizes of the drawing as they stand before it. */
  tells: (nth: number, drawing: ArchDocument) => number
  /** A door of the walk of the operation: how many times it was heard. */
  door?: () => number
  /** True where the batch is sent in Basic: a connector that is made in AI factory is read against every other for its look as well. */
  basic?: true
}

const KINDS: Kind[] = [
  { kind: 'updateConnector', op: (nth) => ({ op: 'updateConnector', connector: `run${nth}`, label: `Run ${nth}` }), tells: () => T.updateConnector.connectors * C },
  { kind: 'connect', op: (nth) => ({ op: 'connect', from: `bay${nth}`, to: `bay${nth + 3}` }), tells: (nth) => T.connect.connectors * (C + nth), basic: true },
  { kind: 'removeConnector', op: (nth) => ({ op: 'removeConnector', connector: `run${nth}` }), tells: (nth) => layers(S) + T.removeConnector.connectors * (C - nth) },
  { kind: 'removeShape', op: (nth) => ({ op: 'removeShape', shape: `bay${nth}` }), tells: (nth, drawing) => layers(S - nth) + T.removeShape.connectors * (asBaysGo ??= connectorsAsBaysGo(drawing, MAX_OPS))[nth] },
  {
    kind: 'addLegend',
    op: (nth) => ({ op: 'addLegend', at: { x: -4_000 - nth, z: -4_000 } }),
    // Each legend after the first takes the one before it away.
    tells: (nth) => (2 + T.addLegend.shapes) * (S + (nth > 0 ? LEGEND : 0)) + T.addLegend.connectors * C,
    door: () => heard.legends,
  },
  { kind: 'alignShapes', op: (nth) => ({ op: 'alignShapes', shapes: ['bay0', 'bay70'], how: nth % 2 === 0 ? 'left' : 'right' }), tells: () => layers(S) + T.alignShapes.shapes * S },
  // The rule is held against every shape: told by the operation itself.
  { kind: 'updateWhere', op: (nth) => ({ op: 'updateWhere', shapes: { kind: 'box' }, set: { rotation: nth % 360 } }), tells: () => layers(S) + RULE_THING_WORK * S },
]

describe('each kind of operation that walks the drawing tells the count of the work of its batch', () => {
  it.each(KINDS)('10,000 $kind on a drawing of 19,900 shapes and 39,000 connectors are refused where the table says; the drawing stays as it was and the operations before are carried out as a batch', ({ kind, op, tells, door, basic }) => {
    const drawing = laidByHand(S, C)
    const before = JSON.stringify(drawing)
    const ops = many(op)
    const index = firstPast((nth) => tells(nth, drawing))
    expect(index).toBeGreaterThan(0)
    expect(refusal(drawing, ops, basic)).toEqual({ index, message: `ops[${index}] (${kind}): ${TOO_MUCH_WORK}` })
    // The operation that was refused began no walk of its own, and the end of the batch did not begin.
    if (door && !T[kind].inside) expect(door()).toBe(index)
    expect(heard.ended).toBe(0)
    expect(JSON.stringify(drawing)).toBe(before)
    carriedOut(drawing, ops.slice(0, index), basic)
    expect(heard.ended).toBe(1)
  }, roomFor(120))

  it('the rest of a batch of updateConnector that was cut gets on: it is refused as far on again', () => {
    const drawing = laidByHand(S, C)
    const ops = many(KINDS[0].op)
    const index = firstPast(() => KINDS[0].tells(0, drawing))
    expect(refusal(drawing, ops.slice(index)).index).toBe(index)
  }, roomFor(60))

  it('a shape taken away, a shape at a place of its own and a connector to it, 800 times in turn on 20,000 shapes: refused at the removal where the table says', () => {
    const drawing = laidByHand(20_000)
    const ops = many((nth) => {
      const turn = Math.floor(nth / 3)
      if (nth % 3 === 0) return { op: 'removeShape', shape: `bay${turn}` }
      return nth % 3 === 1 ? { op: 'addShape', id: `spare${turn}`, label: `Spare ${turn}`, position: { x: -5_000 - turn * 300, z: -5_000 } } : { op: 'connect', from: `spare${turn}`, to: 'bay19999' }
    }, 2_400)
    // Before the removal of a turn stand as many shapes as at the start and one connector for each turn before it.
    const index = firstPast((nth) => {
      const turn = Math.floor(nth / 3)
      if (nth % 3 === 0) return layers(20_000) + T.removeShape.connectors * turn
      return nth % 3 === 1 ? 0 : T.connect.connectors * turn
    }, ops.length)
    expect(index % 3).toBe(0)
    expect(refusal(drawing, ops)).toEqual({ index, message: `ops[${index}] (removeShape): ${TOO_MUCH_WORK}` })
    expect(heard.ended).toBe(0)
  }, roomFor(60))

  it('10,000 operations that each change a label on a drawing of 2,000 shapes read no size of the drawing', () => {
    carriedOut(laidByHand(2_000), many((nth) => ({ op: 'updateShape', shape: `bay${nth % 2_000}`, label: `Bay ${nth} again` })))
    expect(heard).toEqual({ ...NOTHING_HEARD, ended: 1 })
  })
})

describe('the batches that somebody sends are carried out, and tell what the table says', () => {
  it('no form tells more by the table than the layers and the copies: its drawing holds no connector, and it sends no connector, legend, alignment or rule over many', () => {
    const tellMore = OP_NAMES.filter((name) => T[name].shapes > 0 || name === 'connect' || name === 'updateWhere')
    for (const [name, form] of Object.entries(FORMS)) {
      const { doc, ops } = form()
      expect(heldInAll(doc).connectors, name).toBe(0)
      expect(ops.filter((op) => tellMore.includes(op.op as OpName)), name).toEqual([])
    }
  })

  it('every example with a batch of every kind that tells: carried out, and it tells a quarter of the number at the most', () => {
    let leftOut = 0
    for (const { id } of SAMPLES) {
      const doc = loadSample(id)!
      leftOut += carriedOutWithout(doc, everyKindThatTells(doc))
      expect(heard.told, id).toBeGreaterThan(0)
      expect(heard.told + heard.layers, id).toBeLessThanOrEqual(BATCH_WORK_AT_MOST / 4)
    }
    // Operations that an example refused for a reason of its own.
    expect(leftOut).toBe(0)
  }, roomFor(120))

  it('a drawing of 2,000 shapes and 5,000 connectors built from nothing in one batch, in Basic, is carried out: each connector tells the ones that stand', () => {
    const shapes = many((nth) => ({ op: 'addShape', id: `mill${nth}`, label: `Mill ${nth}`, position: { x: (nth % 50) * 220, z: Math.floor(nth / 50) * 140 } }), 2_000)
    const connectors = many((nth) => ({ op: 'connect', from: `mill${nth % 2_000}`, to: `mill${((nth % 2_000) + 1 + Math.floor(nth / 2_000)) % 2_000}` }), 5_000)
    expect(Object.keys(carriedOut(createDocument('From nothing'), [...shapes, ...connectors], true).edges)).toHaveLength(5_000)
    // The nth connector is made beside nth others: nought and up to 4,999.
    expect(heard.told).toBe(T.connect.connectors * ((4_999 * 5_000) / 2))
    expect(heard.told).toBeLessThanOrEqual(BATCH_WORK_AT_MOST)
    expect(heard.layers).toBe(0)
  }, roomFor(30))
})
