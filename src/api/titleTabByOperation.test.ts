import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { flattenToRoot, subDiagramsOf } from '../model/diagrams'
import type { ArchDocument, NodeItem } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { TAB, titleOnTab } from '../model/zoneWords'
import { applyOps } from './ops'

/**
 * An operation lays the title of a zone on a tab and takes it off by one word of the style of the shape,
 * `titleAs`: "tab" lays it, "corner" and null take it off. The word moves no other word of the style. Anything
 * else under it is refused by one fixed sentence that names the field and shows nothing of what was sent.
 */

type Op = Record<string, unknown>

/**
 * A harbour: two zones (a quay, and a dock in dashes), a crane and a buoy on the main diagram and, in the
 * diagram inside the crane, a zone (a cabin) and a lever.
 */
function harbour(): ArchDocument {
  return applyOps(createDocument('Harbour'), [
    { op: 'addShape', id: 'quay', kind: 'zone', label: 'Quay' },
    { op: 'addShape', id: 'dock', kind: 'zone', label: 'Dock', style: { dash: 'dashed' } },
    { op: 'addShape', id: 'crane', kind: 'roundedBox', label: 'Crane' },
    { op: 'addShape', id: 'buoy', kind: 'cylinder', label: 'Buoy' },
    { op: 'createSubDiagram', shape: 'crane', name: 'Inside the crane' },
    { op: 'addShape', id: 'cabin', kind: 'zone', label: 'Cabin', diagram: 'g1' },
    { op: 'addShape', id: 'lever', kind: 'box', label: 'Lever', diagram: 'g1' },
  ]).doc
}

const run = (doc: ArchDocument, ...ops: Op[]) => applyOps(doc, ops)
const bytes = (doc: ArchDocument): string => serializeDocument(doc)

/** A shape of the harbour, on the main diagram or inside the crane. */
function shape(doc: ArchDocument, id: string): NodeItem {
  const root = flattenToRoot(doc)
  return root.nodes[id] ?? subDiagramsOf(root).g1.nodes[id]
}

/** What the style of a shape says of the title: the text `no key` where it holds no such word. */
function said(doc: ArchDocument, id: string): unknown {
  const style = shape(doc, id).style
  return 'titleAs' in style ? style.titleAs : 'no key'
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
    path: 'style.titleAs',
    op: (style, inside) => ({ op: 'addShape', id: 'pier', kind: 'zone', label: 'Pier', style, ...(inside ? { diagram: 'g1' } : {}) }),
    on: () => 'pier',
  },
  {
    door: 'updateShape',
    path: 'style.titleAs',
    op: (style, inside) => (inside ? { op: 'updateShape', shape: 'cabin', diagram: 'g1', style } : { op: 'updateShape', shape: 'quay', style }),
    on: (inside) => (inside ? 'cabin' : 'quay'),
  },
  {
    door: 'updateWhere',
    path: 'set.style.titleAs',
    op: (style, inside) => ({ op: 'updateWhere', shapes: { labelMatches: inside ? '^Cabin$' : '^Quay$' }, set: { style }, ...(inside ? { diagram: 'g1' } : {}) }),
    on: (inside) => (inside ? 'cabin' : 'quay'),
  },
]

const OFF_WORDS: [what: string, value: unknown][] = [
  ['corner', 'corner'],
  ['null', null],
]

