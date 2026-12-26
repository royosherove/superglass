import { describe, expect, it, vi } from 'vitest'
import { createDocument } from '../model/defaults'
import { cornerHanded, CUT_CORNER } from '../model/radiusWord'
import { LATER_WORDS, NO_CORNER_WORDS } from '../model/testing/cornerWords'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { applyOps } from './ops'

/**
 * An operation cuts the corners of a shape and rounds them again by one word of its style, `corner`: "cut" lays
 * the word, "round" and null take it off. Anything else is refused by one fixed sentence that names the field
 * and shows nothing of what was sent. Every kind keeps the word; the answer says where no cut corner is drawn.
 */

type Op = Record<string, unknown>

/** What the batches of this file told the count of their work, since it was last set to nought. */
const heard = vi.hoisted(() => ({ told: 0, layers: 0 }))

vi.mock('./batchKindsTell', async (importOriginal) => {
  const real = await importOriginal<typeof import('./batchKindsTell')>()
  const toldBeforehand: typeof real.toldBeforehand = (kind, diagram) => {
    const told = real.toldBeforehand(kind, diagram)
    heard.told += told
    return told
  }
  return { ...real, toldBeforehand }
})

vi.mock('../model/layersLeft', async (importOriginal) => {
  const real = await importOriginal<typeof import('../model/layersLeft')>()
  const thingsOnLayers: typeof real.thingsOnLayers = (nodes) => {
    heard.layers += Object.keys(nodes).length
    return real.thingsOnLayers(nodes)
  }
  return { ...real, thingsOnLayers }
})

/** A pottery: a box `kiln`, a rounded box `wheel`, a zone `yard`, a cylinder `vat` and a text `label`. */
function pottery(): ArchDocument {
  return applyOps(createDocument('Pottery'), [
    { op: 'addShape', id: 'kiln', kind: 'box', label: 'Kiln' },
    { op: 'addShape', id: 'wheel', kind: 'roundedBox', label: 'Wheel' },
    { op: 'addShape', id: 'yard', kind: 'zone', label: 'Yard' },
    { op: 'addShape', id: 'vat', kind: 'cylinder', label: 'Vat' },
    { op: 'addShape', id: 'label', kind: 'text', label: 'Label' },
  ]).doc
}

/** A pottery of this many boxes more, `p0` and so on, each saying a radius. */
function potteryOf(pots: number): ArchDocument {
  return applyOps(
    pottery(),
    Array.from({ length: pots }, (_, at) => ({ op: 'addShape', id: `p${at}`, kind: 'box', label: `Pot ${at}`, style: { radius: 8 } })),
  ).doc
}

/** The rule that finds the pots of `potteryOf`. */
const POTS = { labelMatches: '^Pot ' }

const run = (doc: ArchDocument, ...ops: Op[]) => applyOps(doc, ops)
const cornerOf = (doc: ArchDocument, id: string): unknown => doc.nodes[id].style.corner
const holdsWord = (doc: ArchDocument, id: string): boolean => 'corner' in doc.nodes[id].style
const bytes = (doc: ArchDocument): string => serializeDocument(doc)

/** What a batch is refused with; nothing where it is taken. */
function refusal(doc: ArchDocument, ...ops: Op[]): string {
  try {
    applyOps(doc, ops)
  } catch (error) {
    return (error as Error).message
  }
  return ''
}

/** The three doors of the word, each with the path that its refusal names and the operation that carries a value there. */
const DOORS: Array<{ door: string; path: string; op: (corner: unknown) => Op }> = [
  { door: 'addShape', path: 'style.corner', op: (corner) => ({ op: 'addShape', id: 'jug', kind: 'box', label: 'Jug', style: { corner } }) },
  { door: 'updateShape', path: 'style.corner', op: (corner) => ({ op: 'updateShape', shape: 'kiln', style: { corner } }) },
  { door: 'updateWhere', path: 'set.style.corner', op: (corner) => ({ op: 'updateWhere', shapes: { kind: 'box' }, set: { style: { corner } } }) },
]

/** The one sentence that refuses what is no value, from the name of the field on. */
const mustBe = (path: string): string => `"${path}" must be "cut", "round" or null.`

const mark = (code: number): string => String.fromCodePoint(code)

