import { describe, expect, it } from 'vitest'
import type { ArchDocument } from '../model/types'
import { FORMAT_TABLE, forExport } from './pack'
import { entry, factsOf } from './table'
import { fileWords } from './words'

const SENTENCE = 'A picture that fills the canvas or a shape is not in this file: the colour under it is drawn instead.'

const GIF = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 3, 0, 2, 0, 0])
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0])
const PDF = new TextEncoder().encode('%PDF-1.4 a list of parts')
const files = { moss: entry('moss.gif', factsOf(GIF)), slate: entry('slate.jpg', factsOf(JPEG)), parts: entry('parts.pdf', factsOf(PDF)) }

const shape = (kind: string, style: object = {}, more: object = {}) => ({ kind, style, ...more })
const drawing = (more: object): ArchDocument => ({ settings: {}, nodes: {}, files, ...more }) as unknown as ArchDocument
const nowhere = async () => null

const SAYING = ['svg', 'pdf', 'pptx', 'glb']
const OF_THE_STAGE = ['png', 'jpeg', 'webp', 'mp4', 'webm', 'gif']
const AS_IT_IS = ['json', 'md', 'yaml']

const canvasAlone = drawing({ settings: { backgroundPicture: 'moss' } })
const leftOut = async (doc: ArchDocument, format: string) => (await forExport(doc, format, nowhere)).leftOut

describe('forExport: a picture that fills the canvas or a shape, in a file that leaves it out', () => {
  it('holds the sentence to the letter', () => {
    expect(fileWords.fillLeftOut).toBe(SENTENCE)
  })

  it.each(SAYING)('says the sentence for the %s of a drawing with a picture of the canvas', async (format) => {
    expect(await leftOut(canvasAlone, format)).toBe(SENTENCE)
  })

  it('says nothing of a drawing with no picture set, in any format', async () => {
    const plain = drawing({ nodes: { a: shape('box'), b: shape('image', {}, { file: 'slate' }) } })
    for (const format of Object.keys(FORMAT_TABLE)) expect(await leftOut(plain, format)).toBe('')
  })

  it('says nothing for a file that is written as it is, and hands that document back itself', async () => {
    for (const format of AS_IT_IS) {
      const answer = await forExport(canvasAlone, format, nowhere)
      expect([answer.leftOut, answer.doc === canvasAlone]).toEqual(['', true])
    }
  })

  it.each(OF_THE_STAGE)('says nothing of a fill of a shape for a %s, a picture of the stage, and nothing of a canvas picture that is in hand', async (format) => {
    expect(await leftOut(drawing({ nodes: { a: shape('box', { picture: 'slate' }) } }), format)).toBe('')
    expect((await forExport(canvasAlone, format, async () => GIF)).leftOut).toBe('')
  })

  it.each(OF_THE_STAGE)('says of a canvas picture that is not here what is true of it for a %s: not that a small picture was used, nor that a shape lacks it', async (format) => {
    const withSmall = drawing({ settings: { backgroundPicture: 'moss' }, files: { moss: { ...files.moss, preview: 'data:image/png;base64,c21hbGw=' } } })
    for (const doc of [canvasAlone, withSmall]) {
      const answer = await forExport(doc, format, nowhere)
      expect([answer.notHere, answer.withSmall, answer.leftOut]).toEqual([[], 0, fileWords.canvasNotDrawn('moss.gif', 'not-here')])
    }
  })

  it('names a picture that a picture shape shows beside the canvas as ever, and says the canvas too', async () => {
    const answer = await forExport(drawing({ settings: { backgroundPicture: 'moss' }, nodes: { a: shape('image', {}, { file: 'moss' }) } }), 'png', nowhere)
    expect([answer.notHere, answer.leftOut]).toEqual([['moss.gif'], fileWords.canvasNotDrawn('moss.gif', 'not-here')])
  })

  it('says the sentence once for the canvas and three shapes, wherever the shapes stand', async () => {
    const worn = { picture: 'slate', pictureTile: 60 }
    const doc = drawing({
      settings: { backgroundPicture: 'moss' },
      nodes: { a: shape('box', worn) },
      diagrams: { inner: { nodes: { b: shape('zone', worn) } } },
      trail: [{ nodes: { c: shape('hexagon', { picture: 'moss' }) } }],
    })
    expect(await leftOut(doc, 'pptx')).toBe(SENTENCE)
  })

  it('says the sentence for one shape alone, and for one zone of an inner diagram', async () => {
    expect(await leftOut(drawing({ nodes: { a: shape('ellipse', { picture: 'slate' }) } }), 'glb')).toBe(SENTENCE)
    expect(await leftOut(drawing({ diagrams: { inner: { nodes: { b: shape('zone', { picture: 'slate' }) } } } }), 'svg')).toBe(SENTENCE)
  })

  it.each(['art', 'cylinder', 'image'])('counts a shape of the kind %s, which keeps the word and wears no picture, for nothing', async (kind) => {
    expect(await leftOut(drawing({ nodes: { a: shape(kind, { picture: 'slate' }) } }), 'svg')).toBe('')
  })

  it('counts a word that names no picture of the table for nothing', async () => {
    expect(await leftOut(drawing({ settings: { backgroundPicture: 'parts' }, nodes: { a: shape('box', { picture: 'gone' }) } }), 'pdf')).toBe('')
  })
})

describe('the table of formats', () => {
  it('has a line for each of the thirteen formats', () => {
    expect(Object.keys(FORMAT_TABLE).sort()).toEqual([...AS_IT_IS, ...SAYING, ...OF_THE_STAGE].sort())
  })

  it('answers a text that is no format as a file that draws its pictures and says nothing of a fill', async () => {
    const doc = drawing({ settings: { backgroundPicture: 'moss' }, nodes: { a: shape('image', {}, { file: 'slate' }) } })
    const answer = await forExport(doc, 'tiff', async (id) => (id === 'slate' ? JPEG : null))
    expect([answer.leftOut, answer.notDrawn, typeof answer.doc.nodes.a.imageSrc]).toEqual(['', '', 'string'])
  })
})