describe('the title of a zone on a tab by an operation', () => {
  describe.each(DOORS)('through $door', ({ op, on }) => {
    it.each([false, true])('tab lays the word on a zone and the zone lays its title on a tab (inside a shape: %s)', (inside) => {
      const doc = run(harbour(), op({ titleAs: 'tab' }, inside)).doc
      expect(said(doc, on(inside))).toBe(TAB)
      expect(titleOnTab('zone', shape(doc, on(inside)).style)).toBe(true)
    })

    it.each(OFF_WORDS)('%s behind tab takes the word off, and no key is left', (_what, value) => {
      // A new shape cannot be written a second time: its second shape says the off word in a batch of its own.
      const second = on() === 'pier' ? { ...op({ titleAs: value }), id: 'jetty' } : op({ titleAs: value })
      const doc = run(harbour(), op({ titleAs: 'tab' }), second).doc
      expect(said(doc, on() === 'pier' ? 'jetty' : on())).toBe('no key')
    })

    it('the word moves no other word of the style: a dash and brackets sent with it are laid as they are without it', () => {
      for (const style of [{ dash: 'dotted' }, { frame: 'brackets' }, { dash: 'dashed', frame: 'brackets' }, { fill: '#224466' }]) {
        const { titleAs, ...withTab } = shape(run(harbour(), op({ ...style, titleAs: 'tab' })).doc, on()).style
        expect(titleAs).toBe(TAB)
        expect(withTab).toEqual(shape(run(harbour(), op(style)).doc, on()).style)
      }
    })
  })

  it('tab on a zone in dashes and on a zone with brackets leaves the dashes and the brackets', () => {
    const doc = run(harbour(), { op: 'updateShape', shape: 'quay', style: { frame: 'brackets' } }, { op: 'updateShape', shapes: ['quay', 'dock'], style: { titleAs: 'tab' } }).doc
    expect([shape(doc, 'quay').style.frame, shape(doc, 'dock').style.dash, said(doc, 'quay'), said(doc, 'dock')]).toEqual(['brackets', 'dashed', TAB, TAB])
  })

  it('corner and null on shapes that say no word leave the drawing as the same batch with an empty style leaves it, byte for byte', () => {
    const base = harbour()
    const plain = bytes(run(base, { op: 'updateShape', shapes: 'all', style: {} }).doc)
    for (const [, titleAs] of OFF_WORDS) expect(bytes(run(base, { op: 'updateShape', shapes: 'all', style: { titleAs } }).doc)).toBe(plain)
  })

  it('corner takes off a word of a newer build that a file kept', () => {
    const newer = parseDocument(JSON.parse(bytes(harbour()).replace('"dash": "dashed"', '"dash": "dashed", "titleAs": "flag"'))).doc
    expect(said(newer, 'dock')).toBe('flag')
    expect(said(run(newer, { op: 'updateShape', shape: 'dock', style: { titleAs: 'corner' } }).doc, 'dock')).toBe('no key')
  })

  it('updateWhere lays the word on every shape that its rule finds, in every diagram with everywhere, and on no other', () => {
    const doc = run(harbour(), { op: 'updateWhere', shapes: { kind: 'zone' }, everywhere: true, set: { style: { titleAs: 'tab' } } }).doc
    expect(['quay', 'dock', 'cabin', 'crane', 'buoy', 'lever'].map((id) => said(doc, id))).toEqual([TAB, TAB, TAB, 'no key', 'no key', 'no key'])
  })

  it('a drawing whose zones say the word saves and opens with it, and saves again to the same bytes', () => {
    const doc = run(harbour(), { op: 'updateShape', shapes: ['quay', 'dock'], style: { titleAs: 'tab' } }).doc
    const opened = parseDocument(JSON.parse(bytes(doc))).doc
    expect([said(opened, 'quay'), said(opened, 'dock'), said(opened, 'buoy')]).toEqual([TAB, TAB, 'no key'])
    expect(bytes(opened)).toBe(bytes(doc))
  })
})

describe('a tab that is kept and not drawn', () => {
  /** The lines that the second answer has and the first has not, each from the name of the field on. */
  const gained = (before: string[], after: string[]): string[] => after.filter((line) => !before.includes(line)).map((line) => line.slice(line.indexOf('"titleAs"')))
  const otherKinds = (shapes: number): string => `"titleAs" lays the title of a zone on a tab: ${shapes} other ${shapes === 1 ? 'shape keeps' : 'shapes keep'} the word and ${shapes === 1 ? 'draws' : 'draw'} no tab.`
  const plain = (shapes: unknown) => run(harbour(), { op: 'updateShape', shapes, style: {} }).warnings

  it('a shape that is no zone keeps the word, and the answer counts such shapes in one line', () => {
    const { doc, warnings } = run(harbour(), { op: 'updateShape', shapes: ['crane', 'buoy', 'quay'], style: { titleAs: 'tab' } })
    expect(['crane', 'buoy', 'quay'].map((id) => said(doc, id))).toEqual([TAB, TAB, TAB])
    expect(gained(plain(['crane', 'buoy', 'quay']), warnings)).toEqual([otherKinds(2)])
  })

  it('a new shape that is no zone keeps the word and the answer says so; a new zone says nothing', () => {
    const add = (kind: string, style: Op): Op => ({ op: 'addShape', id: 'pier', kind, label: 'Pier', style })
    const box = run(harbour(), add('box', { titleAs: 'tab' }))
    expect(said(box.doc, 'pier')).toBe(TAB)
    expect(gained(run(harbour(), add('box', {})).warnings, box.warnings)).toEqual([otherKinds(1)])
    expect(run(harbour(), add('zone', { titleAs: 'tab' })).warnings).toEqual(run(harbour(), add('zone', {})).warnings)
  })

  it('updateWhere over zones and other shapes says the one line, with the count of the others', () => {
    const { warnings } = run(harbour(), { op: 'updateWhere', shapes: {}, set: { style: { titleAs: 'tab' } } })
    expect(gained(run(harbour(), { op: 'updateWhere', shapes: {}, set: { style: {} } }).warnings, warnings)).toEqual([otherKinds(2)])
  })

  it('a shape that the same operation makes a zone lays its title on a tab, and the answer gains no line', () => {
    const made = run(harbour(), { op: 'updateShape', shape: 'buoy', kind: 'zone', style: { titleAs: 'tab' } })
    expect(titleOnTab(shape(made.doc, 'buoy').kind, shape(made.doc, 'buoy').style)).toBe(true)
    expect(made.warnings).toEqual(run(harbour(), { op: 'updateShape', shape: 'buoy', kind: 'zone', style: {} }).warnings)
  })

  it('zones alone, and corner or null on any shape, add no line to the answer', () => {
    expect(run(harbour(), { op: 'updateShape', shapes: ['quay', 'dock'], style: { titleAs: 'tab' } }).warnings).toEqual(plain(['quay', 'dock']))
    for (const [, titleAs] of OFF_WORDS) expect(run(harbour(), { op: 'updateShape', shapes: 'all', style: { titleAs } }).warnings).toEqual(plain('all'))
  })
})

