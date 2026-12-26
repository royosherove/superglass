import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { flattenToRoot, subDiagramsOf } from '../model/diagrams'
import type { ArchDocument, LabelMode, NodeItem } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { applyOps } from './ops'

/**
 * An operation says how the name of ONE shape is shown, whatever the drawing says for the others, by one word of
 * the style of the shape, `labelMode`: "flat" and "billboard" are laid as written, null takes the word off.
 * Anything else is refused by one fixed sentence that names the field and shows nothing of what was sent.
 */

type Op = Record<string, unknown>

/** A harbour: a crane, a quay and a shed on the main diagram and, in the diagram inside the shed, a crate and a pallet. */
function harbour(): ArchDocument {
  return applyOps(createDocument('Harbour'), [
    { op: 'addShape', id: 'crane', kind: 'box', label: 'Crane' },
    { op: 'addShape', id: 'quay', kind: 'box', label: 'Quay' },
    { op: 'addShape', id: 'shed', kind: 'roundedBox', label: 'Shed' },
    { op: 'createSubDiagram', shape: 'shed', name: 'Inside the shed' },
    { op: 'addShape', id: 'crate', kind: 'box', label: 'Crate', diagram: 'g1' },
    { op: 'addShape', id: 'pallet', kind: 'cylinder', label: 'Pallet', diagram: 'g1' },
  ]).doc
}

const MAIN = ['crane', 'quay', 'shed']
const INSIDE = ['crate', 'pallet']
const MODES: LabelMode[] = ['flat', 'billboard']

const run = (doc: ArchDocument, ...ops: Op[]) => applyOps(doc, ops)
const bytes = (doc: ArchDocument): string => serializeDocument(doc)

/** A shape of the harbour, on the main diagram or inside the shed. */
function shape(doc: ArchDocument, id: string): NodeItem {
  const root = flattenToRoot(doc)
  return root.nodes[id] ?? subDiagramsOf(root).g1.nodes[id]
}

const modeOf = (doc: ArchDocument, id: string): unknown => shape(doc, id).style.labelMode
const holdsWord = (doc: ArchDocument, id: string): boolean => 'labelMode' in shape(doc, id).style
/** The word of each of these shapes; the text `no key` where its style holds none. */
const words = (doc: ArchDocument, ids: string[]): unknown[] => ids.map((id) => (holdsWord(doc, id) ? modeOf(doc, id) : 'no key'))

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
const DOORS: Array<{ door: string; path: string; op: (labelMode: unknown, inside?: boolean) => Op; on: (inside?: boolean) => string }> = [
  {
    door: 'addShape',
    path: 'style.labelMode',
    op: (labelMode, inside) => ({ op: 'addShape', id: 'buoy', kind: 'box', label: 'Buoy', style: { labelMode }, ...(inside ? { diagram: 'g1' } : {}) }),
    on: () => 'buoy',
  },
  {
    door: 'updateShape',
    path: 'style.labelMode',
    op: (labelMode, inside) => (inside ? { op: 'updateShape', shape: 'crate', diagram: 'g1', style: { labelMode } } : { op: 'updateShape', shape: 'crane', style: { labelMode } }),
    on: (inside) => (inside ? 'crate' : 'crane'),
  },
  {
    door: 'updateWhere',
    path: 'set.style.labelMode',
    op: (labelMode, inside) => ({ op: 'updateWhere', shapes: { labelMatches: inside ? '^Crate$' : '^Crane$' }, set: { style: { labelMode } }, ...(inside ? { diagram: 'g1' } : {}) }),
    on: (inside) => (inside ? 'crate' : 'crane'),
  },
]

/** The one sentence that refuses what is no value, from the name of the field on. */
const mustBe = (path: string): string => `"${path}" must be "flat", "billboard" or null.`

const mark = (code: number): string => String.fromCodePoint(code)

/** What is no value for the word, each said by what it is; a hidden character by its number. */
const NO_VALUES: [what: string, value: unknown][] = [
  ['the word none', 'none'],
  ['the word document, which a picture takes', 'document'],
  ['Flat with a capital', 'Flat'],
  ['BILLBOARD in capitals', 'BILLBOARD'],
  ['flat behind a blank', ' flat'],
  ['flat before a blank', 'flat '],
  ['the empty text', ''],
  ['a number', 1],
  ['nought', 0],
  ['true', true],
  ['false', false],
  ['a list that holds flat', ['flat']],
  ['an empty list', []],
  ['a record that says flat', { flat: true }],
  ['a text of 100,000 letters', 'f'.repeat(100_000)],
  ['flat behind the mark 8238, which turns the writing', `${mark(8238)}flat`],
  ['flat before the mark 10, a line break', `flat${mark(10)}`],
  ['flat behind the mark 27, an escape', `${mark(27)}[31mflat`],
  ['the name __proto__', '__proto__'],
  ['the name constructor', 'constructor'],
  ['the name toString', 'toString'],
]

