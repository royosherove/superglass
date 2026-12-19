// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { useDoc } from '../store/docStore'
import { clearClipboard, copySelection, duplicateSelection, pasteText } from './clipboard'
import { doc, resetApp, select } from './defs/testkit'
import { buildFragment, parseFragment, serializeFragment } from './fragment'

/*
 * `labelAs`, the word of a sticky note whose label is a small document (src/model/noteDoc.ts), in a copy: every
 * copy of such a note keeps it, and a copied text that somebody else wrote brings the word that a file with the
 * same value would bring.
 */

function drawing(): ArchDocument {
  const made = createDocument('Test')
  made.layers = [createLayer('Base', 0, 'base')]
  made.groundLayerId = 'base'
  made.nodes.memo = createNode({ id: 'memo', layerId: 'base', kind: 'note', x: 0, z: 0, label: '# Rota\n\n- Mon: Ada' })
  made.nodes.memo.labelAs = 'markdown'
  made.nodes.plain = createNode({ id: 'plain', layerId: 'base', kind: 'note', x: 300, z: 0, label: 'Ask the night shift' })
  made.nodes.box = createNode({ id: 'box', layerId: 'base', kind: 'box', x: 600, z: 0, label: 'Desk' })
  return made
}

/** The copied text of the shape `id` with `value` under the key, written by whoever wrote the text. */
function copiedWith(id: string, value: unknown): string {
  const written = JSON.parse(serializeFragment(buildFragment(drawing(), [id], 'base')!))
  written.nodes[0].labelAs = value
  return JSON.stringify(written)
}

const byPaste = (id: string, value: unknown) => parseFragment(copiedWith(id, value))!.nodes[0].labelAs
function byFile(id: string, value: unknown): string | undefined {
  const written = JSON.parse(serializeDocument(drawing()))
  written.nodes[id].labelAs = value
  return parseDocument(written).doc.nodes[id].labelAs
}
const wordsOf = (label: string) =>
  Object.values(doc().nodes)
    .filter((one) => one.label === label)
    .map((one) => one.labelAs)

beforeEach(() => {
  resetApp(drawing())
  clearClipboard()
})

describe('a sticky note that reads as Markdown, copied', () => {
  it('keeps its word in a copy that is pasted, and a plain note beside it gains none', () => {
    select(['memo', 'plain'])
    const text = copySelection()!
    expect(pasteText(text)).toBe(true)
    expect([wordsOf('# Rota\n\n- Mon: Ada'), wordsOf('Ask the night shift')]).toEqual([
      ['markdown', 'markdown'],
      [undefined, undefined],
    ])
  })

  it('keeps its word in a duplicate, and one Undo takes the duplicate away', () => {
    select(['memo'])
    duplicateSelection()
    expect(wordsOf('# Rota\n\n- Mon: Ada')).toEqual(['markdown', 'markdown'])
    useDoc.getState().undo()
    expect(wordsOf('# Rota\n\n- Mon: Ada')).toEqual(['markdown'])
  })

  it('keeps its word in a paste into another drawing', () => {
    select(['memo'])
    const text = copySelection()!
    resetApp(createDocument('Another'))
    expect(pasteText(text)).toBe(true)
    expect(wordsOf('# Rota\n\n- Mon: Ada')).toEqual(['markdown'])
  })

  it.each([
    ['the word on a sticky note', 'memo', 'markdown'],
    ['the word on a box', 'box', 'markdown'],
    ['another word', 'memo', 'html'],
    ['true', 'memo', true],
    ['a list', 'memo', ['markdown']],
    ['an object', 'memo', { as: 'markdown' }],
    ['a text of 100,000 characters', 'memo', 'm'.repeat(100_000)],
  ])('reads a copied text of somebody else as a file is read: %s', (_what, id, value) => {
    expect(byPaste(id, value)).toBe(byFile(id, value))
  })

  it('brings the word on a sticky note alone', () => {
    expect([byPaste('memo', 'markdown'), byPaste('box', 'markdown'), byPaste('memo', 'html')]).toEqual(['markdown', undefined, undefined])
  })
})
