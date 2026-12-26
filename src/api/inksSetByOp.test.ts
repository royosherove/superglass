import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { applyOps } from './ops'
import { describeDocument } from './outline'
import { refusal } from './testing/refusal'

/**
 * The inks of the label of a shape through the doors of an operation: `style.inks` in addShape, updateShape and
 * updateWhere lays the word "shell" or, with "none" or null, takes it off; the label is left as it is; and the
 * outline says the word back on the line of its shape. Every word here is of a made-up bakery.
 */

const TERMINAL = 'text-blocks-terminal'
const SENTENCE = 'must be "shell", "code", "none" or null.'

/** A new Terminal `term`, which says shell as its file does, a mono note `inked` that says shell already, and a box that says no inks. */
function drawing(): ArchDocument {
  const doc = createDocument('Bakery')
  const layerId = doc.layers[0].id
  doc.nodes = {
    term: createNode({ id: 'term', concept: TERMINAL, label: '$ bakery status\ntwo trays', layerId }),
    inked: createNode({ id: 'inked', kind: 'note', label: 'ls\nrye', layerId, x: 600, style: { font: 'mono', inks: 'shell' } }),
    box: createNode({ id: 'box', kind: 'box', label: 'Oven', layerId, x: 1200 }),
  }
  return doc
}

const after = (...ops: object[]): ArchDocument => applyOps(drawing(), ops).doc
const said = (doc: ArchDocument, id: string): [label: string, inks: string | undefined, has: boolean] => [doc.nodes[id].label, doc.nodes[id].style.inks, 'inks' in doc.nodes[id].style]
const lineOf = (doc: ArchDocument, id: string): string => describeDocument(doc).split('\n').find((line) => line.trimStart().startsWith(`${id} `)) ?? ''

describe('updateShape lays style.inks and leaves the label', () => {
  it.each<[what: string, shape: string, inks: string | null, kept: string | undefined]>([
    ['shell on a Terminal', 'term', 'shell', 'shell'],
    ['shell on a box, which keeps the word', 'box', 'shell', 'shell'],
    ['shell again where it stands', 'inked', 'shell', 'shell'],
    ['none takes the word off', 'inked', 'none', undefined],
    ['null takes the word off', 'inked', null, undefined],
    ['null where no word stands changes nothing', 'box', null, undefined],
  ])('%s', (_what, shape, inks, kept) => {
    const doc = after({ op: 'updateShape', shape, style: { inks } })
    expect(said(doc, shape)).toEqual([drawing().nodes[shape].label, kept, kept !== undefined])
  })

  it.each<[what: string, value: unknown]>([['a word of a later build', 'rainbow'], ['the word in capitals', 'Shell'], ['a number', 4], ['no character', '']])('refuses %s by one sentence that names the field, and lays nothing', (_what, inks) => {
    expect(refusal(drawing(), { op: 'updateShape', shape: 'term', style: { inks } })).toContain(`"style.inks" ${SENTENCE}`)
  })
})

describe('addShape and updateWhere take style.inks', () => {
  it('a new shape says the word', () => {
    expect(said(after({ op: 'addShape', id: 'made', concept: TERMINAL, label: 'bake', style: { inks: 'shell' } }), 'made')).toEqual(['$ bake', 'shell', true])
  })

  it('a new shape with none or null says no word', () => {
    expect(said(after({ op: 'addShape', id: 'made', kind: 'note', label: 'bake', style: { inks: 'none' } }), 'made')).toEqual(['bake', undefined, false])
    expect(said(after({ op: 'addShape', id: 'made', kind: 'note', label: 'bake', style: { inks: null } }), 'made')).toEqual(['bake', undefined, false])
  })

  it('updateWhere lays the word on every shape that its rule finds, and takes it off them', () => {
    const laid = after({ op: 'updateWhere', shapes: { kind: 'note' }, set: { style: { inks: 'shell' } } })
    expect(['term', 'inked', 'box'].map((id) => laid.nodes[id].style.inks)).toEqual(['shell', 'shell', undefined])
    const off = after({ op: 'updateWhere', shapes: {}, set: { style: { inks: null } } })
    expect(['term', 'inked', 'box'].map((id) => 'inks' in off.nodes[id].style)).toEqual([false, false, false])
  })

  it('updateWhere refuses another word by the sentence that names its field', () => {
    expect(refusal(drawing(), { op: 'updateWhere', shapes: {}, set: { style: { inks: 'rainbow' } } })).toContain(`"set.style.inks" ${SENTENCE}`)
  })
})

describe('the outline says the inks of a label on the line of its shape', () => {
  it('says the word that this build draws', () => {
    expect(lineOf(after({ op: 'updateShape', shape: 'term', style: { inks: 'shell' } }), 'term')).toContain('prompt "$", inks "shell"')
  })

  it('says nothing of inks where the style says none', () => {
    expect(lineOf(drawing(), 'box')).not.toContain('inks')
  })

  it('says a word that this build does not draw, and that the label is in one ink', () => {
    const doc = drawing()
    doc.nodes.box.style.inks = 'rainbow'
    expect(lineOf(doc, 'box')).toContain('inks "rainbow" (not drawn by this build: one ink)')
  })
})