/** The one sentence that refuses what is no value, from the name of the field on. */
const mustBe = (path: string): string => `"${path}" must be "tab", "corner" or null.`

const mark = (code: number): string => String.fromCodePoint(code)

/** What is no value for the word, each said by what it is; a hidden character by its number. */
const NO_VALUES: [what: string, value: unknown][] = [
  ['the word none', 'none'],
  ['the word whole, which the frame takes', 'whole'],
  ['the word brackets, which the frame takes', 'brackets'],
  ['Tab with a capital', 'Tab'],
  ['CORNER in capitals', 'CORNER'],
  ['tab behind a blank', ' tab'],
  ['tab before a blank', 'tab '],
  ['the empty text', ''],
  ['a number', 1],
  ['nought', 0],
  ['true', true],
  ['false', false],
  ['a list that holds tab', ['tab']],
  ['an empty list', []],
  ['a record that says tab', { tab: true }],
  ['a text of 100,000 letters', 't'.repeat(100_000)],
  ['tab behind the mark 8238, which turns the writing', `${mark(8238)}tab`],
  ['tab before the mark 10, a line break', `tab${mark(10)}`],
  ['tab behind the mark 27, an escape', `${mark(27)}[31mtab`],
  ['tab with the mark 8203, which has no width, inside', `ta${mark(8203)}b`],
  ['the name __proto__', '__proto__'],
  ['the name constructor', 'constructor'],
  ['the name toString', 'toString'],
]

describe('what is no value under titleAs', () => {
  it(`walks ${NO_VALUES.length} values through three doors, each named once`, () => {
    expect(NO_VALUES.length).toBeGreaterThanOrEqual(23)
    expect(new Set(NO_VALUES.map(([what]) => what)).size).toBe(NO_VALUES.length)
  })

  describe.each(DOORS)('through $door', ({ door, path, op }) => {
    it.each(NO_VALUES)('%s is refused by the one fixed sentence of its path, to the letter, and nothing of the batch is laid', (_what, value) => {
      const doc = harbour()
      const before = bytes(doc)
      expect(refusal(doc, { op: 'updateShape', shape: 'buoy', style: { fill: '#224466' } }, op({ titleAs: value }))).toBe(`ops[1] (${door}): ${mustBe(path)}`)
      expect(bytes(doc)).toBe(before)
    })
  })

  it('a name of every object under titleAs reaches nothing: no object gains the word', () => {
    for (const name of ['__proto__', 'constructor', 'toString']) refusal(harbour(), { op: 'updateShape', shape: 'quay', style: { titleAs: name } })
    expect(Object.hasOwn(Object.prototype, 'titleAs')).toBe(false)
    expect(({} as { titleAs?: unknown }).titleAs).toBeUndefined()
  })

  it.each<[what: string, op: Op]>([
    ['at the top of addShape', { op: 'addShape', id: 'pier', kind: 'zone', label: 'Pier', titleAs: 'tab' }],
    ['at the top of updateShape', { op: 'updateShape', shape: 'quay', titleAs: 'tab' }],
    ['in the set of updateWhere', { op: 'updateWhere', shapes: { kind: 'zone' }, set: { titleAs: 'tab' } }],
    ['in the style of a new connector', { op: 'connect', from: 'crane', to: 'buoy', style: { titleAs: 'tab' } }],
  ])('titleAs %s is refused as a field that the operation does not know', (_what, op) => {
    const told = refusal(harbour(), op)
    expect(told).toMatch(/unknown field/i)
    expect(told).toContain('titleAs')
    expect(told).not.toContain('must be "tab"')
  })
})
