import { describe, expect, it, vi } from 'vitest'
import { createDocument } from '../model/defaults'
import { flattenToRoot, subDiagramsOf } from '../model/diagrams'
import type { ArchDocument, NodeItem, ShapeDash } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { BRACKETS, withFrame, withZoneDash, zoneFrame } from '../model/zoneWords'
import { applyOps } from './ops'

/**
 * An operation gives a zone corner brackets and takes them off by one word of the style of the shape, `frame`:
 * "brackets" lays them, "whole" and null take them off. A dash that an operation lays takes the brackets off,
 * as the row of the dashes does, unless the same style says brackets too. Anything else under the word is
 * refused by one fixed sentence that names the field and shows nothing of what was sent.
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

/**
 * A garden: two zones (a bed, and a plot in dashes), a shed and a barrel on the main diagram and, in the
 * diagram inside the shed, a zone (a tray) and a pot.
 */
function garden(): ArchDocument {
  return applyOps(createDocument('Garden'), [
    { op: 'addShape', id: 'bed', kind: 'zone', label: 'Bed' },
    { op: 'addShape', id: 'plot', kind: 'zone', label: 'Plot', style: { dash: 'dashed' } },
    { op: 'addShape', id: 'shed', kind: 'roundedBox', label: 'Shed' },
    { op: 'addShape', id: 'barrel', kind: 'cylinder', label: 'Barrel' },
    { op: 'createSubDiagram', shape: 'shed', name: 'Inside the shed' },
    { op: 'addShape', id: 'tray', kind: 'zone', label: 'Tray', diagram: 'g1' },
    { op: 'addShape', id: 'pot', kind: 'box', label: 'Pot', diagram: 'g1' },
  ]).doc
}

/** A garden of that many zones, each named Row and a number. */
function gardenOf(rows: number): ArchDocument {
  return applyOps(
    createDocument('Rows'),
    Array.from({ length: rows }, (_, at) => ({ op: 'addShape', id: `r${at}`, kind: 'zone', label: `Row ${at}` })),
  ).doc
}

/** The rule that finds the rows of `gardenOf`. */
const ROWS = { labelMatches: '^Row ' }

const run = (doc: ArchDocument, ...ops: Op[]) => applyOps(doc, ops)
const bytes = (doc: ArchDocument): string => serializeDocument(doc)

/** A shape of the garden, on the main diagram or inside the shed. */
function shape(doc: ArchDocument, id: string): NodeItem {
  const root = flattenToRoot(doc)
  return root.nodes[id] ?? subDiagramsOf(root).g1.nodes[id]
}

/** What the style of a shape says of its frame and of its dash: the text `no key` where it holds none. */
function said(doc: ArchDocument, id: string): { frame: unknown; dash: unknown } {
  const style = shape(doc, id).style
  return { frame: 'frame' in style ? style.frame : 'no key', dash: 'dash' in style ? style.dash : 'no key' }
}

/** What a batch is refused with; nothing where it is taken. */
function refusal(doc: ArchDocument, ...ops: Op[]): string {
  try {
    applyOps(doc, ops)
  } catch (error) {
    return (error as Error).message
  }
  return ''
}

/** The three doors of the word, each with the path that its refusal names and the operation that carries a style to a zone there. */
const DOORS: Array<{ door: string; path: string; op: (style: Op, inside?: boolean) => Op; on: (inside?: boolean) => string }> = [
  {
    door: 'addShape',
    path: 'style.frame',
    op: (style, inside) => ({ op: 'addShape', id: 'pond', kind: 'zone', label: 'Pond', style, ...(inside ? { diagram: 'g1' } : {}) }),
    on: () => 'pond',
  },
  {
    door: 'updateShape',
    path: 'style.frame',
    op: (style, inside) => (inside ? { op: 'updateShape', shape: 'tray', diagram: 'g1', style } : { op: 'updateShape', shape: 'bed', style }),
    on: (inside) => (inside ? 'tray' : 'bed'),
  },
  {
    door: 'updateWhere',
    path: 'set.style.frame',
    op: (style, inside) => ({ op: 'updateWhere', shapes: { labelMatches: inside ? '^Tray$' : '^Bed$' }, set: { style }, ...(inside ? { diagram: 'g1' } : {}) }),
    on: (inside) => (inside ? 'tray' : 'bed'),
  },
]

