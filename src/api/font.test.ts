import { describe, expect, it } from 'vitest'
import { MONO_ADVANCE } from '../look/mono'
import { createDocument } from '../model/defaults'
import { flattenToRoot, subDiagramsOf } from '../model/diagrams'
import type { ArchDocument, NodeStyle } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { FACE_INSET } from '../scene/nodes/labelLayout'
import { describeChanges } from './diff'
import { OpError } from './fields'
import { FONT_IS_OF_A_BRAND } from './brandLaid'
import { applyOps } from './ops'
import type { Op } from './ops'
import { describeDocument } from './outline'

const MONO = { font: 'mono' } as const
const USUAL = { font: 'none' } as const

/** A title wide enough for its five letters, a note, and a box. */
const DRAWN: Op[] = [
  { op: 'addShape', id: 'title', kind: 'text', label: 'Title' },
  { op: 'addShape', id: 'note', kind: 'note', label: 'runs   1\nwaits 12' },
  { op: 'addShape', id: 'box', label: 'Box' },
]

function after(...ops: Op[]): { doc: ArchDocument; warnings: string[] } {
  return applyOps(createDocument('Drawing'), [...DRAWN, ...ops])
}
const styleOf = (doc: ArchDocument, shape: string): NodeStyle => doc.nodes[shape].style
const fontOf = (doc: ArchDocument, shape: string): string | undefined => styleOf(doc, shape).font

function refusal(ops: Op[]): string {
  try {
    applyOps(createDocument('Drawing'), ops)
  } catch (error) {
    expect(error).toBeInstanceOf(OpError)
    return (error as OpError).message
  }
  return ''
}

/** Sixteen characters: a frame's top line. */
const FRAME = '┌──────────────┐'
/** The least width of a shape that holds a line of the font at this size: the words and the face's two insets. */
const holds = (fontSize: number, characters = FRAME.length): number => Math.ceil(characters * fontSize * MONO_ADVANCE) + FACE_INSET * 2

describe('"style": { "font": "mono" }: a text or a note in the monospace font', () => {
  it('is set on a text and on a note that stand, and on a new one', () => {
    const { doc, warnings } = after(
      { op: 'updateShape', shape: 'title', style: MONO },
      { op: 'updateShape', shape: 'note', style: MONO },
      { op: 'addShape', id: 'code', kind: 'text', label: 'ls -la', style: MONO },
    )
    expect([fontOf(doc, 'title'), fontOf(doc, 'note'), fontOf(doc, 'code')]).toEqual(['mono', 'mono', 'mono'])
    expect(warnings).toEqual([])
  })

  it('"none" gives the usual font back and leaves no key', () => {
    const { doc } = after({ op: 'updateShape', shape: 'title', style: MONO }, { op: 'updateShape', shape: 'title', style: USUAL })
    expect('font' in styleOf(doc, 'title')).toBe(false)
  })

  it('a new shape written with "none" has no key', () => {
    const { doc } = after({ op: 'addShape', id: 'plain', kind: 'text', label: 'Plain', style: USUAL })
    expect('font' in styleOf(doc, 'plain')).toBe(false)
  })

  it('updateWhere sets every text of the drawing in the font, and takes it back', () => {
    const more: Op = { op: 'addShape', id: 'second', kind: 'text', label: 'Second' }
    const set = after(more, { op: 'updateWhere', shapes: { kind: 'text' }, set: { style: MONO } }).doc
    expect([fontOf(set, 'title'), fontOf(set, 'second'), fontOf(set, 'note')]).toEqual(['mono', 'mono', undefined])
    const back = applyOps(set, [{ op: 'updateWhere', shapes: { kind: 'text' }, set: { style: USUAL } }]).doc
    expect(['title', 'second'].map((shape) => 'font' in styleOf(back, shape))).toEqual([false, false])
  })

  it.each(['serif', 'Mono', '', 7, true])('%j is no font: refused in words that say what can be written', (wrong) => {
    const hint = wrong === 'Mono' ? ' Did you mean "mono" or "none"?' : wrong === 'serif' ? ` ${FONT_IS_OF_A_BRAND}` : ''
    expect(refusal([{ op: 'addShape', kind: 'text', label: 'T', style: { font: wrong } as never }])).toBe(
      `ops[0] (addShape): "style.font" must be one of "mono", "none", not ${JSON.stringify(wrong)}.${hint}`,
    )
  })
})

