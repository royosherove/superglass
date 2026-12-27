import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument, NodeItem } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { zoneStrengths } from '../model/zoneStrengths'
import { applyOps } from './ops'

/**
 * An operation says how strong the floor, the frame and the title of a zone are drawn by three words of the
 * style of the shape, `fillOpacity`, `strokeOpacity` and `labelOpacity`: a number from 0 to 1 is laid on a zone,
 * a nought too, and null takes the word off any shape. Anything else under a word, and a number on a shape that
 * is no zone, is refused by one fixed sentence that names the field and shows nothing of what was sent.
 */

type Op = Record<string, unknown>

/** A mill: two zones (a yard and a loft), a hopper (a box) and a silo (a cylinder). */
function mill(): ArchDocument {
  const doc = createDocument('Mill')
  doc.id = 'd_mill'
  return applyOps(doc, [
    { op: 'addShape', id: 'yard', kind: 'zone', label: 'Yard' },
    { op: 'addShape', id: 'loft', kind: 'zone', label: 'Loft', position: { x: 900, z: 0 } },
    { op: 'addShape', id: 'hopper', kind: 'box', label: 'Hopper', position: { x: 0, z: 700 } },
    { op: 'addShape', id: 'silo', kind: 'cylinder', label: 'Silo', position: { x: 400, z: 700 } },
  ]).doc
}

const run = (doc: ArchDocument, ...ops: Op[]): ArchDocument => applyOps(doc, ops).doc
const bytes = (doc: ArchDocument): string => serializeDocument(doc)
const shape = (doc: ArchDocument, id: string): NodeItem => doc.nodes[id]

