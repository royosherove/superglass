import { describe, expect, it } from 'vitest'
import { layCopies } from './copy'
import { createDocument, createNode } from './defaults'
import { pictureCharacters } from './drawingPictureRoom'
import { JPEG } from './testing/pictures'
import type { ArchDocument, NodeItem } from './types'
import { LIMITS } from './validate'

const HEAD = 'data:image/png;base64,iVBORw0KGgo'
/** A picture of so many characters, as large as a note keeps one where it has 1,500,000. */
const large = (characters: number): string => `${HEAD}${'A'.repeat(characters - HEAD.length)}`
const FOUR = [large(1_500_000), large(1_500_000), large(1_500_000), JPEG]

function drawing(pictures: string[]): { doc: ArchDocument; note: NodeItem } {
  const doc = createDocument('Test')
  const note: NodeItem = { ...createNode({ kind: 'note', layerId: doc.layers[0].id }), id: 'note', label: 'Seen', labelAs: 'markdown', pictures }
  doc.nodes.note = note
  return { doc, note }
}

let made = 0
const copyOf = (doc: ArchDocument, note: NodeItem) => layCopies(doc, doc, { nodes: [note], edges: [] }, { fallbackLayerId: doc.layers[0].id, inHand: null, id: (prefix) => `${prefix}-copy-${(made += 1)}` })

describe('copies of a sticky note with pictures laid into a drawing', () => {
  it('keep every picture while the pictures of the drawing have room, and nothing is said', () => {
    const { doc, note } = drawing(FOUR)
    const laid = copyOf(doc, note)
    expect(doc.nodes[laid.nodeIds[0]].pictures).toEqual(FOUR)
    expect('picturesPast' in laid).toBe(false)
  })

  it('keep the pictures that fit what the allowance of the drawing leaves, each in its place, and say how many found no room: the drawing never passes its allowance by a copy', () => {
    const { doc, note } = drawing(FOUR)
    const past = [1, 2, 3, 4, 5].map(() => copyOf(doc, note).picturesPast ?? 0)
    // Six notes of 4,500,000 and a few would be 27,000,000: the fourth copy keeps one large picture and the small one, the fifth the small one alone.
    expect(past).toEqual([0, 0, 0, 2, 3])
    expect(pictureCharacters(doc)).toBeLessThanOrEqual(LIMITS.explanationPictures)
    const last = Object.values(doc.nodes).at(-1)!
    expect(last.pictures).toEqual(['', '', '', JPEG])
    expect(last.label).toBe('Seen')
  })

  it('count no room for a picture that is gone, and none for the pictures of a shape that keeps none', () => {
    const { doc, note } = drawing(['', JPEG, ''])
    expect(copyOf(doc, note).picturesPast).toBeUndefined()
    const { doc: other, note: plain } = drawing(FOUR)
    delete plain.labelAs
    const laid = [1, 2, 3, 4, 5, 6].map(() => copyOf(other, plain))
    expect(laid.every((one) => one.picturesPast === undefined)).toBe(true)
  })
})
