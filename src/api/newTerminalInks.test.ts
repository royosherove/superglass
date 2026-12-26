import { describe, expect, it } from 'vitest'
import { labelInks } from '../look/labelInks'
import { become } from '../model/become'
import { createDocument, createNode } from '../model/defaults'
import type { NodeItem } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { applyOps } from './ops'

/**
 * A new Terminal comes with the inks of a shell: laid by a person or by an agent, its commands and its answers
 * are drawn in two colours. A Terminal of a drawing that was saved before says no such word and stays one
 * colour. Change shape lays the word with the ready-made shape and takes it off with it. Every word is of a
 * made-up bakery.
 */

const TERMINAL = 'text-blocks-terminal'
const LINES = '$ bakery status\ntwo ovens warm'
const THEME = 'classic'

/** How many colours the stage draws this label in, on the fill of its shape. */
function colours(node: NodeItem): number {
  const runs = labelInks(node.label, node.style, '#e9edf6', node.style.fill)
  return runs === undefined ? 1 : new Set(runs.map((run) => run.colour)).size
}

describe('a new Terminal', () => {
  it('laid by a person says the inks of a shell, and its lines are three colours: command, sign, answer', () => {
    const node = createNode({ concept: TERMINAL, layerId: 'l', label: LINES })
    expect(node.style.inks).toBe('shell')
    expect(colours(node)).toBe(3)
  })

  it('laid by an agent says them too', () => {
    const { doc } = applyOps(createDocument(), [{ op: 'addShape', id: 'term', concept: TERMINAL, label: LINES }])
    expect(doc.nodes.term.style.inks).toBe('shell')
    expect(colours(doc.nodes.term)).toBe(3)
  })

  it.each(['none', null])('laid by an agent that says inks %j is one colour, with its prompt', (inks) => {
    const { doc } = applyOps(createDocument(), [{ op: 'addShape', id: 'term', concept: TERMINAL, label: LINES, style: { inks } }])
    expect('inks' in doc.nodes.term.style).toBe(false)
    expect(doc.nodes.term.style.prompt).toBe('$')
    expect(colours(doc.nodes.term)).toBe(1)
  })

  it('a box that an agent makes a Terminal gets the word, and none where the same operation takes it off', () => {
    const box = { op: 'addShape', id: 'box', kind: 'box', label: 'Oven' }
    expect(applyOps(createDocument(), [box, { op: 'updateShape', shape: 'box', concept: TERMINAL }]).doc.nodes.box.style.inks).toBe('shell')
    expect(applyOps(createDocument(), [box, { op: 'updateShape', shape: 'box', concept: TERMINAL, style: { inks: 'none' } }]).doc.nodes.box.style.inks).toBeUndefined()
  })

  it('a Terminal that an agent makes no ready-made shape says no inks again', () => {
    const { doc } = applyOps(createDocument(), [{ op: 'addShape', id: 'term', concept: TERMINAL, label: LINES }, { op: 'updateShape', shape: 'term', concept: null }])
    expect('inks' in doc.nodes.term.style).toBe(false)
  })
})

describe('a Terminal of a drawing that was saved before the word', () => {
  /** A drawing as it was saved then: a Terminal whose style says the prompt and no inks. */
  function savedBefore(): string {
    const made = createDocument()
    const node = createNode({ id: 'term', concept: TERMINAL, layerId: made.layers[0].id, label: LINES })
    delete node.style.inks
    made.nodes.term = node
    return serializeDocument(made)
  }

  it('opens with no inks, is one colour, and is saved byte for byte as it was', () => {
    const file = savedBefore()
    const { doc } = parseDocument(JSON.parse(file))
    expect('inks' in doc.nodes.term.style).toBe(false)
    expect(doc.nodes.term.style.prompt).toBe('$')
    expect(colours(doc.nodes.term)).toBe(1)
    expect(serializeDocument(doc)).toBe(file)
  })
})

describe('Change shape and the inks of a Terminal', () => {
  it('a box that becomes a Terminal gets the word', () => {
    const node = createNode({ kind: 'box', layerId: 'l', label: 'Oven' })
    expect(become(THEME, node, { concept: TERMINAL })).toBe(true)
    expect(node.style.inks).toBe('shell')
  })

  it.each<[what: string, back: Parameters<typeof become>[2]]>([
    ['a plain outline', { kind: 'box' }],
    ['another ready-made shape', { concept: 'client' }],
  ])('a box that is made a Terminal and then %s says no inks again', (_what, back) => {
    const node = createNode({ kind: 'box', layerId: 'l', label: 'Oven\nwarm' })
    become(THEME, node, { concept: TERMINAL })
    become(THEME, node, back)
    expect('inks' in node.style).toBe(false)
    expect(node.label).toBe('Oven\nwarm')
  })

  it('a shape that says another word for its inks keeps it through a Terminal and back', () => {
    const node = createNode({ kind: 'note', layerId: 'l', label: 'Scale', style: { font: 'mono', inks: 'by-weight' } })
    become(THEME, node, { concept: TERMINAL })
    expect(node.style.inks).toBe('by-weight')
    become(THEME, node, { kind: 'box' })
    expect(node.style.inks).toBe('by-weight')
  })
})
