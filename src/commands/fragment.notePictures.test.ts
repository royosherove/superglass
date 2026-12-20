// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../model/defaults'
import { JPEG, PNG } from '../model/testing/pictures'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { useDoc } from '../store/docStore'
import { clearClipboard, copySelection, duplicateSelection, pasteText } from './clipboard'
import { doc, resetApp, select } from './defs/testkit'
import { buildFragment, parseFragment, serializeFragment } from './fragment'

/*
 * `pictures`, the list of the pictures of a sticky note that reads as Markdown (src/model/noteDocPictures.ts),
 * in a copy: every copy of such a note keeps its pictures in their places, and a copied text that somebody else
 * wrote brings the list that a file with the same value would bring.
 */

const NAMED = '# Gate\n\n![the gate](picture 1)\n\n![the yard](picture 3)'

function drawing(): ArchDocument {
  const made = createDocument('Test')
  made.layers = [createLayer('Base', 0, 'base')]
  made.groundLayerId = 'base'
  made.nodes.memo = { ...createNode({ id: 'memo', layerId: 'base', kind: 'note', x: 0, z: 0, label: NAMED }), labelAs: 'markdown', pictures: [PNG, '', JPEG] }
  made.nodes.plain = createNode({ id: 'plain', layerId: 'base', kind: 'note', x: 300, z: 0, label: 'Ask the night shift' })
  made.nodes.box = createNode({ id: 'box', layerId: 'base', kind: 'box', x: 600, z: 0, label: 'Desk' })
  return made
}

/** The copied text of the shape `id` with `value` under the key, written by whoever wrote the text. */
function copiedWith(id: string, value: unknown): string {
  const written = JSON.parse(serializeFragment(buildFragment(drawing(), [id], 'base')!))
  written.nodes[0].pictures = value
  return JSON.stringify(written)
}

const byPaste = (id: string, value: unknown) => parseFragment(copiedWith(id, value))!.nodes[0].pictures
function byFile(id: string, value: unknown): string[] | undefined {
  const written = JSON.parse(serializeDocument(drawing()))
  written.nodes[id].pictures = value
  return parseDocument(written).doc.nodes[id].pictures
}
const picturesOf = (label: string) =>
  Object.values(doc().nodes)
    .filter((one) => one.label === label)
    .map((one) => one.pictures)

beforeEach(() => {
  resetApp(drawing())
  clearClipboard()
})

describe('a sticky note with pictures, copied', () => {
  it('keeps its pictures in their places in a copy that is pasted, and a plain note beside it gains none', () => {
    select(['memo', 'plain'])
    const text = copySelection()!
    expect(pasteText(text)).toBe(true)
    expect([picturesOf(NAMED), picturesOf('Ask the night shift')]).toEqual([
      [
        [PNG, '', JPEG],
        [PNG, '', JPEG],
      ],
      [undefined, undefined],
    ])
  })

  it('keeps its pictures in a duplicate, and one Undo takes the duplicate away', () => {
    select(['memo'])
    duplicateSelection()
    expect(picturesOf(NAMED)).toEqual([
      [PNG, '', JPEG],
      [PNG, '', JPEG],
    ])
    useDoc.getState().undo()
    expect(picturesOf(NAMED)).toEqual([[PNG, '', JPEG]])
  })

  it('keeps its pictures in a paste into another drawing', () => {
    select(['memo'])
    const text = copySelection()!
    resetApp(createDocument('Another'))
    expect(pasteText(text)).toBe(true)
    expect(picturesOf(NAMED)).toEqual([[PNG, '', JPEG]])
  })

  it.each([
    ['a list of pictures on a sticky note', 'memo', [JPEG, PNG]],
    ['a list on a plain note', 'plain', [PNG]],
    ['a list on a box', 'box', [PNG]],
    ['a list of nothing', 'memo', []],
    ['a fifth picture', 'memo', [PNG, PNG, PNG, PNG, PNG]],
    ['an address and a number', 'memo', ['https://pictures.example/gate.png', 7, PNG]],
    ['a picture of 2,000,000 characters', 'memo', [`data:image/png;base64,iVBORw0KGgo${'A'.repeat(2_000_000)}`]],
    ['a picture alone', 'memo', PNG],
    ['an object with the names of a list', 'memo', { 0: PNG, length: 1 }],
    ['true', 'memo', true],
  ])('reads a copied text of somebody else as a file is read: %s', (_what, id, value) => {
    expect(byPaste(id, value)).toEqual(byFile(id, value))
  })

  it('brings the list on a sticky note that reads as Markdown alone', () => {
    expect([byPaste('memo', [JPEG]), byPaste('plain', [JPEG]), byPaste('box', [JPEG])]).toEqual([[JPEG], undefined, undefined])
  })
})
