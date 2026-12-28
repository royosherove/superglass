import { beforeEach, describe, expect, it, vi } from 'vitest'
import { pngHead } from '../art/testing/madePhotos'
import { FILE_LIMITS } from '../files/limits'
import { entry, factsOf } from '../files/table'
import type { FileTable } from '../files/table'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { roomFor } from '../testing/time'
import { CARD_ENTRY_WORK, CARD_HELD_ENTRY_WORK, CARD_ROOM_WORK } from './batchKindsTell'
import { OpError } from './fields'
import { applyOps, BATCH_WORK_AT_MOST, CARD_BY_ITS_ID, MAX_OPS, TOO_MUCH_WORK } from './ops'

type Op = Parameters<typeof applyOps>[1][number]

/** What the judge of a card did since the counts were last set to nought, heard at its doors: the entries laid or found, and the rooms made. */
const heard = vi.hoisted(() => ({ laid: 0, rooms: 0 }))

vi.mock('../files/table', async (importOriginal) => {
  const real = await importOriginal<typeof import('../files/table')>()
  const addEntry: typeof real.addEntry = (files, added, above) => {
    heard.laid += 1
    return real.addEntry(files, added, above)
  }
  return { ...real, addEntry }
})

vi.mock('../files/refs', async (importOriginal) => {
  const real = await importOriginal<typeof import('../files/refs')>()
  const withRoom: typeof real.withRoom = (doc) => {
    heard.rooms += 1
    return real.withRoom(doc)
  }
  return { ...real, withRoom }
})

beforeEach(() => Object.assign(heard, { laid: 0, rooms: 0 }))

const HEAD = pngHead(8, 8)
/** The bytes of the nth proof: the head of a PNG and a number. */
const proof = (nth: number): Uint8Array => Uint8Array.from([...HEAD, nth & 255, (nth >> 8) & 255, (nth >> 16) & 255, 61])
const address = (bytes: Uint8Array): string => `data:image/png;base64,${Buffer.from(bytes).toString('base64')}`
/** The card of the nth proof, with its bytes inside. */
const card = (nth: number): object => ({ name: `Proof ${nth}.png`, data: address(proof(nth)) })
/** A table of so many plates, f1 and up, none of them a proof. */
const plates = (count: number): FileTable =>
  Object.fromEntries(Array.from({ length: count }, (_, at) => [`f${at + 1}`, entry(`Plate ${at + 1}.png`, factsOf(proof(1_000_000 + at)), { data: address(proof(1_000_000 + at)) })]))

/** A print shop: the press, and so many racks beside it, of which the first `naming` are pictures of the plates f1 and up. */
function printShop(racks = 0, entries = 0, naming = 0): ArchDocument {
  const doc = createDocument('Print shop')
  if (entries > 0) doc.files = plates(entries)
  doc.nodes.press = createNode({ id: 'press', kind: 'box', layerId: doc.groundLayerId, x: 0, z: 0, label: 'Press' })
  for (let at = 1; at <= racks; at++) {
    const rack = createNode({ id: `rack${at}`, kind: at <= naming ? 'image' : 'box', layerId: doc.groundLayerId, x: (at % 150) * 300, z: (1 + Math.floor(at / 150)) * 300, label: `Rack ${at}` })
    doc.nodes[rack.id] = at <= naming ? { ...rack, file: `f${at}` } : rack
  }
  return doc
}

const onPress = (picture: unknown): Op => ({ op: 'updateShape', shape: 'press', style: { picture } }) as Op
const onCanvas = (picture: unknown): Op => ({ op: 'setSettings', backgroundPicture: picture }) as Op

/** The table of a drawing as the numbers reckon it: its entries, and how many of them a shape or the canvas names. */
interface Reckoned {
  entries: number
  named: number
  shapes: number
  laid: number
  rooms: number
}

/** What a card that the table has not tells, by the exported numbers; the table then holds it, with room made where it was full. */
function otherCard(table: Reckoned): number {
  let told = CARD_ENTRY_WORK * table.entries
  if (table.entries >= FILE_LIMITS.entries) {
    told += CARD_ROOM_WORK * (table.entries + table.shapes)
    table.entries = table.named
    table.rooms += 1
  }
  table.entries += 1
  table.laid += 1
  return told
}

