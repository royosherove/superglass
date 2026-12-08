import { describe, expect, it } from 'vitest'
import { dataUrl } from '../files/base64'
import { withCarried } from '../files/carry'
import { entry, factsOf } from '../files/table'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { bodyModel } from '../solid/body'
import { buildFragment, parseFragment, planPaste, retargetFragment, serializeFragment } from './fragment'

/** A copied shape that stands by a stored 3D model (src/solid/body.ts): where it lands it is the model, or a plain shape that says so. */

const FORM = new Uint8Array(32 + 18 * 12).fill(7)
const FACTS = factsOf(FORM)
/** A model's entry as a drawing with no server keeps it, its bytes inside; and a picture's, which is no model. */
const tower = entry('tower.stl.solid', FACTS, { data: dataUrl(FACTS.type, FORM), solid: { triangles: 12, box: [0.5, 0.25, 1], plain: true } })
const photo = entry('photo.png', factsOf(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 5])))
const CRATE = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 30" data-height="12"><rect x="2" y="2" width="36" height="26" fill="#ff9a3d" data-role="body"/></svg>'
const SIZE = { width: 80, depth: 160, height: 160 }

function withModel(): ArchDocument {
  const doc = createDocument('From')
  doc.files = { f1: photo, f2: tower }
  doc.nodes.tower = { ...createNode({ id: 'tower', kind: 'art', layerId: doc.groundLayerId, label: 'Tower', x: 300, z: -40, rotation: 90, size: SIZE }), file: 'f2', startPoint: true }
  return doc
}

interface CopiedText {
  nodes: Array<Record<string, unknown>>
  files?: unknown
}

/** The clipboard's text of the copied model, as a case may change it before it is pasted. */
const copied = (): CopiedText => JSON.parse(serializeFragment(buildFragment(withModel(), ['tower'], withModel().groundLayerId)!))

/** What a paste of that text places in `landing`, whose table has taken the files the copy carries, as the paste's own step lays them. */
function pasted(text: CopiedText, landing: ArchDocument) {
  const read = parseFragment(JSON.stringify(text))!
  const there: ArchDocument = { ...landing, files: withCarried(landing.files, read.files) }
  const placed = retargetFragment(read, there, there.groundLayerId)
  return { shape: placed.nodes[0], there, left: planPaste(read, landing, landing.groundLayerId).withoutModel }
}

describe('a copied shape that stands by a stored 3D model', () => {
  it('is the model in the drawing it was copied in: an artwork shape of its size that names the same entry', () => {
    const doc = withModel()
    const { shape, left } = pasted(copied(), doc)
    expect(shape).toMatchObject({ kind: 'art', label: 'Tower', file: 'f2', size: SIZE, rotation: 90 })
    expect(bodyModel(shape, doc.files)).toBe(doc.files?.f2)
    expect(left).toBe(0)
  })

  it('is the model in another drawing: its entry arrives with the bytes inside it, and the copy names the id they have there', () => {
    const { shape, there, left } = pasted(copied(), createDocument('To'))
    expect(shape).toMatchObject({ kind: 'art', label: 'Tower', size: SIZE })
    expect(bodyModel(shape, there.files)).toEqual(tower)
    expect(left).toBe(0)
  })

  it('becomes a plain shape where its file did not come along: its name, its place, its turn and where a run starts stay, and it is counted', () => {
    const landing = createDocument('To')
    const { shape, left } = pasted({ ...copied(), files: undefined }, landing)
    const plain = createNode({ layerId: landing.groundLayerId })
    expect(shape).toMatchObject({ kind: plain.kind, size: plain.size, style: plain.style, label: 'Tower', position: { x: 300, z: -40 }, rotation: 90, startPoint: true })
    expect(shape.file).toBeUndefined()
    expect(left).toBe(1)
  })

  it('keeps its artwork where it has artwork beside a file that did not come along', () => {
    const text = copied()
    text.nodes[0].artSvg = CRATE
    const { shape } = pasted({ ...text, files: undefined }, createDocument('To'))
    expect(shape).toMatchObject({ kind: 'art', label: 'Tower', size: SIZE })
    expect(shape.artSvg).toContain('<svg')
    expect(shape.file).toBeUndefined()
  })

  it('names no file that is not a model where it lands, and is a plain shape then: an artwork shape stands by a model alone', () => {
    const text = copied()
    text.nodes[0].file = 'f1'
    const { shape, there } = pasted({ ...text, files: { f1: photo } }, createDocument('To'))
    expect(Object.values(there.files ?? {})).toEqual([photo])
    expect(shape.kind).toBe(createNode({ layerId: 'any' }).kind)
    expect(shape.file).toBeUndefined()
  })

  it('counts nothing for a picture shape that arrives without its file', () => {
    const text = copied()
    text.nodes[0].kind = 'image'
    const { shape, left } = pasted({ ...text, files: undefined }, createDocument('To'))
    expect(shape).toMatchObject({ kind: 'image', label: 'Tower' })
    expect(left).toBe(0)
  })
})