/** What is no value for an operation: what a file refuses, what a file keeps for a later build, and values made here. */
const NO_VALUES: [what: string, value: unknown][] = [
  ...NO_CORNER_WORDS,
  ...LATER_WORDS.map((word): [string, unknown] => [`the later word ${word.slice(0, 8)}`, word]),
  ['a text of 100,000 letters', 'c'.repeat(100_000)],
  ['the word with a mark of no width inside', `cu${mark(0x200b)}t`],
  ['the word behind a mark that colours a terminal', `${mark(0x1b)}[31mcut`],
  ['the word behind a mark that names a window', `${mark(0x1b)}]0;kiln${mark(7)}cut`],
  ['the name prototype', 'prototype'],
  ['the name hasOwnProperty', 'hasOwnProperty'],
  ['the name valueOf', 'valueOf'],
  ['Round with a capital', 'Round'],
  ['round with a blank', 'round '],
  ['nought', 0],
  ['no', false],
  ['a number that is none', Number.NaN],
  ['an empty list', []],
  ['a record that says round', { round: true }],
]

describe('the word cut by an operation', () => {
  it('addShape lays the word, and beside a radius both are laid', () => {
    const { doc } = run(pottery(), { op: 'addShape', id: 'jug', kind: 'box', label: 'Jug', style: { corner: 'cut' } }, { op: 'addShape', id: 'mug', kind: 'box', label: 'Mug', style: { corner: 'cut', radius: 12 } })
    expect([cornerOf(doc, 'jug'), doc.nodes.jug.style.radius, cornerOf(doc, 'mug'), doc.nodes.mug.style.radius]).toEqual([CUT_CORNER, undefined, CUT_CORNER, 12])
  })

  it.each<[what: string, shapes: Op, on: string[]]>([
    ['one shape', { shape: 'kiln' }, ['kiln']],
    ['a list of shapes', { shapes: ['kiln', 'wheel', 'yard'] }, ['kiln', 'wheel', 'yard']],
    ['all shapes', { shapes: 'all' }, ['kiln', 'wheel', 'yard', 'vat', 'label']],
  ])('updateShape lays the word on %s, round takes it off them and null does, with no key left', (_what, shapes, on) => {
    const cut = run(pottery(), { op: 'updateShape', ...shapes, style: { corner: 'cut', radius: 12 } }).doc
    expect(on.map((id) => [cornerOf(cut, id), cut.nodes[id].style.radius])).toEqual(on.map(() => [CUT_CORNER, 12]))
    for (const off of ['round', null]) {
      const round = run(cut, { op: 'updateShape', ...shapes, style: { corner: off } }).doc
      expect(on.map((id) => [holdsWord(round, id), round.nodes[id].style.radius])).toEqual(on.map(() => [false, 12]))
    }
  })

  it('updateWhere lays the word on what its rule finds and on nothing else, and round and null take it off', () => {
    const cut = run(potteryOf(3), { op: 'updateWhere', shapes: POTS, set: { style: { corner: 'cut' } } }).doc
    expect(['p0', 'p1', 'p2', 'kiln'].map((id) => cornerOf(cut, id))).toEqual([CUT_CORNER, CUT_CORNER, CUT_CORNER, undefined])
    for (const off of ['round', null]) {
      const round = run(cut, { op: 'updateWhere', shapes: POTS, set: { style: { corner: off } } }).doc
      expect(['p0', 'p1', 'p2'].map((id) => holdsWord(round, id))).toEqual([false, false, false])
    }
  })

  it('round and null over shapes that say nothing of their corners leave every shape as it was, key for key', () => {
    const doc = pottery()
    const before = JSON.stringify(doc.nodes)
    for (const off of ['round', null]) expect(JSON.stringify(run(doc, { op: 'updateShape', shapes: 'all', style: { corner: off } }).doc.nodes)).toBe(before)
  })

  it.each(LATER_WORDS)('round and null take the word %s of a later build off a shape that a file brought: the field was named', (word) => {
    const brought = pottery()
    brought.nodes.kiln.style.corner = word
    for (const off of ['round', null]) expect(holdsWord(run(brought, { op: 'updateShape', shape: 'kiln', style: { corner: off } }).doc, 'kiln')).toBe(false)
  })

  it('cut and round in one batch: the last one stands', () => {
    const one = (corner: string): Op => ({ op: 'updateShape', shape: 'kiln', style: { corner } })
    expect(holdsWord(run(pottery(), one('cut'), one('round')).doc, 'kiln')).toBe(false)
    expect(cornerOf(run(pottery(), one('round'), one('cut')).doc, 'kiln')).toBe(CUT_CORNER)
  })

  it('another word of the style leaves the cut, and the cut leaves the other words', () => {
    const cut = run(pottery(), { op: 'updateShape', shape: 'kiln', style: { corner: 'cut', radius: 12 } }).doc
    const inked = run(cut, { op: 'updateShape', shape: 'kiln', style: { fill: '#224466' } }).doc
    expect(inked.nodes.kiln.style).toEqual({ ...cut.nodes.kiln.style, fill: '#224466' })
  })
})

