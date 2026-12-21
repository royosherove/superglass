import { describe, expect, it } from 'vitest'
import type { ArchDocument } from '../model/types'
import { dataUrl } from './base64'
import { forExport } from './pack'
import { entry, factsOf } from './table'

const WEBP = new Uint8Array([0x52, 0x49, 0x46, 0x46, 24, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20, 5])
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 6, 1, 6])
const files = { dune: entry('dune.webp', factsOf(WEBP)), kelp: entry('kelp.png', factsOf(PNG)) }

const shape = (kind: string, style: object = {}, more: object = {}) => ({ kind, style, ...more })
const drawing = (more: object): ArchDocument => ({ settings: {}, nodes: {}, files, ...more }) as unknown as ArchDocument

/** A store that counts what it is asked: it holds every picture, or none. */
function store(holds: boolean) {
  const asked: string[] = []
  const read = async (id: string): Promise<Uint8Array | null> => {
    asked.push(id)
    if (!holds) return null
    return id === 'dune' ? WEBP : PNG
  }
  return { asked, read }
}

const FORMATS = ['svg', 'png']
/** The picture of the canvas that a file of this format draws, and so asks for: a picture of the stage draws it, an SVG does not yet. */
const CANVAS_ASKED: Record<string, string[]> = { svg: [], png: ['dune'] }

describe('forExport: the bytes of a picture that only the canvas or a fill names', () => {
  it.each(FORMATS)('are asked of the store for a %s only where it draws the canvas picture, and no picture is named as not here', async (format) => {
    const canvas = store(false)
    const ofCanvas = await forExport(drawing({ settings: { backgroundPicture: 'dune' } }), format, canvas.read)
    expect([canvas.asked, ofCanvas.notHere, ofCanvas.withSmall, ofCanvas.doc.files]).toEqual([CANVAS_ASKED[format], [], 0, files])
    const seats = [
      drawing({ nodes: { a: shape('box', { picture: 'kelp' }) } }),
      drawing({ diagrams: { inner: { nodes: { b: shape('zone', { picture: 'kelp' }) } } }, trail: [{ nodes: { c: shape('cylinder', { picture: 'dune' }) } }] }),
    ]
    for (const doc of seats) {
      const { asked, read } = store(false)
      const answer = await forExport(doc, format, read)
      expect([asked, answer.notHere, answer.doc.files]).toEqual([[], [], files])
    }
  })

  it.each(FORMATS)('are asked once for a %s where a picture shape names the picture beside the canvas, and are in hand', async (format) => {
    const { asked, read } = store(true)
    const doc = drawing({ settings: { backgroundPicture: 'dune' }, nodes: { a: shape('image', {}, { file: 'dune' }), b: shape('box', { picture: 'kelp' }) } })
    const answer = await forExport(doc, format, read)
    expect(asked).toEqual(['dune'])
    expect([answer.doc.nodes.a.imageSrc, answer.doc.files?.dune.data, answer.doc.files?.kelp.data, answer.notHere]).toEqual([dataUrl('image/webp', WEBP), dataUrl('image/webp', WEBP), undefined, []])
  })

  it.each(['png', 'jpeg', 'webp', 'mp4', 'webm', 'gif'])('of the canvas are in hand for a %s, a picture of the stage, and those of a fill are not asked', async (format) => {
    const { asked, read } = store(true)
    const answer = await forExport(drawing({ settings: { backgroundPicture: 'dune' }, nodes: { a: shape('box', { picture: 'kelp' }) } }), format, read)
    expect(asked).toEqual(['dune'])
    expect([answer.doc.files?.dune.data, answer.doc.files?.kelp.data, answer.notHere, answer.leftOut]).toEqual([dataUrl('image/webp', WEBP), undefined, [], ''])
  })

  it('are asked as ever for a text that is no format of the table', async () => {
    const { asked, read } = store(true)
    await forExport(drawing({ settings: { backgroundPicture: 'dune' } }), 'tiff', read)
    expect(asked).toEqual(['dune'])
  })
})