describe('the label mode of one shape by an operation', () => {
  describe.each(DOORS)('through $door', ({ op, on }) => {
    it.each(MODES)('%s is laid on a shape of the main diagram and on a shape of an inner diagram', (mode) => {
      expect(modeOf(run(harbour(), op(mode)).doc, on())).toBe(mode)
      expect(modeOf(run(harbour(), op(mode, true)).doc, on(true))).toBe(mode)
    })

    it('a word equal to the setting of the drawing is kept', () => {
      const doc = harbour()
      expect(modeOf(run(doc, op(doc.settings.labelMode)).doc, on())).toBe(doc.settings.labelMode)
    })
  })

  it.each(DOORS.filter(({ door }) => door !== 'addShape'))('null through $door takes the word off a shape that says one, and no key is left', ({ op, on }) => {
    const said = run(harbour(), op('billboard'), op('flat', true)).doc
    const off = run(said, op(null), op(null, true)).doc
    expect(words(off, [on(), on(true)])).toEqual(['no key', 'no key'])
  })

  it('addShape with null makes a shape with no key, and so does addShape that says no word', () => {
    const { doc } = run(harbour(), { op: 'addShape', id: 'buoy', kind: 'box', label: 'Buoy', style: { labelMode: null } }, { op: 'addShape', id: 'float', kind: 'box', label: 'Float', style: { fill: '#224466' } })
    expect(words(doc, ['buoy', 'float'])).toEqual(['no key', 'no key'])
  })

  it('null on shapes that say no word changes nothing of them, key for key', () => {
    const doc = harbour()
    const after = run(doc, { op: 'updateShape', shapes: 'all', style: { labelMode: null } }, { op: 'updateWhere', shapes: {}, everywhere: true, set: { style: { labelMode: null } } }).doc
    expect(bytes(after)).toBe(bytes(doc))
  })

  it('updateWhere lays the word on every shape that its rule finds and on no other', () => {
    const doc = run(harbour(), { op: 'updateWhere', shapes: { kind: 'box' }, set: { style: { labelMode: 'flat' } } }).doc
    expect(words(doc, [...MAIN, ...INSIDE])).toEqual(['flat', 'flat', 'no key', 'no key', 'no key'])
  })

  it('updateWhere with everywhere lays the word in every diagram, and null there takes it off every shape', () => {
    const laid = run(harbour(), { op: 'updateWhere', shapes: {}, everywhere: true, set: { style: { labelMode: 'billboard' } } }).doc
    expect(words(laid, [...MAIN, ...INSIDE])).toEqual(['billboard', 'billboard', 'billboard', 'billboard', 'billboard'])
    const off = run(laid, { op: 'updateWhere', shapes: {}, everywhere: true, set: { style: { labelMode: null } } }).doc
    expect(words(off, [...MAIN, ...INSIDE])).toEqual(['no key', 'no key', 'no key', 'no key', 'no key'])
  })

  it('flat and billboard in one batch: the last one stands, and null behind a word takes it off', () => {
    const one = (labelMode: unknown): Op => ({ op: 'updateShape', shape: 'crane', style: { labelMode } })
    expect(words(run(harbour(), one('flat'), one('billboard')).doc, ['crane'])).toEqual(['billboard'])
    expect(words(run(harbour(), one('billboard'), one(null)).doc, ['crane'])).toEqual(['no key'])
  })

  it('a drawing whose shapes say the word saves and opens with it, and saves again to the same bytes', () => {
    const laid = run(harbour(), { op: 'updateShape', shape: 'crane', style: { labelMode: 'flat' } }, { op: 'updateShape', shape: 'crate', diagram: 'g1', style: { labelMode: 'billboard' } }).doc
    const again = parseDocument(JSON.parse(bytes(laid))).doc
    expect(words(again, ['crane', 'quay', 'crate'])).toEqual(['flat', 'no key', 'billboard'])
    expect(bytes(again)).toBe(bytes(laid))
  })
})