/** The first operation whose telling takes the count past the bound, with what the judge did before it; -1 where the batch stays under. */
function firstPast(count: number, tells: (nth: number, table: Reckoned) => number, table: Reckoned): { index: number; laid: number; rooms: number } {
  let told = 0
  for (let nth = 0; nth < count; nth++) {
    const before = { laid: table.laid, rooms: table.rooms }
    told += tells(nth, table)
    if (told > BATCH_WORK_AT_MOST && nth > 0) return { index: nth, ...before }
  }
  return { index: -1, laid: table.laid, rooms: table.rooms }
}

/** Where a batch is refused and with what; an index of -1 where it is carried out. */
function tried(doc: ArchDocument, ops: Op[]): { index: number; message: string; after?: ArchDocument } {
  Object.assign(heard, { laid: 0, rooms: 0 })
  try {
    return { index: -1, message: '', after: applyOps(doc, ops).doc }
  } catch (error) {
    if (error instanceof OpError) return { index: error.index, message: error.message }
    throw error
  }
}

const table = (shapes: number, entries = 0, named = 0): Reckoned => ({ entries, named, shapes, laid: 0, rooms: 0 })
const many = (make: (nth: number) => Op, count = MAX_OPS): Op[] => Array.from({ length: count }, (_, nth) => make(nth))
/** A seat that wears a card names one entry from its second card on. */
const wornFrom = (nth: number, reckoned: Reckoned): void => void (reckoned.named = nth > 0 ? 1 : 0)

interface Door {
  door: string
  kind: string
  drawing: () => ArchDocument
  ops: () => Op[]
  reckoned: () => Reckoned
  tells: (nth: number, table: Reckoned) => number
}

const DOORS: Door[] = [
  {
    door: 'the picture of a shape, 10,000 other cards',
    kind: 'updateShape',
    drawing: () => printShop(),
    ops: () => many((nth) => onPress(card(nth))),
    reckoned: () => table(1),
    tells: (nth, reckoned) => (wornFrom(nth, reckoned), otherCard(reckoned)),
  },
  {
    // The settings may take the last thing off no layer, yet the layers are counted around them: each shape twice.
    door: 'the picture of the canvas, 10,000 other cards',
    kind: 'setSettings',
    drawing: () => printShop(),
    ops: () => many((nth) => onCanvas(card(nth))),
    reckoned: () => table(1),
    tells: (nth, reckoned) => (wornFrom(nth, reckoned), 2 * reckoned.shapes + otherCard(reckoned)),
  },
  {
    // A removal counts the two shapes that stand before it on their layer, twice; the proof's entry is named by no shape after it.
    door: 'the file of a new shape and the removal of that shape by turns',
    kind: 'addShape',
    drawing: () => printShop(),
    ops: () => many((nth) => (nth % 2 === 0 ? ({ op: 'addShape', id: `sheet${nth}`, kind: 'image', file: card(nth), position: { x: 3000, z: 3000 } } as Op) : ({ op: 'removeShape', shape: `sheet${nth - 1}` } as Op))),
    reckoned: () => table(1),
    tells: (nth, reckoned) => (nth % 2 === 0 ? otherCard(reckoned) : 2 * 2),
  },
  {
    door: 'the picture of a shape, taken off after each card',
    kind: 'updateShape',
    drawing: () => printShop(),
    ops: () => many((nth) => onPress(nth % 2 === 0 ? card(nth) : null)),
    reckoned: () => table(1),
    tells: (nth, reckoned) => (nth % 2 === 0 ? otherCard(reckoned) : 0),
  },
  {
    door: 'the picture of a shape at a full table of which one entry is named by nothing, on 20,000 shapes, taken off after each card',
    kind: 'updateShape',
    drawing: () => printShop(19_999, FILE_LIMITS.entries, FILE_LIMITS.entries - 1),
    ops: () => many((nth) => onPress(nth % 2 === 0 ? card(nth) : null), 2000),
    reckoned: () => table(20_000, FILE_LIMITS.entries, FILE_LIMITS.entries - 1),
    tells: (nth, reckoned) => (nth % 2 === 0 ? otherCard(reckoned) : 0),
  },
]

