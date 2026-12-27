// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../../api/ops'
import { pngHead } from '../../art/testing/madePhotos'
import { entry, factsOf } from '../../files/table'
import { createDocument, createNode } from '../../model/defaults'
import { PNG } from '../../model/testing/pictures'
import type { ArchDocument, ID, NodeStyle } from '../../model/types'
import { serializeDocument } from '../../model/validate'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { pressedNow, shapePictureFromFile } from './shapePictureHand'

/**
 * "Fill with a picture" by the hand of a person, and `picture` in the style of `updateShape` and `updateWhere`
 * with the card of the same bytes under the same name: one entry of the table of files, and the drawing that
 * each leaves is written to the same bytes.
 */

/** What the page draws of any picture in this test (jsdom draws none): a picture of one pixel, which is what the hand keeps of the file. */
const door = vi.hoisted(() => ({ encode: vi.fn() }))
vi.mock('../../commands/images', async (original) => ({
  ...(await original<typeof import('../../commands/images')>()),
  encode: door.encode,
}))

const slateFile = (): File => new File([pngHead(40, 40)], 'slate.png', { type: 'image/png' })
/** The card of the bytes that the hand keeps, under the name of the file: the picture as the page drew it. */
const SLATE_CARD = { name: 'slate.png', data: PNG }
const PLAIN: readonly ID[] = ['slab', 'pool', 'pen']
const ALL: readonly ID[] = [...PLAIN, 'badge']

/** The drawing "Quarry": a slab (a box), a pool (an ellipse) and a pen (a zone), and a badge, an icon shape, which draws no picture. */
function quarry(style: (id: ID, at: number) => Partial<NodeStyle> = () => ({})): ArchDocument {
  const drawing = createDocument('Quarry')
  const layerId = drawing.layers[0].id
  const shapes = [
    { id: 'slab', kind: 'box' as const },
    { id: 'pool', kind: 'ellipse' as const },
    { id: 'pen', kind: 'zone' as const },
    { id: 'badge', art: 'tiles/planning' },
  ].map((shape, at) => createNode({ ...shape, layerId, x: at * 240, z: 0, label: shape.id, style: style(shape.id, at) }))
  return { ...drawing, nodes: Object.fromEntries(shapes.map((one) => [one.id, one])) }
}

/** The quarry whose three plain shapes wear a picture of the table already, each at a width of its own. */
function quarryWithMoss(): ArchDocument {
  const drawing = quarry((id, at) => (PLAIN.includes(id) ? { picture: 'f1', pictureTile: 20 + at * 15 } : {}))
  return { ...drawing, files: { f1: entry('moss.png', factsOf(pngHead(48, 48))) } }
}

/** The drawing that the hand leaves: the file laid on these shapes on a page with no server, so the entry carries its bytes. */
async function byHand(start: ArchDocument, ids: readonly ID[]): Promise<ArchDocument> {
  useDoc.getState().setDocument(structuredClone(start))
  expect(await shapePictureFromFile(slateFile(), ids, pressedNow())).toBe(true)
  return useDoc.getState().doc
}

beforeEach(() => {
  door.encode.mockReset()
  door.encode.mockImplementation(() => Promise.resolve({ dataUrl: PNG, natural: { width: 40, height: 40 } }))
  useUI.setState({ toasts: [] })
  vi.stubGlobal('fetch', () => Promise.reject(new Error('no server')))
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('a picture by the hand of a person and by an operation', () => {
  it.each([
    ['on shapes with no picture', quarry],
    ['on shapes that wore another picture, each at a width of its own', quarryWithMoss],
  ])('%s: one entry, and the same bytes of the drawing', async (_name, made) => {
    const start = made()
    const hand = await byHand(start, PLAIN)
    const { doc } = applyOps(structuredClone(start), [{ op: 'updateShape', shapes: PLAIN, style: { picture: SLATE_CARD } }])
    expect(doc.files).toEqual(hand.files)
    expect(serializeDocument(doc)).toBe(serializeDocument(hand))
  })

  it('an icon shape among the asked: the hand passes it by, a rule passes it over and counts it, and the bytes are the same', async () => {
    const start = quarry()
    const hand = await byHand(start, ALL)
    const { doc, results } = applyOps(structuredClone(start), [{ op: 'updateWhere', shapes: {}, set: { style: { picture: SLATE_CARD } } }])
    expect(serializeDocument(doc)).toBe(serializeDocument(hand))
    expect(results[0].say).toBe('3 shapes wear the picture "slate.png" (file "f1"), one tile 40 units wide. 1 shape was passed over: it draws no picture.')
  })
})