describe('what is no value under corner', () => {
  it(`walks ${NO_VALUES.length} values through three doors`, () => {
    expect(NO_VALUES.length).toBeGreaterThanOrEqual(30)
    expect(new Set(NO_VALUES.map(([what]) => what)).size).toBe(NO_VALUES.length)
  })

  describe.each(DOORS)('through $door', ({ door, path, op }) => {
    it.each(NO_VALUES)('%s is refused by the one fixed sentence of its path, to the letter, and nothing of the batch is laid', (_what, value) => {
      const doc = pottery()
      const before = bytes(doc)
      expect(refusal(doc, { op: 'updateShape', shape: 'wheel', style: { radius: 30 } }, op(value))).toBe(`ops[1] (${door}): ${mustBe(path)}`)
      expect(bytes(doc)).toBe(before)
    })
  })

  it('a name of every object under corner reaches nothing: no object gains the word', () => {
    for (const name of ['__proto__', 'constructor', 'prototype']) refusal(pottery(), { op: 'updateShape', shape: 'kiln', style: { corner: name } })
    expect(Object.hasOwn(Object.prototype, 'corner')).toBe(false)
    expect(({} as { corner?: unknown }).corner).toBeUndefined()
  })

  it.each<[what: string, op: Op]>([
    ['at the top of addShape', { op: 'addShape', id: 'jug', kind: 'box', label: 'Jug', corner: 'cut' }],
    ['at the top of updateShape', { op: 'updateShape', shape: 'kiln', corner: 'cut' }],
    ['in the set of updateWhere', { op: 'updateWhere', shapes: { kind: 'box' }, set: { corner: 'cut' } }],
    ['in the style of a new connector', { op: 'connect', from: 'kiln', to: 'wheel', style: { corner: 'cut' } }],
  ])('corner %s is refused as a field that the operation does not know', (_what, op) => {
    const said = refusal(pottery(), op)
    expect(said).toMatch(/unknown field/i)
    expect(said).toContain('corner')
    expect(said).not.toContain('must be "cut"')
  })
})

describe('a cut that is kept and not drawn', () => {
  /** The lines that the second answer has and the first has not, each from the name of the field on. */
  const gained = (before: string[], after: string[]): string[] => after.filter((line) => !before.includes(line)).map((line) => line.slice(line.indexOf('"corner"')))
  const otherKinds = (shapes: number): string =>
    `"corner" cuts the corners of a box, a rounded box and a zone: ${shapes} other ${shapes === 1 ? 'shape keeps' : 'shapes keep'} the word and ${shapes === 1 ? 'draws' : 'draw'} no cut corner.`
  const noRadius = (shapes: number): string =>
    `"corner" cuts a corner as wide as its radius: ${shapes} ${shapes === 1 ? 'box has' : 'boxes have'} no "radius" and ${shapes === 1 ? 'stays' : 'stay'} square until one is set.`
  const plain = (doc: ArchDocument, shapes: unknown) => run(doc, { op: 'updateShape', shapes, style: {} }).warnings

  it('a kind that does not answer keeps the word, and the answer counts such shapes in one line', () => {
    const { doc, warnings } = run(pottery(), { op: 'updateShape', shapes: ['vat', 'label', 'wheel'], style: { corner: 'cut' } })
    expect(['vat', 'label'].map((id) => cornerOf(doc, id))).toEqual([CUT_CORNER, CUT_CORNER])
    expect(gained(plain(pottery(), ['vat', 'label', 'wheel']), warnings)).toEqual([otherKinds(2)])
  })

  it('a plain box with no radius keeps the word, and the answer counts such boxes in one line; with a radius in the same style it says nothing', () => {
    const { doc, warnings } = run(pottery(), { op: 'updateShape', shape: 'kiln', style: { corner: 'cut' } })
    expect(cornerOf(doc, 'kiln')).toBe(CUT_CORNER)
    expect(gained(plain(pottery(), ['kiln']), warnings)).toEqual([noRadius(1)])
    expect(gained(plain(pottery(), ['kiln']), run(pottery(), { op: 'updateShape', shape: 'kiln', style: { corner: 'cut', radius: 12 } }).warnings)).toEqual([])
  })

  it('a rounded box and a zone with no radius are cut by the corner of their kind: the answer gains no line', () => {
    expect(gained(plain(pottery(), ['wheel', 'yard']), run(pottery(), { op: 'updateShape', shapes: ['wheel', 'yard'], style: { corner: 'cut' } }).warnings)).toEqual([])
  })

  it('a batch over many says each sentence once, with its count', () => {
    const many = applyOps(
      pottery(),
      Array.from({ length: 40 }, (_, at) => ({ op: 'addShape', id: `b${at}`, kind: at % 2 ? 'box' : 'ellipse', label: `Bowl ${at}` })),
    ).doc
    const ids = Array.from({ length: 40 }, (_, at) => `b${at}`)
    const ops = ids.map((shape) => ({ op: 'updateShape', shape, style: { corner: 'cut' } }))
    expect(gained(run(many, ...ids.map((shape) => ({ op: 'updateShape', shape, style: {} }))).warnings, run(many, ...ops).warnings).sort()).toEqual([noRadius(20), otherKinds(20)].sort())
  })

  it('addShape says the same two sentences', () => {
    const { warnings } = run(pottery(), { op: 'addShape', id: 'jug', kind: 'box', label: 'Jug', style: { corner: 'cut' } }, { op: 'addShape', id: 'urn', kind: 'cylinder', label: 'Urn', style: { corner: 'cut' } })
    const without = run(pottery(), { op: 'addShape', id: 'jug', kind: 'box', label: 'Jug' }, { op: 'addShape', id: 'urn', kind: 'cylinder', label: 'Urn' }).warnings
    expect(gained(without, warnings).sort()).toEqual([noRadius(1), otherKinds(1)].sort())
  })

  it('round and null say nothing', () => {
    for (const off of ['round', null]) expect(run(pottery(), { op: 'updateShape', shapes: 'all', style: { corner: off } }).warnings).toEqual(plain(pottery(), 'all'))
  })
})