/** The doors that write on a shape that stands. */
const ON_A_SHAPE = DOORS.filter(({ door }) => door !== 'addShape')

const NO_KEYS = { frame: 'no key', dash: 'no key' }
const BRACKETS_ALONE = { frame: BRACKETS, dash: 'no key' }

describe('the corner brackets of a zone by an operation', () => {
  describe.each(DOORS)('through $door', ({ op, on }) => {
    it.each([false, true])('brackets lays the word on a zone and the zone draws brackets (inside a shape: %s)', (inside) => {
      const doc = run(garden(), op({ frame: 'brackets' }, inside)).doc
      expect(said(doc, on(inside))).toEqual(BRACKETS_ALONE)
      expect(zoneFrame('zone', shape(doc, on(inside)).style)).toBe(BRACKETS)
    })

    it.each<[what: string, value: unknown]>([
      ['whole', 'whole'],
      ['null', null],
    ])('%s behind brackets takes the word off, and no key is left', (_what, value) => {
      // A new shape cannot be written a second time: its second shape says the word and the off word in one batch of its own.
      const second = on() === 'pond' ? { ...op({ frame: value }), id: 'pool' } : op({ frame: value })
      const doc = run(garden(), op({ frame: 'brackets' }), second).doc
      expect(said(doc, on() === 'pond' ? 'pool' : on())).toEqual(NO_KEYS)
    })

    it('brackets with a dash in the same style are both kept as sent, and brackets with solid are brackets alone', () => {
      expect(said(run(garden(), op({ frame: 'brackets', dash: 'dotted' })).doc, on())).toEqual({ frame: BRACKETS, dash: 'dotted' })
      expect(said(run(garden(), op({ dash: 'dashed', frame: 'brackets' })).doc, on())).toEqual({ frame: BRACKETS, dash: 'dashed' })
      expect(said(run(garden(), op({ frame: 'brackets', dash: 'solid' })).doc, on())).toEqual(BRACKETS_ALONE)
    })

    it('a dash with whole or null in the same style is the dash alone', () => {
      for (const frame of ['whole', null]) expect(said(run(garden(), op({ dash: 'dashed', frame })).doc, on())).toEqual({ frame: 'no key', dash: 'dashed' })
    })
  })

  it.each(ON_A_SHAPE)('brackets through $door take the dashes off a zone in dashes', ({ door }) => {
    const op = door === 'updateShape' ? { op: 'updateShape', shape: 'plot', style: { frame: 'brackets' } } : { op: 'updateWhere', shapes: { labelMatches: '^Plot$' }, set: { style: { frame: 'brackets' } } }
    expect(said(garden(), 'plot')).toEqual({ frame: 'no key', dash: 'dashed' })
    expect(said(run(garden(), op).doc, 'plot')).toEqual(BRACKETS_ALONE)
  })

  it.each(ON_A_SHAPE)('whole and null through $door on a zone that says brackets and a dash leave the dash', ({ op, on }) => {
    for (const frame of ['whole', null]) expect(said(run(garden(), op({ frame: 'brackets', dash: 'dotted' }), op({ frame })).doc, on())).toEqual({ frame: 'no key', dash: 'dotted' })
  })

  it('whole and null on shapes that say no word leave the drawing as the same batch with an empty style leaves it, byte for byte', () => {
    const base = garden()
    const plain = bytes(run(base, { op: 'updateShape', shapes: 'all', style: {} }).doc)
    for (const frame of ['whole', null]) expect(bytes(run(base, { op: 'updateShape', shapes: 'all', style: { frame } }).doc)).toBe(plain)
  })

  it('updateWhere lays the word on every shape that its rule finds, in every diagram with everywhere, and on no other', () => {
    const doc = run(garden(), { op: 'updateWhere', shapes: { kind: 'zone' }, everywhere: true, set: { style: { frame: 'brackets' } } }).doc
    expect(['bed', 'plot', 'tray'].map((id) => said(doc, id))).toEqual([BRACKETS_ALONE, BRACKETS_ALONE, BRACKETS_ALONE])
    expect(['shed', 'barrel', 'pot'].map((id) => said(doc, id))).toEqual([NO_KEYS, NO_KEYS, NO_KEYS])
  })

  it('a drawing whose zones say the word saves and opens with it, and saves again to the same bytes', () => {
    const laid = run(garden(), { op: 'updateShape', shapes: ['bed', 'plot'], style: { frame: 'brackets' } }).doc
    const again = parseDocument(JSON.parse(bytes(laid))).doc
    expect(['bed', 'plot'].map((id) => said(again, id))).toEqual([BRACKETS_ALONE, BRACKETS_ALONE])
    expect(bytes(again)).toBe(bytes(laid))
  })
})

