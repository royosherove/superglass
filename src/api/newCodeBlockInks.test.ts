import { describe, expect, it } from 'vitest'
import { labelInks } from '../look/labelInks'
import { become } from '../model/become'
import { createDocument, createNode } from '../model/defaults'
import type { NodeItem } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { applyOps } from './ops'
import { describeDocument } from './outline'

/**
 * A new Code block comes with the inks of code: laid by a person or by an agent, its comments, its quoted texts
 * and its numbers are drawn each in a colour of its own. A Code block of a drawing that was saved before says
 * no such word and stays one colour. Change shape lays the word with the ready-made shape and takes it off with
 * it. Every line is of a made-up bakery.
 */

const CODE = 'text-blocks-code-block'
const TERMINAL = 'text-blocks-terminal'
const LINES = 'trays = 12 // warm\nbread = "rye"'
const THEME = 'classic'

/** How many colours the stage draws this label in, on the fill of its shape. */
function colours(node: NodeItem): number {
  const runs = labelInks(node.label, node.style, '#16181d', node.style.fill)
  return runs === undefined ? 1 : new Set(runs.map((run) => run.colour)).size
}

describe('a new Code block', () => {
  it('laid by a person says the inks of code, and its lines are four colours: words, number, comment, quoted text', () => {
    const node = createNode({ concept: CODE, layerId: 'l', label: LINES })
    expect(node.style.inks).toBe('code')
    expect(colours(node)).toBe(4)
  })

  it('laid by an agent says them too, and the outline says the word back', () => {
    const { doc } = applyOps(createDocument(), [{ op: 'addShape', id: 'block', concept: CODE, label: LINES }])
    expect(doc.nodes.block.style.inks).toBe('code')
    expect(colours(doc.nodes.block)).toBe(4)
    expect(describeDocument(doc)).toContain('inks "code"')
    expect(describeDocument(doc)).not.toContain('not drawn by this build')
  })

  it.each(['none', null])('laid by an agent that says inks %j is one colour', (inks) => {
    const { doc } = applyOps(createDocument(), [{ op: 'addShape', id: 'block', concept: CODE, label: LINES, style: { inks } }])
    expect('inks' in doc.nodes.block.style).toBe(false)
    expect(colours(doc.nodes.block)).toBe(1)
  })

  it('a box that an agent makes a Code block gets the word, and says no inks when it is a box again', () => {
    const box = { op: 'addShape', id: 'box', kind: 'box', label: 'Oven' }
    const made = applyOps(createDocument(), [box, { op: 'updateShape', shape: 'box', concept: CODE }]).doc
    expect(made.nodes.box.style.inks).toBe('code')
    expect('inks' in applyOps(made, [{ op: 'updateShape', shape: 'box', concept: null }]).doc.nodes.box.style).toBe(false)
  })

  it.each(['updateShape', 'updateWhere'])('an agent lays the word on a note by %s, and takes it off again', (op) => {
    const note = { op: 'addShape', id: 'note', kind: 'note', label: LINES, style: { font: 'mono' } }
    const lay = (inks: string) => (op === 'updateShape' ? { op, shape: 'note', style: { inks } } : { op, shapes: { kind: 'note' }, set: { style: { inks } } })
    const laid = applyOps(createDocument(), [note, lay('code')]).doc
    expect([laid.nodes.note.style.inks, colours(laid.nodes.note)]).toEqual(['code', 4])
    expect('inks' in applyOps(laid, [lay('none')]).doc.nodes.note.style).toBe(false)
  })
})

describe('a Code block of a drawing that was saved before the word', () => {
  /** A drawing as it was saved then: a Code block whose style says no inks. */
  function savedBefore(): string {
    const made = createDocument()
    const node = createNode({ id: 'block', concept: CODE, layerId: made.layers[0].id, label: LINES })
    delete node.style.inks
    made.nodes.block = node
    return serializeDocument(made)
  }

  it('opens with no inks, is one colour, and is saved byte for byte as it was', () => {
    const file = savedBefore()
    const { doc } = parseDocument(JSON.parse(file))
    expect('inks' in doc.nodes.block.style).toBe(false)
    expect(colours(doc.nodes.block)).toBe(1)
    expect(serializeDocument(doc)).toBe(file)
  })

  it('a drawing whose shape says the word already opens with it and is drawn in the inks of code', () => {
    const made = createDocument()
    made.nodes.note = createNode({ id: 'note', kind: 'note', layerId: made.layers[0].id, label: LINES, style: { font: 'mono', inks: 'code' } })
    const { doc } = parseDocument(JSON.parse(serializeDocument(made)))
    expect([doc.nodes.note.style.inks, colours(doc.nodes.note)]).toEqual(['code', 4])
  })
})

describe('Change shape and the inks of a Code block', () => {
  it('a box that becomes a Code block gets the word, and says no inks when it is a box again', () => {
    const node = createNode({ kind: 'box', layerId: 'l', label: 'Oven' })
    expect(become(THEME, node, { concept: CODE })).toBe(true)
    expect(node.style.inks).toBe('code')
    become(THEME, node, { kind: 'box' })
    expect('inks' in node.style).toBe(false)
  })

  it('a Terminal made a Code block says code, and a Code block made a Terminal says shell', () => {
    const terminal = createNode({ concept: TERMINAL, layerId: 'l', label: '$ bake' })
    become(THEME, terminal, { concept: CODE })
    expect(terminal.style.inks).toBe('code')
    const code = createNode({ concept: CODE, layerId: 'l', label: LINES })
    become(THEME, code, { concept: TERMINAL })
    expect(code.style.inks).toBe('shell')
  })
})
