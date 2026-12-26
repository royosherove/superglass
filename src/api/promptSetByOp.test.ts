import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { applyOps } from './ops'
import { describeDocument } from './outline'
import { refusal } from './testing/refusal'

/**
 * The prompt of a shape through the doors of an operation: `style.prompt` in addShape, updateShape and
 * updateWhere lays the word or, with null, takes it off, and the label follows in the same operation. A shape
 * that an operation makes a Terminal gets its sign. Every word here is of a made-up bakery.
 */

const TERMINAL = 'text-blocks-terminal'
const SENTENCE = 'must be one line of 1 to 12 characters that the monospace font draws and not the word "none", "null" or "undefined" in small or capital letters, or null, which takes the prompt off.'

/** A new Terminal `term` that says "$ bakery status", a note with a prompt of its own (`quay`), a box and a mono note with no prompt. */
function drawing(): ArchDocument {
  const doc = createDocument('Bakery')
  const layerId = doc.layers[0].id
  doc.nodes = {
    term: createNode({ id: 'term', concept: TERMINAL, label: '$ bakery status', layerId }),
    quay: createNode({ id: 'quay', kind: 'note', label: 'quay ~ > ls', layerId, x: 600, style: { font: 'mono', prompt: 'quay ~ >' } }),
    box: createNode({ id: 'box', kind: 'box', label: 'Oven', layerId, x: 1200 }),
    note: createNode({ id: 'note', kind: 'note', label: 'two trays\nof rye', layerId, x: 1800, style: { font: 'mono' } }),
  }
  return doc
}

const after = (...ops: object[]): ArchDocument => applyOps(drawing(), ops).doc
const said = (doc: ArchDocument, id: string): [label: string, prompt: string | undefined] => [doc.nodes[id].label, doc.nodes[id].style.prompt]

describe('updateShape lays style.prompt and the label follows in the same operation', () => {
  it.each<[what: string, shape: string, prompt: string | null, label: string, kept: string | undefined]>([
    ['a new sign takes the place of the old one', 'term', '>', '> bakery status', '>'],
    ['a prompt of several characters goes whole', 'quay', '$', '$ ls', '$'],
    ['a shape that said none gets the sign before its words', 'box', '$', '$ Oven', '$'],
    ['the first line alone', 'note', '%', '% two trays\nof rye', '%'],
    ['null takes the sign off the first line', 'term', null, 'bakery status', undefined],
    ['null on a shape that says none changes nothing', 'box', null, 'Oven', undefined],
  ])('%s', (_what, shape, prompt, label, kept) => {
    const doc = after({ op: 'updateShape', shape, style: { prompt } })
    expect(said(doc, shape)).toEqual([label, kept])
    expect('prompt' in doc.nodes[shape].style).toBe(kept !== undefined)
  })

  it('a label sent with it is laid by the prompt that the shape says after the operation', () => {
    expect(said(after({ op: 'updateShape', shape: 'term', label: 'bakery bake', style: { prompt: '>' } }), 'term')).toEqual(['> bakery bake', '>'])
    expect(said(after({ op: 'updateShape', shape: 'term', label: 'bakery bake', style: { prompt: null } }), 'term')).toEqual(['bakery bake', undefined])
  })

  it('the same sign sent again leaves the label', () => {
    expect(said(after({ op: 'updateShape', shape: 'term', style: { prompt: '$' } }), 'term')).toEqual(['$ bakery status', '$'])
  })

  it('a label that the new sign makes longer than a label may be is refused, and nothing is cut', () => {
    const doc = applyOps(drawing(), [{ op: 'updateShape', shape: 'box', label: 'x'.repeat(9_999) }]).doc
    const told = refusal(doc, { op: 'updateShape', shape: 'box', style: { prompt: '$' } })
    expect(told).toContain('the prompt makes the label of "xxx')
    expect(told).toContain('(box) too long (10001 characters; the limit is 10000). Shorten that label first, or send a shorter prompt.')
    expect(told).not.toContain('"label" is too long')
    expect(told.length).toBeLessThan(300)
    expect(applyOps(doc, [{ op: 'updateShape', shape: 'box', label: 'x'.repeat(9_998) }, { op: 'updateShape', shape: 'box', style: { prompt: '$' } }]).doc.nodes.box.label).toHaveLength(10_000)
  })

  it('updateWhere over many shapes names the one shape whose label the prompt makes too long, and lays nothing', () => {
    const doc = applyOps(drawing(), [{ op: 'updateShape', shape: 'note', label: 'rye '.repeat(2_500) }]).doc
    const told = refusal(doc, { op: 'updateWhere', shapes: {}, set: { style: { prompt: '>' } } })
    expect(told).toContain('the prompt makes the label of "rye rye')
    expect(told).toContain('(note) too long (10002 characters; the limit is 10000). Shorten that label first, or send a shorter prompt.')
    expect(told).not.toContain('"label"')
    expect(told.length).toBeLessThan(300)
  })

  it('a label that is sent and that its prompt makes too long is still told as the label', () => {
    const told = refusal(drawing(), { op: 'updateShape', shape: 'term', label: 'x'.repeat(9_999) })
    expect(told).toContain('"label" is too long with the prompt that this shape keeps before its first line (10001 characters; the limit is 10000).')
  })

  it('a new shape whose prompt makes the label of its entry too long cannot be: an entry has a short label, so the sign alone is laid', () => {
    expect(said(after({ op: 'addShape', id: 'made', concept: TERMINAL, style: { prompt: 'twelve chars' } }), 'made')).toEqual(['twelve chars', 'twelve chars'])
  })
})