describe('what the stage is handed', () => {
  it.each(['kiln', 'wheel', 'yard'])('for %s set by the operation is what it is handed for a shape whose file says the word, with and without a radius', (id) => {
    for (const radius of [undefined, 14]) {
      const set = run(pottery(), { op: 'updateShape', shape: id, style: { corner: 'cut', ...(radius === undefined ? {} : { radius }) } }).doc.nodes[id]
      const file = JSON.parse(bytes(pottery())) as { nodes: Record<string, { style: Record<string, unknown> }> }
      Object.assign(file.nodes[id].style, { corner: 'cut' }, radius === undefined ? {} : { radius })
      const read = parseDocument(file).doc.nodes[id]
      expect(read.style).toEqual(set.style)
      expect(cornerHanded(set.kind, set.size, set.style)).toBe(cornerHanded(read.kind, read.size, read.style))
      expect(cornerHanded(set.kind, set.size, set.style)).toMatchObject({ cut: true })
    }
  })

  it('a drawing that an operation cut saves and opens with the word, and saves again to the same bytes', () => {
    const cut = run(pottery(), { op: 'updateShape', shapes: ['kiln', 'wheel', 'yard'], style: { corner: 'cut', radius: 12 } }).doc
    const again = parseDocument(JSON.parse(bytes(cut))).doc
    expect(['kiln', 'wheel', 'yard'].map((id) => cornerOf(again, id))).toEqual([CUT_CORNER, CUT_CORNER, CUT_CORNER])
    expect(bytes(again)).toBe(bytes(cut))
  })
})

describe('the count of the work of a batch', () => {
  /** What a batch tells the count, by the table of the kinds and by the shapes on their layers. */
  function told(doc: ArchDocument, ops: Op[]): { told: number; layers: number } {
    Object.assign(heard, { told: 0, layers: 0 })
    applyOps(doc, ops)
    return { ...heard }
  }

  it('a batch of updateShape with corner tells what the same batch with radius tells', () => {
    const doc = potteryOf(60)
    const batch = (style: Op): Op[] => Array.from({ length: 60 }, (_, at) => ({ op: 'updateShape', shape: `p${at}`, style }))
    expect(told(doc, batch({ corner: 'cut' }))).toEqual(told(doc, batch({ radius: 20 })))
  })

  it('updateWhere with corner tells what it tells with radius', () => {
    const doc = potteryOf(60)
    const where = (style: Op): Op[] => [{ op: 'updateWhere', shapes: POTS, set: { style } }]
    expect(told(doc, where({ corner: 'cut' }))).toEqual(told(doc, where({ radius: 20 })))
  })
})