/** What the style of a shape says under a word: the text `no key` where it holds no such word. */
function said(doc: ArchDocument, id: string, word: string): unknown {
  const style: Record<string, unknown> = { ...shape(doc, id).style }
  return word in style ? style[word] : 'no key'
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

/** The mill with a word laid on a shape as a file lays it, whatever the kind of the shape. */
function withWordOfAFile(id: string, word: string, value: number): ArchDocument {
  const file = JSON.parse(bytes(mill())) as { nodes: Record<string, { style: Record<string, unknown> }> }
  file.nodes[id].style[word] = value
  return parseDocument(JSON.stringify(file)).doc
}

const WORDS = [
  { word: 'fillOpacity', part: 'floor' },
  { word: 'strokeOpacity', part: 'frame' },
  { word: 'labelOpacity', part: 'title' },
] as const

/** The three doors, each with the path that its refusal names and the operation that carries a style to a shape there. */
const DOORS: Array<{ door: string; path: string; op: (style: Op, on?: string) => Op; on: (on?: string) => string }> = [
  { door: 'addShape', path: 'style.', op: (style, on) => ({ op: 'addShape', id: 'shed', kind: on === 'hopper' ? 'box' : 'zone', label: 'Shed', style }), on: () => 'shed' },
  { door: 'updateShape', path: 'style.', op: (style, on = 'yard') => ({ op: 'updateShape', shape: on, style }), on: (on = 'yard') => on },
  { door: 'updateWhere', path: 'set.style.', op: (style, on = 'yard') => ({ op: 'updateWhere', shapes: { labelMatches: on === 'yard' ? '^Yard$' : '^Hopper$' }, set: { style } }), on: (on = 'yard') => on },
]

const mustBe = (path: string): string => `"${path}" must be a number from 0 to 1, or null to take it off.`
const forAZone = (path: string, part: string): string =>
  `"${path}" is for a zone (a shape of kind "zone"): it says how strong the ${part} of a zone is drawn, and would draw nothing on another shape. Leave it out, or name zones alone; null takes it off any shape.`

/** Values that are no strength, each made from numbers where it holds a mark. */
const NO_VALUES: [what: string, value: unknown][] = [
  ['a number under 0', -0.1],
  ['a number over 1', 1.1],
  ['a very large number', 1e308],
  ['a text that says a number', '0.4'],
  ['a text with marks', `${String.fromCharCode(27)}[2J${String.fromCharCode(0x202e)}0.5`],
  ['an empty text', ''],
  ['true', true],
  ['false', false],
  ['a list', [0.5]],
  ['an object', { valueOf: 0.5 }],
  ['a number past what a file says', Number.POSITIVE_INFINITY],
  ['no number', Number.NaN],
]

describe.each(WORDS)('the strength of the $part of a zone by an operation ($word)', ({ word, part }) => {
  describe.each(DOORS)('$door', ({ path, op, on }) => {
    it.each([0.6, 0.3, 1, 0])('%s is laid on a zone and the zone draws by it', (value) => {
      const doc = run(mill(), op({ [word]: value }))
      expect(said(doc, on(), word)).toBe(value)
      expect(zoneStrengths('zone', shape(doc, on()).style)[part]).toBe(value)
    })

    it('null behind a number takes the word off, and no key is left', () => {
      const laid = run(mill(), op({ [word]: 0.6 }))
      const off = run(laid, { op: 'updateShape', shape: on(), style: { [word]: null } })
      expect(said(off, on(), word)).toBe('no key')
    })

    it('the word moves no other word of the style', () => {
      const plain = shape(run(mill(), op({ opacity: 0.8, dash: 'dashed' })), on()).style
      expect(shape(run(mill(), op({ opacity: 0.8, dash: 'dashed', [word]: 0.6 })), on()).style).toEqual({ ...plain, [word]: 0.6 })
    })

    it.each(NO_VALUES)('%s is refused by the one fixed sentence of its path, and nothing of the batch is laid', (_what, value) => {
      const doc = mill()
      const before = bytes(doc)
      expect(refusal(doc, { op: 'updateShape', shape: 'loft', style: { opacity: 0.5 } }, op({ [word]: value }))).toContain(mustBe(`${path}${word}`))
      expect(bytes(doc)).toBe(before)
    })

    it('a number on a shape that is no zone is refused by the sentence that says a zone takes it, and nothing is laid', () => {
      const doc = mill()
      const before = bytes(doc)
      expect(refusal(doc, op({ [word]: 0.6 }, 'hopper'))).toContain(forAZone(`${path}${word}`, part))
      expect(bytes(doc)).toBe(before)
    })
  })

  it('a minus nought is laid as a nought, as a file gives it back', () => {
    expect(Object.is(said(run(mill(), { op: 'updateShape', shape: 'yard', style: { [word]: -0 } }), 'yard', word), 0)).toBe(true)
  })

  it('null on a shape that says no word leaves the drawing as the same batch with an empty style leaves it, byte for byte', () => {
    const base = mill()
    for (const id of ['yard', 'hopper']) expect(bytes(run(base, { op: 'updateShape', shape: id, style: { [word]: null } }))).toBe(bytes(run(base, { op: 'updateShape', shape: id, style: {} })))
    expect(bytes(run(base, { op: 'addShape', id: 'shed', kind: 'box', label: 'Shed', style: { [word]: null } }))).toBe(bytes(run(base, { op: 'addShape', id: 'shed', kind: 'box', label: 'Shed', style: {} })))
  })

  it('null takes a word that a file laid off a shape that is no zone, by updateShape and by updateWhere', () => {
    const kept = withWordOfAFile('hopper', word, 0.4)
    expect(said(kept, 'hopper', word)).toBe(0.4)
    expect(said(run(kept, { op: 'updateShape', shape: 'hopper', style: { [word]: null } }), 'hopper', word)).toBe('no key')
    expect(said(run(kept, { op: 'updateWhere', shapes: { kind: 'box' }, set: { style: { [word]: null } } }), 'hopper', word)).toBe('no key')
  })

  it('updateWhere lays the word on every zone that its rule finds and on no other shape', () => {
    const doc = run(mill(), { op: 'updateWhere', shapes: { kind: 'zone' }, set: { style: { [word]: 0.25 } } })
    expect(['yard', 'loft', 'hopper', 'silo'].map((id) => said(doc, id, word))).toEqual([0.25, 0.25, 'no key', 'no key'])
  })

  it('updateWhere over zones and other shapes is refused whole: no zone of the rule gains the word', () => {
    const doc = mill()
    const before = bytes(doc)
    expect(refusal(doc, { op: 'updateWhere', shapes: {}, set: { style: { [word]: 0.25 } } })).toContain(forAZone(`set.style.${word}`, part))
    expect(bytes(doc)).toBe(before)
  })

  it('a shape that the same operation makes a zone takes the word; a zone that the same operation makes a box is refused', () => {
    expect(said(run(mill(), { op: 'updateShape', shape: 'hopper', kind: 'zone', style: { [word]: 0.6 } }), 'hopper', word)).toBe(0.6)
    expect(refusal(mill(), { op: 'updateShape', shape: 'yard', kind: 'box', style: { [word]: 0.6 } })).toContain(forAZone(`style.${word}`, part))
  })

  it('a new shape of a concept that is a zone takes the word', () => {
    expect(said(run(mill(), { op: 'addShape', id: 'fence', concept: 'boundary', label: 'Fence', style: { [word]: 0.6 } }), 'fence', word)).toBe(0.6)
  })

  it('a drawing whose zone says the word saves and opens with it, and saves again to the same bytes', () => {
    const doc = run(mill(), { op: 'updateShape', shape: 'yard', style: { [word]: 0.6 } })
    const opened = parseDocument(bytes(doc))
    expect(opened.warnings).toEqual([])
    expect(said(opened.doc, 'yard', word)).toBe(0.6)
    expect(bytes(opened.doc)).toBe(bytes(doc))
  })

  it('a refusal shows nothing of what was sent', () => {
    const sent = `${String.fromCharCode(27)}]0;mill${String.fromCharCode(7)}`
    const message = refusal(mill(), { op: 'updateShape', shape: 'yard', style: { [word]: sent } })
    expect(message).toContain(mustBe(`style.${word}`))
    expect(message).not.toContain('mill')
  })
})

describe('the two strengths of a zone in one operation', () => {
  it('both words are laid together and each keeps its number', () => {
    const doc = run(mill(), { op: 'updateShape', shape: 'yard', style: { fillOpacity: 0.6, strokeOpacity: 0.3 } })
    expect(zoneStrengths('zone', shape(doc, 'yard').style)).toEqual({ floor: 0.6, frame: 0.3, title: 1 })
  })

  it('a name of every object under a word reaches nothing: no object gains the word', () => {
    for (const name of ['__proto__', 'constructor', 'prototype']) expect(refusal(mill(), { op: 'updateShape', shape: 'yard', style: { fillOpacity: { [name]: { fillOpacity: 0.5 } } } })).toContain(mustBe('style.fillOpacity'))
    expect(({} as Record<string, unknown>).fillOpacity).toBeUndefined()
  })
})

describe('the share of the title of a zone by an operation (labelOpacity)', () => {
  /** The least number above nought: a file writes it and reads it back. */
  const LEAST = 5e-324

  it.each(DOORS)('$door lays 0.4, 1, a nought, a minus nought as the nought, and the least number above nought', ({ op, on }) => {
    for (const [sent, laid] of [[0.4, 0.4], [1, 1], [0, 0], [-0, 0], [LEAST, LEAST]]) expect(Object.is(said(run(mill(), op({ labelOpacity: sent })), on(), 'labelOpacity'), laid)).toBe(true)
  })

  it('all three words are laid together and each keeps its number', () => {
    const doc = run(mill(), { op: 'updateShape', shape: 'yard', style: { labelOpacity: 0.4, fillOpacity: 0.6, strokeOpacity: 0.3 } })
    expect(zoneStrengths('zone', shape(doc, 'yard').style)).toEqual({ floor: 0.6, frame: 0.3, title: 0.4 })
  })

  it('what the three doors laid is written, opened again with no sentence of the reader, and written again to the same text', () => {
    const doc = run(
      mill(),
      { op: 'addShape', id: 'shed', kind: 'zone', label: 'Shed', position: { x: 1800, z: 0 }, style: { labelOpacity: 0.4 } },
      { op: 'updateShape', shape: 'yard', style: { labelOpacity: 0 } },
      { op: 'updateWhere', shapes: { labelMatches: '^Loft$' }, set: { style: { labelOpacity: LEAST } } },
      { op: 'addShape', id: 'barn', kind: 'zone', label: 'Barn', position: { x: 2700, z: 0 }, style: { labelOpacity: 1 } },
    )
    const opened = parseDocument(bytes(doc))
    expect(opened.warnings).toEqual([])
    expect(['shed', 'yard', 'loft', 'barn'].map((id) => said(opened.doc, id, 'labelOpacity'))).toEqual([0.4, 0, LEAST, 1])
    expect(bytes(opened.doc)).toBe(bytes(doc))
  })

  it('a file whose zones say the word at its edges, and a box that keeps it, opens with no sentence and is written back to the letter', () => {
    const SAID = { yard: 0, loft: 1, shed: 0.004, barn: 0.9999999, byre: LEAST, hopper: 0.4 }
    const more = ['shed', 'barn', 'byre'].map((id, order) => ({ op: 'addShape', id, kind: 'zone', label: id, position: { x: 1800 + order * 900, z: 0 } }))
    const file = JSON.parse(bytes(run(mill(), ...more))) as { nodes: Record<string, { style: Record<string, unknown> }> }
    for (const [id, value] of Object.entries(SAID)) file.nodes[id].style.labelOpacity = value
    const opened = parseDocument(JSON.stringify(file))
    expect(opened.warnings).toEqual([])
    expect(Object.fromEntries(Object.keys(SAID).map((id) => [id, said(opened.doc, id, 'labelOpacity')]))).toEqual(SAID)
    const written = bytes(opened.doc)
    for (const value of Object.values(SAID)) expect(written).toContain(`"labelOpacity": ${JSON.stringify(value)}`)
    expect(bytes(parseDocument(written).doc)).toBe(written)
  })

  it('a word that a file laid stays where an operation sets the other two', () => {
    const kept = withWordOfAFile('yard', 'labelOpacity', 0.7)
    expect(said(run(kept, { op: 'updateShape', shape: 'yard', style: { fillOpacity: 0.6, strokeOpacity: 0.3 } }), 'yard', 'labelOpacity')).toBe(0.7)
  })
})