/** A box, a zone, a person and an icon tile: shapes with a name, none of them a text or a note. */
const NAMED: Op[] = [
  { op: 'addShape', id: 'crate', label: 'Crate' },
  { op: 'addShape', id: 'yard', kind: 'zone', label: 'Yard' },
  { op: 'addShape', id: 'pilot', kind: 'person', label: 'Pilot' },
  { op: 'addShape', id: 'tile', concept: 'database', label: 'Ledger' },
]
const FOUR = ['crate', 'yard', 'pilot', 'tile']

/** True where a text holds a hidden mark: a control, a mark that turns or hides letters, half a pair. */
const HIDDEN_RANGES: ReadonlyArray<readonly [number, number]> = [
  [0x00, 0x1f],
  [0x7f, 0x9f],
  [0x200b, 0x200f],
  [0x2028, 0x202e],
  [0x2060, 0x206f],
  [0xfeff, 0xfeff],
  [0xd800, 0xdfff],
]
const holdsHidden = (text: string): boolean => [...text].some((char) => HIDDEN_RANGES.some(([from, to]) => (char.codePointAt(0) as number) >= from && (char.codePointAt(0) as number) <= to))
const marks = (...codes: number[]): string => String.fromCodePoint(...codes)
/** A text of hidden marks made from their numbers: a turn of the letters, a blank of no width, an escape, a bell, a line of its own kind, half a pair, a byte order mark, nought, two line ends, a delete, a control. */
const HOSTILE = `mono${marks(0x202e, 0x200b, 0x1b)}[31m${marks(0x07, 0x2028, 0xd800, 0xfeff, 0x00, 0x0d, 0x0a, 0x7f, 0x9b)}, font mono)`
/** What is no font: numbers, lists, objects, yes and no, capitals, blanks beside the word, other words, long and hostile texts. */
const WRONG: unknown[] = [
  1,
  0,
  -0,
  Number.NaN,
  [],
  ['mono'],
  {},
  { font: 'mono' },
  { valueOf: () => 'mono', toString: () => 'mono' },
  Object.create({ font: 'mono' }),
  true,
  false,
  'MONO',
  'Mono',
  'None',
  'NONE',
  'mono ',
  ' mono',
  '',
  'serif',
  'null',
  `mono${marks(0x200b)}`,
  HOSTILE,
  `${'m'.repeat(5000)}${marks(0x202e, 0x200b)}${'o'.repeat(5000)}`,
]