describe('updateWhere lays style.prompt on every shape that its rule finds', () => {
  it('and each label follows', () => {
    const doc = after({ op: 'updateWhere', shapes: { kind: 'note' }, set: { style: { prompt: '>' } } })
    expect(['term', 'quay', 'note', 'box'].map((id) => said(doc, id))).toEqual([
      ['> bakery status', '>'],
      ['> ls', '>'],
      ['> two trays\nof rye', '>'],
      ['Oven', undefined],
    ])
  })

  it('null takes every prompt and its sign off', () => {
    const doc = after({ op: 'updateWhere', shapes: {}, set: { style: { prompt: null } } })
    expect(['term', 'quay', 'note', 'box'].map((id) => said(doc, id))).toEqual([
      ['bakery status', undefined],
      ['ls', undefined],
      ['two trays\nof rye', undefined],
      ['Oven', undefined],
    ])
  })
})

describe('addShape takes style.prompt', () => {
  it.each<[what: string, op: object, label: string, kept: string | undefined]>([
    ['a note with a prompt and a label', { kind: 'note', label: 'ls', style: { font: 'mono', prompt: '>' } }, '> ls', '>'],
    ['a Terminal with another sign and no label: the sign of its file gives way', { concept: TERMINAL, style: { prompt: '>' } }, '>', '>'],
    ['a Terminal with another sign and a label', { concept: TERMINAL, label: 'ls', style: { prompt: '>' } }, '> ls', '>'],
    ['a Terminal with null: no prompt and no sign', { concept: TERMINAL, style: { prompt: null } }, '', undefined],
    ['a Terminal with null and a label: as sent', { concept: TERMINAL, label: 'ls', style: { prompt: null } }, 'ls', undefined],
  ])('%s', (_what, op, label, kept) => {
    const doc = after({ op: 'addShape', id: 'made', ...op })
    expect(said(doc, 'made')).toEqual([label, kept])
    expect('prompt' in doc.nodes.made.style).toBe(kept !== undefined)
  })
})

describe('a value that is no prompt is refused by one sentence at every door', () => {
  const doors: Array<[door: string, path: string, op: (prompt: unknown) => object]> = [
    ['addShape', 'style.prompt', (prompt) => ({ op: 'addShape', kind: 'note', style: { prompt } })],
    ['updateShape', 'style.prompt', (prompt) => ({ op: 'updateShape', shape: 'term', style: { prompt } })],
    ['updateWhere', 'set.style.prompt', (prompt) => ({ op: 'updateWhere', shapes: {}, set: { style: { prompt } } })],
  ]
  const values: Array<[what: string, value: unknown]> = [
    ['the word none', 'none'],
    ['None with a capital', 'None'],
    ['NONE in capitals', 'NONE'],
    ['the word null', 'null'],
    ['Null with a capital', 'Null'],
    ['the word undefined', 'undefined'],
    ['thirteen characters', 'thirteen char'],
    ['a megabyte', 'q'.repeat(1_000_000)],
    ['two lines', 'a\nb'],
    ['an escape', String.fromCharCode(27) + '[2J'],
    ['a number', 7],
    ['a list', ['$']],
  ]
  it.each(doors)('%s', (_door, path, op) => {
    for (const [, value] of values) {
      const told = refusal(drawing(), op(value))
      expect(told).toContain(`"${path}" ${SENTENCE}`)
      expect(told.length).toBeLessThan(260)
    }
  })
})