describe('an operation that says no label mode', () => {
  /** The harbour with flat on the crane, billboard on the crate, and no word on the others. */
  const pinned = (): ArchDocument => run(harbour(), { op: 'updateShape', shape: 'crane', style: { labelMode: 'flat' } }, { op: 'updateShape', shape: 'crate', diagram: 'g1', style: { labelMode: 'billboard' } }).doc
  const STOOD = ['flat', 'no key', 'no key', 'billboard', 'no key']

  it.each<[what: string, ops: Op[]]>([
    ['another word of the style', [{ op: 'updateShape', shapes: 'all', style: { fill: '#224466' } }]],
    ['a new shape', [{ op: 'addShape', id: 'buoy', kind: 'box', label: 'Buoy' }]],
    ['a new kind', [{ op: 'updateShape', shapes: ['crane', 'quay'], kind: 'cylinder' }]],
    ['a new concept', [{ op: 'updateShape', shapes: ['crane', 'quay'], concept: 'database' }]],
    ['the label mode of the drawing, each way', [{ op: 'setSettings', labelMode: 'flat' }, { op: 'setSettings', labelMode: 'billboard' }]],
    ['another shape theme', [{ op: 'setSettings', shapeTheme: 'tiles' }]],
  ])('%s leaves the key of every shape as it was', (_what, ops) => {
    const doc = run(pinned(), ...ops).doc
    expect(words(doc, [...MAIN, ...INSIDE])).toEqual(STOOD)
  })

  it('a copy made by copyShapes carries the word of its original', () => {
    const { doc } = run(pinned(), { op: 'copyShapes', shapes: ['crane', 'quay'] })
    const copies = Object.values(flattenToRoot(doc).nodes).filter((node) => !MAIN.includes(node.id))
    expect(copies.map((node) => [node.label, 'labelMode' in node.style ? node.style.labelMode : 'no key'])).toEqual([
      ['Crane', 'flat'],
      ['Quay', 'no key'],
    ])
  })
})

describe('what is no value under labelMode', () => {
  it(`walks ${NO_VALUES.length} values through three doors, each named once`, () => {
    expect(NO_VALUES.length).toBeGreaterThanOrEqual(21)
    expect(new Set(NO_VALUES.map(([what]) => what)).size).toBe(NO_VALUES.length)
  })

  describe.each(DOORS)('through $door', ({ door, path, op }) => {
    it.each(NO_VALUES)('%s is refused by the one fixed sentence of its path, to the letter, and nothing of the batch is laid', (_what, value) => {
      const doc = harbour()
      const before = bytes(doc)
      expect(refusal(doc, { op: 'updateShape', shape: 'quay', style: { fill: '#224466' } }, op(value))).toBe(`ops[1] (${door}): ${mustBe(path)}`)
      expect(bytes(doc)).toBe(before)
    })
  })

  it('a name of every object under labelMode reaches nothing: no object gains the word', () => {
    for (const name of ['__proto__', 'constructor', 'toString']) refusal(harbour(), { op: 'updateShape', shape: 'crane', style: { labelMode: name } })
    expect(Object.hasOwn(Object.prototype, 'labelMode')).toBe(false)
    expect(({} as { labelMode?: unknown }).labelMode).toBeUndefined()
  })

  it.each<[what: string, op: Op]>([
    ['at the top of addShape', { op: 'addShape', id: 'buoy', kind: 'box', label: 'Buoy', labelMode: 'flat' }],
    ['at the top of updateShape', { op: 'updateShape', shape: 'crane', labelMode: 'flat' }],
    ['in the set of updateWhere', { op: 'updateWhere', shapes: { kind: 'box' }, set: { labelMode: 'flat' } }],
    ['in the style of a new connector', { op: 'connect', from: 'crane', to: 'quay', style: { labelMode: 'flat' } }],
  ])('labelMode %s is refused as a field that the operation does not know', (_what, op) => {
    const said = refusal(harbour(), op)
    expect(said).toMatch(/unknown field/i)
    expect(said).toContain('labelMode')
    expect(said).not.toContain('must be "flat"')
  })

  it('the answer of a batch that lays the word says what the same batch says without it', () => {
    const plain = run(harbour(), { op: 'updateShape', shapes: 'all', style: {} })
    for (const labelMode of [...MODES, null]) expect(run(harbour(), { op: 'updateShape', shapes: 'all', style: { labelMode } }).warnings).toEqual(plain.warnings)
  })
})
