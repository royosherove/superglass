import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { applyOps } from './ops'
import { refusal } from './testing/refusal'

/**
 * A shape that says a prompt keeps it before its first line whatever an operation sends: where `addShape` and
 * `updateShape` take a label. The name that a step of a story says for a shape is of that step, and is taken as
 * sent. Every word here is of a made-up bakery.
 */

const TERMINAL = 'text-blocks-terminal'

/** A drawing of a new Terminal `term`, a Terminal as drawings held it before (`old`: its sign is the first letter of its label and no more), a note that says a prompt of its own (`quay`) and a box. */
function drawing(): ArchDocument {
  const doc = createDocument('Bakery')
  const layerId = doc.layers[0].id
  const term = createNode({ id: 'term', concept: TERMINAL, layerId })
  const { prompt: _prompt, ...before } = term.style
  doc.nodes = {
    term,
    old: { ...createNode({ id: 'old', concept: TERMINAL, layerId, x: 600 }), style: before },
    quay: createNode({ id: 'quay', kind: 'note', label: 'quay ~ >', layerId, x: 1200, style: { font: 'mono', prompt: 'quay ~ >' } }),
    box: createNode({ id: 'box', kind: 'box', label: 'Oven', layerId, x: 1800 }),
  }
  return doc
}

const after = (...ops: object[]): ArchDocument => applyOps(drawing(), ops).doc
const labelOf = (doc: ArchDocument, id: string): string => doc.nodes[id].label

describe('a new shape that says a prompt takes a label by addShape', () => {
  it.each([
    ['with no label sent it holds the label of its entry, the sign', undefined, '$'],
    ['words get the sign and a space before them', 'bakery status', '$ bakery status'],
    ['a first line with the sign is left as sent', '$ls', '$ls'],
    ['an empty label is the sign alone', '', '$'],
    ['empty lines at the head are passed over', '\n\nbakery status\n  oven    2 trays', '\n\n$ bakery status\n  oven    2 trays'],
  ])('%s', (_what, label, kept) => {
    const doc = after({ op: 'addShape', id: 'made', concept: TERMINAL, ...(label === undefined ? {} : { label }) })
    expect(labelOf(doc, 'made')).toBe(kept)
    expect(doc.nodes.made.style.prompt).toBe('$')
  })

  it('a shape whose style says no prompt takes its label as sent', () => {
    const doc = after({ op: 'addShape', id: 'made', kind: 'note', label: 'bakery status', style: { font: 'mono' } })
    expect(labelOf(doc, 'made')).toBe('bakery status')
    expect(Object.hasOwn(doc.nodes.made.style, 'prompt')).toBe(false)
  })
})

describe('a shape that says a prompt takes a label by updateShape', () => {
  it.each([
    ['words get the sign and a space before them', 'bakery status', '$ bakery status'],
    ['a first line with the sign is left as sent', '$ bakery bake --tray 3', '$ bakery bake --tray 3'],
    ['an empty label is the sign alone', '', '$'],
    ['the first line alone gets the sign', 'bakery status\n  oven    2 trays', '$ bakery status\n  oven    2 trays'],
  ])('%s', (_what, label, kept) => {
    expect(labelOf(after({ op: 'updateShape', shape: 'term', label }), 'term')).toBe(kept)
  })

  it('holds a prompt of several characters, as the style of the shape says it', () => {
    expect(labelOf(after({ op: 'updateShape', shape: 'quay', label: 'ls' }), 'quay')).toBe('quay ~ > ls')
  })

  it('a Terminal of before and a box take a label as sent', () => {
    const doc = after({ op: 'updateShape', shape: 'old', label: 'bakery status' }, { op: 'updateShape', shape: 'box', label: '' })
    expect([labelOf(doc, 'old'), labelOf(doc, 'box')]).toEqual(['bakery status', ''])
  })

  it('an operation that sends no label lays no sign, also where the label has none', () => {
    const doc = drawing()
    doc.nodes.term.label = 'as a file had it'
    expect(labelOf(applyOps(doc, [{ op: 'updateShape', shape: 'term', locked: true }]).doc, 'term')).toBe('as a file had it')
  })
})

describe('a label that is as long as a label may be, sent to a shape that says a prompt', () => {
  const MOST = 10_000
  const tooLong = (kept: number): string => `"label" is too long with the prompt that this shape keeps before its first line (${kept} characters; the limit is ${MOST}). Send a shorter label, or one whose first line begins with the prompt.`

  it('is kept whole where its first line begins with the sign, and where the sign and its space still find room', () => {
    for (const label of [`$${'x'.repeat(MOST - 1)}`, 'x'.repeat(MOST - 2)]) {
      expect(labelOf(after({ op: 'updateShape', shape: 'term', label }), 'term')).toHaveLength(MOST)
      expect(labelOf(after({ op: 'addShape', id: 'made', concept: TERMINAL, label }), 'made')).toHaveLength(MOST)
    }
  })

  it('is refused where the sign would make it longer, and nothing is cut', () => {
    const label = 'x'.repeat(MOST - 1)
    expect(refusal(drawing(), { op: 'updateShape', shape: 'term', label })).toBe(`ops[0] (updateShape): ${tooLong(MOST + 1)}`)
    expect(refusal(drawing(), { op: 'addShape', id: 'made', concept: TERMINAL, label })).toBe(`ops[0] (addShape): ${tooLong(MOST + 1)}`)
    expect(refusal(drawing(), { op: 'updateShape', shape: 'quay', label: 'x'.repeat(MOST) })).toBe(`ops[0] (updateShape): ${tooLong(MOST + 9)}`)
    expect(labelOf(after({ op: 'updateShape', shape: 'old', label: 'x'.repeat(MOST) }), 'old')).toHaveLength(MOST)
  })
})

describe('the name that a step of a story says for a shape that says a prompt', () => {
  it('is taken as sent, and the label of the shape stays', () => {
    const doc = after({ op: 'setScenario', scenario: 'Morning', steps: [{ say: 'The oven is down.', at: 'term', looks: [{ node: 'term', label: 'oven down' }] }] })
    const looks = doc.factory?.scenarios.find((scenario) => scenario.name === 'Morning')?.steps?.[0]?.looks
    expect(looks).toEqual([{ node: 'term', label: 'oven down' }])
    expect(labelOf(doc, 'term')).toBe('$')
  })
})