describe('a font given to a shape that is no text and no note', () => {
  it('stays on a box, a zone, a person and an icon tile at addShape, updateShape and updateWhere, and no line is said of it', () => {
    const made = after(...NAMED.map((op) => ({ ...op, style: MONO }) as Op))
    const one = after(...NAMED, ...FOUR.map((shape): Op => ({ op: 'updateShape', shape, style: MONO })))
    const all = after(...NAMED, { op: 'updateShape', shapes: 'all', style: { ...MONO, bold: true } })
    const where = after(...NAMED, { op: 'updateWhere', shapes: {}, set: { style: MONO } })
    for (const { doc, warnings } of [made, one, all, where]) {
      expect(FOUR.map((shape) => fontOf(doc, shape))).toEqual(['mono', 'mono', 'mono', 'mono'])
      expect(warnings).toEqual([])
    }
    expect(styleOf(all.doc, 'crate').bold).toBe(true)
    expect([fontOf(where.doc, 'title'), fontOf(where.doc, 'note'), fontOf(where.doc, 'box')]).toEqual(['mono', 'mono', 'mono'])
  })

  it('"none" takes it off each again and leaves no key', () => {
    const set = after(...NAMED, { op: 'updateWhere', shapes: {}, set: { style: MONO } }).doc
    const one = applyOps(set, FOUR.map((shape): Op => ({ op: 'updateShape', shape, style: USUAL })))
    const where = applyOps(set, [{ op: 'updateWhere', shapes: {}, set: { style: USUAL } }])
    for (const { doc, warnings } of [one, where]) {
      expect(FOUR.map((shape) => 'font' in styleOf(doc, shape))).toEqual([false, false, false, false])
      expect(warnings).toEqual([])
    }
    const made = after(...NAMED.map((op) => ({ ...op, style: USUAL }) as Op)).doc
    expect(FOUR.map((shape) => 'font' in styleOf(made, shape))).toEqual([false, false, false, false])
  })

  it('ONE updateWhere over every shape with "everywhere" lays it on every shape of every diagram, and counts them', () => {
    const drawing = after(
      ...NAMED,
      { op: 'createSubDiagram', shape: 'crate', name: 'Inside the crate' },
      { op: 'addShape', id: 'bolt', label: 'Bolt', diagram: 'g1' },
      { op: 'addShape', id: 'strap', kind: 'person', label: 'Strap', diagram: 'g1' },
      { op: 'createSubDiagram', shape: 'tile', name: 'Inside the ledger' },
      { op: 'addShape', id: 'page', kind: 'zone', label: 'Page', diagram: 'g2' },
      { op: 'addShape', id: 'line', kind: 'text', label: 'Line', diagram: 'g2' },
    ).doc
    const { doc, results, warnings } = applyOps(drawing, [{ op: 'updateWhere', shapes: {}, everywhere: true, set: { style: MONO } }])
    const root = flattenToRoot(doc)
    const inside = subDiagramsOf(root)
    const every = [...Object.values(root.nodes), ...Object.values(inside.g1.nodes), ...Object.values(inside.g2.nodes)]
    expect(every).toHaveLength(11)
    expect(every.map((node) => node.style.font)).toEqual(Array.from({ length: 11 }, () => 'mono'))
    expect(results[0]).toMatchObject({ op: 'updateWhere', matched: 11 })
    expect(warnings).toEqual([])
    // And one more takes it off every shape again.
    const off = flattenToRoot(applyOps(doc, [{ op: 'updateWhere', shapes: {}, everywhere: true, set: { style: USUAL } }]).doc)
    expect([...Object.values(off.nodes), ...Object.values(subDiagramsOf(off).g1.nodes), ...Object.values(subDiagramsOf(off).g2.nodes)].filter((node) => 'font' in node.style)).toEqual([])
  })

  it('null gives a box and a text that stand in the font the usual font back and leaves no key', () => {
    const set = after(...NAMED, { op: 'updateWhere', shapes: {}, set: { style: MONO } }).doc
    const one = applyOps(set, ['crate', 'title'].map((shape): Op => ({ op: 'updateShape', shape, style: { font: null } as never })))
    expect(['crate', 'title'].map((shape) => 'font' in styleOf(one.doc, shape))).toEqual([false, false])
    expect(fontOf(one.doc, 'yard')).toBe('mono')
    const where = applyOps(set, [{ op: 'updateWhere', shapes: {}, set: { style: { font: null } as never } }])
    expect(Object.values(where.doc.nodes).filter((node) => 'font' in node.style)).toEqual([])
    expect([...one.warnings, ...where.warnings]).toEqual([])
    // null beside another word of the style: both are done.
    const both = applyOps(set, [{ op: 'updateShape', shape: 'crate', style: { font: null, bold: true } as never }]).doc
    expect(['font' in styleOf(both, 'crate'), styleOf(both, 'crate').bold]).toEqual([false, true])
  })

  it('null at addShape does what "none" does there', () => {
    const plain = (font: unknown): ArchDocument => after({ op: 'addShape', id: 'fresh', label: 'Fresh', style: { font } as never }).doc
    expect('font' in styleOf(plain(null), 'fresh')).toBe(false)
    expect(JSON.stringify(styleOf(plain(null), 'fresh'))).toBe(JSON.stringify(styleOf(plain('none'), 'fresh')))
    // An entry of the library that comes in the font: both leave it as the entry lays it.
    const entry = (font: unknown): ArchDocument => after({ op: 'addShape', id: 'shell', concept: 'text-blocks-terminal', style: { font } as never }).doc
    expect([fontOf(entry(null), 'shell'), fontOf(entry('none'), 'shell'), fontOf(after({ op: 'addShape', id: 'shell', concept: 'text-blocks-terminal' }).doc, 'shell')]).toEqual(['mono', 'mono', 'mono'])
  })

  it.each(WRONG.map((wrong, index) => [index, wrong] as const))('wrong value %i of the word is refused on a box by the one sentence, with no hidden mark, and the drawing is as it was', (_index, wrong) => {
    const drawing = after(...NAMED).doc
    const before = serializeDocument(drawing)
    for (const op of [
      { op: 'updateShape', shape: 'crate', style: { font: wrong } },
      { op: 'updateWhere', shapes: {}, set: { style: { font: wrong } } },
      { op: 'addShape', id: 'fresh', label: 'Fresh', style: { font: wrong } },
    ]) {
      let said = ''
      try {
        applyOps(drawing, [op])
      } catch (error) {
        expect(error).toBeInstanceOf(OpError)
        said = (error as OpError).message
      }
      const field = op.op === 'updateWhere' ? 'set.style.font' : 'style.font'
      expect(said.startsWith(`ops[0] (${op.op}): "${field}" must be one of "mono", "none", not `), `${op.op}: ${said.slice(0, 80)}`).toBe(true)
      expect(holdsHidden(said), op.op).toBe(false)
      expect(said.length, op.op).toBeLessThan(400)
    }
    expect(serializeDocument(drawing)).toBe(before)
  })

  it('a box whose name wraps in the font is not said, where a text whose line wraps is', () => {
    const long = 'runs today and every day after: 1'
    expect(after({ op: 'addShape', id: 'long', label: long, style: MONO }).warnings).toEqual([])
    expect(after({ op: 'addShape', id: 'long', kind: 'text', label: long, style: { ...MONO, fontSize: 25.5 } }, { op: 'updateShape', shape: 'long', size: { width: 60 } }).warnings).toEqual([
      expect.stringContaining(`The monospace words of "${long}" (long) are wider than the shape`),
    ])
  })

  it('the outline says the font on the line of such a box, and the comparison says the change', () => {
    const plain = after(...NAMED).doc
    const mono = applyOps(plain, [{ op: 'updateShape', shape: 'crate', style: MONO }]).doc
    const line = describeDocument(mono).split('\n').find((one) => one.includes('crate "')) ?? ''
    expect(line).toContain('font mono')
    expect(describeChanges(plain, mono)).toContain('changed the font of crate "Crate" to mono')
    expect(describeChanges(mono, plain)).toContain('changed the font of crate "Crate" to none')
  })

  it('what an operation laid is written as a file and opened again with no sentence of the reader, and written again is the same text', () => {
    const laid = after(...NAMED, ...['crate', 'yard', 'pilot'].map((shape): Op => ({ op: 'updateShape', shape, style: MONO }))).doc
    const text = serializeDocument(laid)
    const read = parseDocument(JSON.parse(text))
    expect(['crate', 'yard', 'pilot', 'tile'].map((shape) => read.doc.nodes[shape].style.font)).toEqual(['mono', 'mono', 'mono', undefined])
    expect(read.warnings).toEqual([])
    expect(read.repairs).toBe(0)
    expect(serializeDocument(read.doc)).toBe(text)
  })

  it('a font that a file gave such a shape stays when an operation writes something else of it', () => {
    const read = after().doc
    read.nodes.box.style.font = 'mono'
    const { doc, warnings } = applyOps(read, [{ op: 'updateShape', shape: 'box', style: { bold: true } }])
    expect(fontOf(doc, 'box')).toBe('mono')
    expect(warnings).toEqual([])
  })
})