describe('a shape that an operation makes a Terminal gets its sign', () => {
  it('before the words that it has', () => {
    expect(said(after({ op: 'updateShape', shape: 'box', concept: TERMINAL }), 'box')).toEqual(['$ Oven', '$'])
  })

  it('a label sent in the same operation is laid by the style of after', () => {
    expect(said(after({ op: 'updateShape', shape: 'box', concept: TERMINAL, label: 'ls' }), 'box')).toEqual(['$ ls', '$'])
  })

  it('a prompt sent in the same operation holds over the one of the file', () => {
    expect(said(after({ op: 'updateShape', shape: 'box', concept: TERMINAL, style: { prompt: '>' } }), 'box')).toEqual(['> Oven', '>'])
    expect(said(after({ op: 'updateShape', shape: 'box', concept: TERMINAL, style: { prompt: null } }), 'box')).toEqual(['Oven', undefined])
  })

  it('a label at its longest is refused, not cut', () => {
    const doc = applyOps(drawing(), [{ op: 'updateShape', shape: 'box', label: 'x'.repeat(9_999) }]).doc
    const told = refusal(doc, { op: 'updateShape', shape: 'box', concept: TERMINAL })
    expect(told).toContain('the prompt makes the label of "')
    expect(told).toContain('(box) too long (10001 characters; the limit is 10000). Shorten that label first, or send a shorter prompt.')
    expect(told).not.toContain('"label" is too long')
  })
})

describe('a Terminal that an operation makes another shape: the prompt goes with the ready-made shape, and its sign with it', () => {
  it.each<[what: string, change: object]>([
    ['another concept', { concept: 'client' }],
    ['no concept', { concept: null }],
  ])('%s', (_what, change) => {
    expect(said(after({ op: 'updateShape', shape: 'term', ...change }), 'term')).toEqual(['bakery status', undefined])
  })

  it.each<[what: string, back: object]>([
    ['another concept', { concept: 'client' }],
    ['no concept', { concept: null }],
  ])('there and back: a box that is made a Terminal and then %s has its words again', (_what, back) => {
    expect(said(after({ op: 'updateShape', shape: 'box', concept: TERMINAL }, { op: 'updateShape', shape: 'box', ...back }), 'box')).toEqual(['Oven', undefined])
  })

  it('there and back: a prompt laid and taken off by null gives the words back, a name with the sign and no blank too', () => {
    for (const [label, sign] of [['Oven', '$'], ['$5 fee', '$'], ['quayside', 'quay'], ['two trays\nof rye', '>']]) {
      const laid = [{ op: 'updateShape', shape: 'box', label }, { op: 'updateShape', shape: 'box', style: { prompt: sign } }]
      expect(said(after(...laid), 'box')[1]).toBe(sign)
      expect(said(after(...laid, { op: 'updateShape', shape: 'box', style: { prompt: null } }), 'box')).toEqual([label, undefined])
      expect(said(after(...laid, { op: 'updateWhere', shapes: {}, set: { style: { prompt: null } } }), 'box')).toEqual([label, undefined])
    }
  })

  it('a label that is sent with the change is laid as sent', () => {
    expect(said(after({ op: 'updateShape', shape: 'term', concept: null, label: '$ cost' }), 'term')).toEqual(['$ cost', undefined])
  })

  it('another kind alone keeps the ready-made shape and so its prompt', () => {
    expect(said(after({ op: 'updateShape', shape: 'term', kind: 'box' }), 'term')).toEqual(['$ bakery status', '$'])
  })

  it('a prompt of its own stays where the concept is taken off', () => {
    expect(said(after({ op: 'updateShape', shape: 'term', style: { prompt: '>' } }, { op: 'updateShape', shape: 'term', concept: null }), 'term')).toEqual(['> bakery status', '>'])
  })
})

describe('the outline says the prompt on the line of its shape', () => {
  const lineOf = (doc: ArchDocument, id: string): string => describeDocument(doc).split('\n').find((line) => line.trimStart().startsWith(`${id} "`)) ?? ''

  it('a shape that says one', () => {
    expect(lineOf(drawing(), 'term')).toContain('prompt "$"')
    expect(lineOf(drawing(), 'quay')).toContain('prompt "quay ~ >"')
  })

  it('a shape that says none', () => {
    expect(lineOf(drawing(), 'box')).not.toContain('prompt')
  })

  it('after an operation took it off', () => {
    expect(lineOf(after({ op: 'updateShape', shape: 'term', style: { prompt: null } }), 'term')).not.toContain('prompt')
  })
})