describe('a dash that an operation lays on a zone with brackets', () => {
  const bracketed = (): ArchDocument => run(garden(), { op: 'updateShape', shapes: ['bed', 'plot', 'barrel'], style: { frame: 'brackets' } }).doc

  describe.each(ON_A_SHAPE)('through $door', ({ op, on }) => {
    it.each<[dash: string, left: unknown]>([
      ['dashed', 'dashed'],
      ['dotted', 'dotted'],
      ['solid', 'no key'],
    ])('%s takes the brackets off', (dash, left) => {
      expect(said(run(bracketed(), op({ dash })).doc, on())).toEqual({ frame: 'no key', dash: left })
    })
  })

  it('a style that says no dash and no frame leaves the brackets', () => {
    expect(said(run(bracketed(), { op: 'updateShape', shape: 'bed', style: { fill: '#224466' } }, { op: 'updateShape', shape: 'bed', label: 'Long bed' }).doc, 'bed')).toEqual(BRACKETS_ALONE)
  })

  it('a dash takes the word off a shape that is no zone and keeps it', () => {
    expect(said(bracketed(), 'barrel')).toEqual(BRACKETS_ALONE)
    expect(said(run(bracketed(), { op: 'updateShape', shape: 'barrel', style: { dash: 'dashed' } }).doc, 'barrel')).toEqual({ frame: 'no key', dash: 'dashed' })
  })

  it('in one batch the last word stands: brackets behind dashes are brackets, dashes behind brackets are dashes', () => {
    const one = (style: Op): Op => ({ op: 'updateShape', shape: 'bed', style })
    expect(said(run(garden(), one({ dash: 'dashed' }), one({ frame: 'brackets' })).doc, 'bed')).toEqual(BRACKETS_ALONE)
    expect(said(run(garden(), one({ frame: 'brackets' }), one({ dash: 'dashed' })).doc, 'bed')).toEqual({ frame: 'no key', dash: 'dashed' })
  })
})

describe('the four choices of the row of the dashes by an operation', () => {
  /** Zones as a hand or a file may leave them, each made by one style of addShape. */
  const STARTS: Array<[what: string, style: Op]> = [
    ['a whole zone', {}],
    ['a zone in dashes', { dash: 'dashed' }],
    ['a zone with brackets', { frame: 'brackets' }],
    ['a zone that says brackets and dots', { frame: 'brackets', dash: 'dotted' }],
  ]
  const started = (style: Op): ArchDocument => run(createDocument('Lawn'), { op: 'addShape', id: 'lawn', kind: 'zone', label: 'Lawn', style }).doc
  const lawn = (doc: ArchDocument): NodeItem => flattenToRoot(doc).nodes.lawn

  describe.each(STARTS)('on %s', (_what, style) => {
    it.each<[choice: string, dash: ShapeDash | undefined]>([
      ['solid', undefined],
      ['dashed', 'dashed'],
      ['dotted', 'dotted'],
    ])('dash %s writes the style that the writer of the dashes writes', (choice, dash) => {
      const before = lawn(started(style)).style
      expect(lawn(run(started(style), { op: 'updateShape', shape: 'lawn', style: { dash: choice } }).doc).style).toEqual(withZoneDash(before, dash))
    })

    it('frame brackets writes the style that the writer of the brackets writes', () => {
      const before = lawn(started(style)).style
      expect(lawn(run(started(style), { op: 'updateShape', shape: 'lawn', style: { frame: 'brackets' } }).doc).style).toEqual(withFrame(before, BRACKETS))
    })
  })
})

