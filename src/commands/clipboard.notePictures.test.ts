// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import { picturesLeftOutOfCopies } from '../model/noteDocPictures'
import type { ArchDocument } from '../model/types'
import { LIMITS } from '../model/validate'
import { useDoc } from '../store/docStore'
import { copySelection, duplicateSelection, pasteText } from './clipboard'
import { doc, resetApp, select, toasts } from './defs/testkit'

vi.mock('../scene/bridge', async (original) => ({
  ...(await original<typeof import('../scene/bridge')>()),
  stagePoint: vi.fn(() => null),
}))

/*
 * A sticky note with pictures that a person copies: the copy keeps the pictures that the pictures of the
 * drawing leave room for, and what found none is said at the copy, not when the drawing is next opened.
 */

const HEAD = 'data:image/png;base64,iVBORw0KGgo'
const large = `${HEAD}${'A'.repeat(1_500_000 - HEAD.length)}`
const LINES = [1, 2, 3, 4].map((n) => `![seen](picture ${n})`).join('\n')

/** Three notes of four large pictures, 18,000,000 characters: one more such note has room for one picture. */
function nearlyFull(): ArchDocument {
  const drawing = createDocument('Test')
  const layerId = drawing.layers[0].id
  for (const id of ['a', 'b', 'c']) drawing.nodes[id] = { ...createNode({ kind: 'note', layerId }), id, label: LINES, labelAs: 'markdown', pictures: [large, large, large, large] }
  return drawing
}

const SAID = picturesLeftOutOfCopies(3, LIMITS.explanationPictures)
const copies = () => Object.values(doc().nodes).filter((node) => !['a', 'b', 'c'].includes(node.id))

beforeEach(() => void resetApp(nearlyFull()))

describe('a sticky note with pictures copied into a drawing that is nearly full of pictures', () => {
  it('is duplicated with the one picture that has room, the others gone in their places, and one sentence says so then; one Undo takes the copy away', () => {
    select(['a'])
    duplicateSelection()
    expect(copies().map((node) => node.pictures)).toEqual([[large, '', '', '']])
    expect(toasts()).toEqual([SAID])
    expect(SAID).toBe('3 pictures of the copied notes were left out: a drawing holds 20,000,000 characters of pictures at the most.')
    useDoc.getState().undo()
    expect(copies()).toEqual([])
  })

  it('is pasted the same way, and a copy that has room for all its pictures says nothing', () => {
    select(['a'])
    pasteText(copySelection() ?? '')
    expect(copies().map((node) => node.pictures)).toEqual([[large, '', '', '']])
    expect(toasts()).toContain(SAID)
    resetApp(nearlyFull())
    useDoc.getState().removeNodes(['b', 'c'])
    select(['a'])
    duplicateSelection()
    expect(copies().map((node) => node.pictures)).toEqual([[large, large, large, large]])
    expect(toasts()).toEqual([])
  })
})
