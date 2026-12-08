import { describe, expect, it } from 'vitest'
import type { ArchDocument } from '../model/types'
import { dataUrl } from './base64'
import { forExport, withPictures } from './pack'
import { entry, factsOf } from './table'

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 7, 7, 7])
const PREVIEW = 'data:image/png;base64,iVBORw0KGgoAAAA='
const PDF = new TextEncoder().encode('%PDF-1.7 spec')

const shape = (kind: string, more: object = {}) => ({ kind, style: {}, ...more })
const doc = (more: object): ArchDocument => ({ settings: {}, nodes: {}, ...more }) as unknown as ArchDocument
const stored = { f1: entry('photo.png', factsOf(PNG), { preview: PREVIEW }), f2: entry('spec.pdf', factsOf(PDF)) }
const here = async (id: string) => (id === 'f1' ? PNG : null)
const nowhere = async () => null

describe('withPictures: every export gets its pictures in hand', () => {
  it('gives a picture shape the bytes of the picture it names, as a data URL, and the entry its bytes', async () => {
    const before = doc({ files: stored, nodes: { a: shape('image', { file: 'f1' }) } })
    const { doc: copy, notHere } = await withPictures(before, here)
    expect(copy.nodes.a.imageSrc).toBe(dataUrl('image/png', PNG))
    expect(copy.files?.f1.data).toBe(dataUrl('image/png', PNG))
    expect(notHere).toEqual([])
  })

  it('reaches the shapes of a diagram inside a shape and of the diagrams under an open one', async () => {
    const before = doc({ files: stored, diagrams: { g: { nodes: { b: shape('image', { file: 'f1' }) } } }, trail: [{ nodes: { c: shape('image', { file: 'f1' }) } }] })
    const { doc: copy } = await withPictures(before, here)
    expect([copy.diagrams?.g.nodes.b.imageSrc, copy.trail?.[0].nodes.c.imageSrc]).toEqual([dataUrl('image/png', PNG), dataUrl('image/png', PNG)])
  })

  it('leaves the document it was given exactly as it was', async () => {
    const before = doc({ files: stored, nodes: { a: shape('image', { file: 'f1' }) } })
    const text = JSON.stringify(before)
    await withPictures(before, here)
    expect(JSON.stringify(before)).toBe(text)
  })

  it('uses the small picture of a picture that is not here, and names it', async () => {
    const before = doc({ files: stored, nodes: { a: shape('image', { file: 'f1' }) } })
    const { doc: copy, notHere, withSmall } = await withPictures(before, nowhere)
    expect(copy.nodes.a.imageSrc).toBe(PREVIEW)
    expect(copy.files?.f1.data).toBeUndefined()
    expect([notHere, withSmall]).toEqual([['photo.png'], 1])
  })

  it('counts no small picture where the picture that is not here has none', async () => {
    const bare = { f1: entry('photo.png', factsOf(PNG)) }
    const { doc: copy, notHere, withSmall } = await withPictures(doc({ files: bare, nodes: { a: shape('image', { file: 'f1' }) } }), nowhere)
    expect(copy.nodes.a.imageSrc).toBeUndefined()
    expect([notHere, withSmall]).toEqual([['photo.png'], 0])
  })

  it('reads no bytes that are inside the entry already', async () => {
    const inside = { f1: entry('photo.png', factsOf(PNG), { data: dataUrl('image/png', PNG) }) }
    const asked: string[] = []
    const { doc: copy } = await withPictures(doc({ files: inside, nodes: { a: shape('image', { file: 'f1' }) } }), async (id) => (asked.push(id), null))
    expect(copy.nodes.a.imageSrc).toBe(dataUrl('image/png', PNG))
    expect(asked).toEqual([])
  })

  it('keeps a shape’s own picture, and gives none to a file that is no picture', async () => {
    const own = 'data:image/png;base64,iVBORw0KGgo='
    const before = doc({ files: stored, nodes: { a: shape('image', { file: 'f1', imageSrc: own }), b: shape('image', { file: 'f2' }) } })
    const { doc: copy } = await withPictures(before, here)
    expect([copy.nodes.a.imageSrc, copy.nodes.b.imageSrc]).toEqual([own, undefined])
  })

  it('answers a document that uses no stored picture as it is, the same object', async () => {
    const plain = doc({ nodes: { a: shape('box') } })
    const unused = doc({ files: stored, nodes: { a: shape('box') } })
    expect((await withPictures(plain, here)).doc).toBe(plain)
    expect((await withPictures(unused, here)).doc).toBe(unused)
  })
})

describe('forExport: which exports get the copy', () => {
  const before = doc({ files: stored, nodes: { a: shape('image', { file: 'f1' }) } })

  it('hands JSON and Markdown the document as it is, and reads nothing', async () => {
    const asked: string[] = []
    const read = async (id: string) => (asked.push(id), PNG)
    expect((await forExport(before, 'json', read)).doc).toBe(before)
    expect((await forExport(before, 'md', read)).doc).toBe(before)
    expect(asked).toEqual([])
  })

  it('hands every other format the copy with its pictures in hand', async () => {
    expect((await forExport(before, 'svg', here)).doc.nodes.a.imageSrc).toBe(dataUrl('image/png', PNG))
  })
})