describe('brackets that are kept and not drawn', () => {
  /** The lines that the second answer has and the first has not, each from the name of the field on. */
  const gained = (before: string[], after: string[]): string[] => after.filter((line) => !before.includes(line)).map((line) => line.slice(line.indexOf('"frame"')))
  const otherKinds = (shapes: number): string => `"frame" lays corner brackets on a zone: ${shapes} other ${shapes === 1 ? 'shape keeps' : 'shapes keep'} the word and ${shapes === 1 ? 'draws' : 'draw'} no brackets.`
  const plain = (shapes: unknown) => run(garden(), { op: 'updateShape', shapes, style: {} }).warnings

  it('a shape that is no zone keeps the word, and the answer counts such shapes in one line', () => {
    const { doc, warnings } = run(garden(), { op: 'updateShape', shapes: ['shed', 'barrel', 'bed'], style: { frame: 'brackets' } })
    expect(['shed', 'barrel', 'bed'].map((id) => said(doc, id).frame)).toEqual([BRACKETS, BRACKETS, BRACKETS])
    expect(gained(plain(['shed', 'barrel', 'bed']), warnings)).toEqual([otherKinds(2)])
  })

  it('a new shape that is no zone keeps the word and the answer says so; a new zone says nothing', () => {
    const add = (kind: string, style: Op): Op => ({ op: 'addShape', id: 'pond', kind, label: 'Pond', style })
    const box = run(garden(), add('box', { frame: 'brackets' }))
    expect(said(box.doc, 'pond').frame).toBe(BRACKETS)
    expect(gained(run(garden(), add('box', {})).warnings, box.warnings)).toEqual([otherKinds(1)])
    expect(run(garden(), add('zone', { frame: 'brackets' })).warnings).toEqual(run(garden(), add('zone', {})).warnings)
  })

  it('updateWhere over zones and other shapes says the one line, with the count of the others', () => {
    const { warnings } = run(garden(), { op: 'updateWhere', shapes: {}, set: { style: { frame: 'brackets' } } })
    expect(gained(run(garden(), { op: 'updateWhere', shapes: {}, set: { style: {} } }).warnings, warnings)).toEqual([otherKinds(2)])
  })

  it('zones alone, and whole or null on any shape, add no line to the answer', () => {
    expect(run(garden(), { op: 'updateShape', shapes: ['bed', 'plot'], style: { frame: 'brackets' } }).warnings).toEqual(plain(['bed', 'plot']))
    for (const frame of ['whole', null]) expect(run(garden(), { op: 'updateShape', shapes: 'all', style: { frame } }).warnings).toEqual(plain('all'))
  })
})

/** The one sentence that refuses what is no value, from the name of the field on. */
const mustBe = (path: string): string => `"${path}" must be "brackets", "whole" or null.`

const mark = (code: number): string => String.fromCodePoint(code)