describe('a picture or a file that an operation brings as a card tells the count of the work of its batch', () => {
  // By measure 4 to 9 seconds a row on a busy machine of 2026: the batch is refused near the bound, and its head is carried out once more.
  it.each(DOORS)('$door: refused where the numbers say; the card of that operation is not held against the table, the drawing stays as it was, the operations before are carried out, and that operation and the next are carried out as a batch of their own', ({ kind, drawing, ops, reckoned, tells }) => {
    const doc = drawing()
    const before = JSON.stringify(doc)
    const batch = ops()
    const said = firstPast(batch.length, tells, reckoned())
    expect(said.index).toBeGreaterThan(0)
    expect(tried(doc, batch)).toEqual({ index: said.index, message: `ops[${said.index}] (${kind}): ${TOO_MUCH_WORK} ${CARD_BY_ITS_ID}` })
    expect(heard).toEqual({ laid: said.laid, rooms: said.rooms })
    expect(JSON.stringify(doc)).toBe(before)
    const head = tried(doc, batch.slice(0, said.index))
    expect(head.index).toBe(-1)
    expect(tried(head.after ?? doc, batch.slice(said.index, said.index + 2)).index).toBe(-1)
  }, roomFor(40))

  it('two cards by turns on one shape, 10,000 operations: the table holds both after the second, each tells its smaller number and the batch is carried out', () => {
    const batch = many((nth) => onPress(card(nth % 2)))
    const told = CARD_ENTRY_WORK * 1 + CARD_HELD_ENTRY_WORK * 2 * (MAX_OPS - 2)
    expect(told).toBeLessThan(BATCH_WORK_AT_MOST)
    const { index, after } = tried(printShop(), batch)
    expect([index, Object.keys(after?.files ?? {})]).toEqual([-1, ['f1', 'f2']])
    expect(heard).toEqual({ laid: MAX_OPS, rooms: 0 })
  }, roomFor(10))

  it('one operation alone is never refused by the count, whatever its card tells', () => {
    const doc = printShop(19_999, FILE_LIMITS.entries, FILE_LIMITS.entries - 1)
    expect(tried(doc, [onPress(card(1))]).index).toBe(-1)
    expect(heard).toEqual({ laid: 1, rooms: 1 })
  }, roomFor(10))
})

describe('the batches of cards that somebody would send are carried out', () => {
  it('2,000 other cards, each the file of a new picture at a place of its own, on an empty table: every one stands and the table is at its bound', () => {
    const batch = many((nth) => ({ op: 'addShape', id: `sheet${nth}`, kind: 'image', file: card(nth), position: { x: (nth % 50) * 400, z: (2 + Math.floor(nth / 50)) * 400 } }) as Op, FILE_LIMITS.entries)
    expect(firstPast(batch.length, (_nth, reckoned) => otherCard(reckoned), table(1)).index).toBe(-1)
    const { index, after } = tried(printShop(), batch)
    expect([index, Object.keys(after?.files ?? {}).length, after?.nodes.sheet1999.file]).toEqual([-1, FILE_LIMITS.entries, `f${FILE_LIMITS.entries}`])
  }, roomFor(20))

  it('500 other cards on 500 new pictures, on a table of 1,500 entries that shapes name: every one stands', () => {
    const batch = many((nth) => ({ op: 'addShape', id: `sheet${nth}`, kind: 'image', file: card(nth), position: { x: (nth % 50) * 400, z: -(2 + Math.floor(nth / 50)) * 400 } }) as Op, 500)
    const { index, after } = tried(printShop(1500, 1500, 1500), batch)
    expect([index, Object.keys(after?.files ?? {}).length, after?.nodes.sheet499.file]).toEqual([-1, FILE_LIMITS.entries, `f${FILE_LIMITS.entries}`])
  }, roomFor(20))

  it('the card of a file that the table holds, on each of 5,000 shapes by an operation each, on a table of 2,000 entries: every shape wears that entry and none is added', () => {
    const last = `f${FILE_LIMITS.entries}`
    const held = { name: 'Plate again.png', data: plates(FILE_LIMITS.entries)[last].data }
    const batch = many((nth) => ({ op: 'updateShape', shape: `rack${nth + 1}`, style: { picture: held } }) as Op, 5000)
    expect(CARD_HELD_ENTRY_WORK * FILE_LIMITS.entries * batch.length).toBeLessThan(BATCH_WORK_AT_MOST)
    const { index, after } = tried(printShop(5000, FILE_LIMITS.entries), batch)
    expect(index).toBe(-1)
    expect([after?.nodes.rack1.style.picture, after?.nodes.rack5000.style.picture, Object.keys(after?.files ?? {}).length]).toEqual([last, last, FILE_LIMITS.entries])
  }, roomFor(30))
})
