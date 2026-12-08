import { describe, expect, it } from 'vitest'
import { MONO_ADVANCE } from '../look/mono'
import { createDocument } from '../model/defaults'
import type { ArchDocument, NodeStyle } from '../model/types'
import { FACE_INSET } from '../scene/nodes/labelLayout'
import { describeChanges } from './diff'
import { OpError } from './fields'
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
    const hint = wrong === 'Mono' ? ' Did you mean "mono" or "none"?' : ''
    expect(refusal([{ op: 'addShape', kind: 'text', label: 'T', style: { font: wrong } as never }])).toBe(
      `ops[0] (addShape): "style.font" must be one of "mono", "none", not ${JSON.stringify(wrong)}.${hint}`,
    )
  })
})

describe('a font given to a shape that is no text and no note', () => {
  it('is not set, and the batch says so in one line that counts the shapes', () => {
    const { doc, warnings } = after(
      { op: 'updateShape', shape: 'box', style: MONO },
      { op: 'addShape', id: 'box2', label: 'Second box', style: { ...MONO, bold: true } },
      { op: 'updateShape', shapes: 'all', style: MONO },
    )
    expect(['box', 'box2'].map((shape) => 'font' in styleOf(doc, shape))).toEqual([false, false])
    expect(styleOf(doc, 'box2').bold).toBe(true)
    expect([fontOf(doc, 'title'), fontOf(doc, 'note')]).toEqual(['mono', 'mono'])
    expect(warnings).toEqual(['ops[3] (updateShape): "font" is drawn on a text shape and a note: it was not set on 2 other shapes.'])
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