/** What is no value for the word, each said by what it is; a hidden character by its number. */
const NO_VALUES: [what: string, value: unknown][] = [
  ['the word none', 'none'],
  ['the word solid, which a dash takes', 'solid'],
  ['the word dashed, which a dash takes', 'dashed'],
  ['Brackets with a capital', 'Brackets'],
  ['WHOLE in capitals', 'WHOLE'],
  ['brackets behind a blank', ' brackets'],
  ['brackets before a blank', 'brackets '],
  ['the empty text', ''],
  ['a number', 1],
  ['nought', 0],
  ['true', true],
  ['false', false],
  ['a list that holds brackets', ['brackets']],
  ['an empty list', []],
  ['a record that says brackets', { brackets: true }],
  ['a text of 100,000 letters', 'b'.repeat(100_000)],
  ['brackets behind the mark 8238, which turns the writing', `${mark(8238)}brackets`],
  ['brackets before the mark 10, a line break', `brackets${mark(10)}`],
  ['brackets behind the mark 27, an escape', `${mark(27)}[31mbrackets`],
  ['brackets with the mark 8203, which has no width, inside', `brac${mark(8203)}kets`],
  ['the name __proto__', '__proto__'],
  ['the name constructor', 'constructor'],
  ['the name toString', 'toString'],
]

describe('what is no value under frame', () => {
  it(`walks ${NO_VALUES.length} values through three doors, each named once`, () => {
    expect(NO_VALUES.length).toBeGreaterThanOrEqual(23)
    expect(new Set(NO_VALUES.map(([what]) => what)).size).toBe(NO_VALUES.length)
  })

  describe.each(DOORS)('through $door', ({ door, path, op }) => {
    it.each(NO_VALUES)('%s is refused by the one fixed sentence of its path, to the letter, and nothing of the batch is laid', (_what, value) => {
      const doc = garden()
      const before = bytes(doc)
      expect(refusal(doc, { op: 'updateShape', shape: 'barrel', style: { fill: '#224466' } }, op({ frame: value }))).toBe(`ops[1] (${door}): ${mustBe(path)}`)
      expect(bytes(doc)).toBe(before)
    })
  })

  it('a name of every object under frame reaches nothing: no object gains the word', () => {
    for (const name of ['__proto__', 'constructor', 'toString']) refusal(garden(), { op: 'updateShape', shape: 'bed', style: { frame: name } })
    expect(Object.hasOwn(Object.prototype, 'frame')).toBe(false)
    expect(({} as { frame?: unknown }).frame).toBeUndefined()
  })

  it.each<[what: string, op: Op]>([
    ['at the top of addShape', { op: 'addShape', id: 'pond', kind: 'zone', label: 'Pond', frame: 'brackets' }],
    ['at the top of updateShape', { op: 'updateShape', shape: 'bed', frame: 'brackets' }],
    ['in the set of updateWhere', { op: 'updateWhere', shapes: { kind: 'zone' }, set: { frame: 'brackets' } }],
    ['in the style of a new connector', { op: 'connect', from: 'shed', to: 'barrel', style: { frame: 'brackets' } }],
  ])('frame %s is refused as a field that the operation does not know', (_what, op) => {
    const told = refusal(garden(), op)
    expect(told).toMatch(/unknown field/i)
    expect(told).toContain('frame')
    expect(told).not.toContain('must be "brackets"')
  })
})

describe('the count of the work of a batch', () => {
  /** What a batch tells the count, by the table of the kinds and by the shapes on their layers. */
  function told(doc: ArchDocument, ops: Op[]): { told: number; layers: number } {
    Object.assign(heard, { told: 0, layers: 0 })
    applyOps(doc, ops)
    return { ...heard }
  }

  it('a batch of updateShape with frame tells what the same batch with dash tells', () => {
    const doc = gardenOf(60)
    const batch = (style: Op): Op[] => Array.from({ length: 60 }, (_, at) => ({ op: 'updateShape', shape: `r${at}`, style }))
    expect(told(doc, batch({ frame: 'brackets' }))).toEqual(told(doc, batch({ dash: 'dashed' })))
  })

  it('updateWhere with frame tells what it tells with dash', () => {
    const doc = gardenOf(60)
    const where = (style: Op): Op[] => [{ op: 'updateWhere', shapes: ROWS, set: { style } }]
    expect(told(doc, where({ frame: 'brackets' }))).toEqual(told(doc, where({ dash: 'dashed' })))
  })
})