describe('words in the font that are wider than their shape', () => {
  /** The frame's top line as a text shape in the font: of a text's usual width, or of the width given. */
  const framed = (width?: number): Op => ({ op: 'addShape', id: 'frame', kind: 'text', label: FRAME, ...(width === undefined ? {} : { size: { width } }), style: { ...MONO, fontSize: 25.5 } })
  const said = (width: number): string =>
    `The monospace words of "${FRAME}" (frame) are wider than the shape, so a line wraps and its columns no longer line up: a width of ${width} holds them ("size": { "width": ${width} }).`

  it('are said with the width that holds them: sixteen characters at size 25.5 need 262', () => {
    expect(holds(25.5)).toBe(262)
    expect(after(framed()).warnings).toEqual([`ops[3] (addShape): ${said(262)}`])
  })

  it('the width that is said holds them, and one less does not', () => {
    expect(after(framed(262)).warnings).toEqual([])
    expect(after(framed(261)).warnings).toEqual([`ops[3] (addShape): ${said(262)}`])
    expect(after(framed(), { op: 'updateShape', shape: 'frame', size: { width: 262 } }).warnings).toHaveLength(1)
  })

  it('are said when the words, the size or the font are written later, and not when the shape is only moved', () => {
    const fits = framed(300)
    expect(after(fits, { op: 'updateShape', shape: 'frame', label: `${FRAME}────` }).warnings).toEqual([`ops[4] (updateShape): ${said(holds(25.5, 20)).replace(FRAME, `${FRAME}────`)}`])
    expect(after(fits, { op: 'updateShape', shape: 'frame', size: { width: 100 } }).warnings).toEqual([`ops[4] (updateShape): ${said(262)}`])
    expect(after(fits, { op: 'updateShape', shape: 'frame', style: { fontSize: 40 } }).warnings).toEqual([`ops[4] (updateShape): ${said(holds(40))}`])
    expect(after(framed(), { op: 'updateShape', shape: 'frame', position: { x: 400, z: 0 } }).warnings).toHaveLength(1)
  })

  it('a batch says them in one line: the first shape by its name, the rest counted', () => {
    const texts: Op[] = ['a', 'b', 'c'].map((id) => ({ op: 'addShape', id, kind: 'text', label: FRAME.replace('┌', id), style: { fontSize: 25.5 } }))
    const { warnings } = after(...texts, { op: 'updateWhere', shapes: { kind: 'text' }, set: { style: MONO } })
    expect(warnings).toEqual([`ops[6] (updateWhere): ${said(262).replace(`"┌`, '"a').replace('(frame)', '(a)')} So are the words of 2 more shapes.`])
  })

  it('a note whose line wraps is said too, and the usual font is never judged', () => {
    const long = 'runs today and every day after: 1'
    const note: Op = { op: 'addShape', id: 'long', kind: 'note', label: long, style: MONO }
    expect(after(note).warnings).toEqual([expect.stringContaining(`The monospace words of "${long}" (long) are wider than the shape`)])
    expect(after({ ...note, style: {} }).warnings).toEqual([])
  })
})

describe('what is said of a shape\'s font', () => {
  it('the list of changes names it, set and taken back', () => {
    const plain = after().doc
    const mono = applyOps(plain, [{ op: 'updateShape', shape: 'title', style: MONO }]).doc
    expect(describeChanges(plain, mono)).toContain('changed the font of title "Title" to mono')
    expect(describeChanges(mono, plain)).toContain('changed the font of title "Title" to none')
  })

  it('the outline names it where a shape has one', () => {
    const mono = after({ op: 'updateShape', shape: 'title', style: MONO }).doc
    const line = (shape: string): string => describeDocument(mono).split('\n').find((one) => one.includes(`${shape} "`)) ?? ''
    expect(line('title')).toContain('font mono')
    expect(line('note')).not.toContain('font')
  })
})
