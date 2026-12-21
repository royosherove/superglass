import { describe, expect, it } from 'vitest'
import { dataUrl } from '../src/files/base64'
import { FORMAT_TABLE } from '../src/files/pack'
import { entry, factsOf } from '../src/files/table'
import type { ArchDocument } from '../src/model/types'
import { withStoredPictures } from './files'
import { EXPORT_FORMATS } from './render'

const SENTENCE = 'A picture that fills the canvas or a shape is not in this file: the colour under it is drawn instead.'
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 4, 2, 4])
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 9])
const files = { reed: entry('reed.png', factsOf(PNG), { data: dataUrl('image/png', PNG) }), away: entry('away.jpg', factsOf(JPEG)) }
const drawing = (more: object): ArchDocument => ({ settings: {}, nodes: {}, files, ...more }) as unknown as ArchDocument

describe('withStoredPictures: a picture that fills the canvas or a shape, in a file that leaves it out', () => {
  it('is told with the export, in the one sentence', async () => {
    const { told } = await withStoredPictures(drawing({ nodes: { a: { kind: 'box', style: { picture: 'reed' } } } }), undefined, 'glb')
    expect(told).toEqual({ said: SENTENCE })
  })

  it('is told after the sentence of a file that is not here', async () => {
    const doc = drawing({ settings: { backgroundPicture: 'reed' }, nodes: { a: { kind: 'image', style: {}, file: 'away' } } })
    const { told } = await withStoredPictures(doc, undefined, 'svg')
    expect(told).toEqual({ said: `1 file is not here: "away.jpg". Its shape is drawn without a picture. ${SENTENCE}` })
  })

  it('is not told where no picture is set, nor for a picture of the stage, which draws the canvas picture of the bytes in hand', async () => {
    expect((await withStoredPictures(drawing({ nodes: { a: { kind: 'box', style: {} } } }), undefined, 'svg')).told).toEqual({})
    const { doc, told } = await withStoredPictures(drawing({ settings: { backgroundPicture: 'reed' } }), undefined, 'png')
    expect([told, doc.files?.reed.data]).toEqual([{}, dataUrl('image/png', PNG)])
  })

  it('is told in a sentence of its own where a picture of the stage draws the canvas picture and its file is not here', async () => {
    const { told } = await withStoredPictures(drawing({ settings: { backgroundPicture: 'away' } }), undefined, 'png')
    expect(told).toEqual({ said: 'The canvas picture "away.jpg" is not drawn: its file is not here. The canvas keeps its colour.' })
  })
})

describe('the formats that the server exports', () => {
  it('have each a line in the table of formats', () => {
    expect(Object.keys(EXPORT_FORMATS).filter((format) => !Object.hasOwn(FORMAT_TABLE, format))).toEqual([])
  })
})
