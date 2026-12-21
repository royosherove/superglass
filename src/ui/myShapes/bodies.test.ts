import { describe, expect, it } from 'vitest'
import type { DocFile } from '../../files/table'
import { createNode } from '../../model/defaults'
import type { ArchDocument, NodeItem } from '../../model/types'
import { readParts } from '../../solid/parts'
import { modelOf, ownShapeOf, ownShapesIn, sameBody } from './bodies'
import { BRACKET, BRACKET_FORM } from './keptModelTestkit'

const ART = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect x="10" y="10" width="80" height="80" fill="#2f9e44" data-role="body"/></svg>'
const read = readParts({ superglass: 'shape/1', name: 'Post', parts: [{ is: 'box', at: [0, 10, 0], size: [10, 20, 10], colour: '#d01c1f' }] })
if (!read.ok) throw new Error(read.problems.join(' '))

const drawing = createNode({ layerId: 'l', artSvg: ART, label: 'House' })
const figure = createNode({ layerId: 'l', parts: read.parts })
const picture = createNode({ layerId: 'l', kind: 'image', imageSrc: 'data:image/png;base64,AAAA', label: 'Logo' })
const box = createNode({ layerId: 'l', kind: 'box', label: 'Plain' })
const docOf = (...nodes: NodeItem[]) => ({ nodes: Object.fromEntries(nodes.map((node, index) => [`n${index}`, { ...node, id: `n${index}` }])) }) as unknown as ArchDocument

describe('a shape of one\'s own', () => {
  it('is a drawing, a figure of parts or a picture kept inside its shape, with its name, its size and its fill', () => {
    expect(ownShapeOf(drawing, undefined)).toMatchObject({ name: 'House', body: { artSvg: drawing.artSvg }, size: drawing.size, fill: drawing.style.fill })
    expect(ownShapeOf(figure, undefined)).toMatchObject({ name: 'Post', body: { parts: read.parts } })
    expect(ownShapeOf(picture, undefined)).toMatchObject({ name: 'Logo', body: { imageSrc: 'data:image/png;base64,AAAA' } })
  })

  it('is no shape that the catalogue draws', () => {
    expect(ownShapeOf(box, undefined)).toBeNull()
    expect(ownShapeOf(createNode({ layerId: 'l', kind: 'image' }), undefined)).toBeNull()
  })

  it('is listed once for a diagram, however many shapes have its body, in the order they were added', () => {
    const again = { ...drawing, label: 'House 2' }
    expect(ownShapesIn(docOf(box, drawing, figure, again, picture)).map((shape) => shape.name)).toEqual(['House', 'Post', 'Logo'])
    expect(sameBody(ownShapeOf(drawing, undefined)!, ownShapeOf(again, undefined)!)).toBe(true)
    expect(sameBody(ownShapeOf(drawing, undefined)!, ownShapeOf(picture, undefined)!)).toBe(false)
  })
})

describe('a shape that names a file of the drawing\'s store', () => {
  const card: DocFile = { name: 'bell-icon.png', type: 'image/png', bytes: 120, hash: 'ab'.repeat(32), preview: 'data:image/png;base64,AAAA' }
  const stored: NodeItem = { ...createNode({ layerId: 'l', kind: 'image', label: 'Bell icon' }), file: 'f1' }

  it('is a shape of one\'s own by its file\'s card: a stored picture or a file shape, where no picture is inside it', () => {
    expect(ownShapeOf(stored, { f1: card })).toMatchObject({ name: 'Bell icon', body: { file: card }, size: stored.size })
  })

  it('is none where the drawing has no such file', () => {
    expect(ownShapeOf(stored, {})).toBeNull()
    expect(ownShapeOf(stored, undefined)).toBeNull()
  })

  it('is listed once for a diagram, by the file\'s hash', () => {
    const doc = { ...docOf(box, stored, { ...stored, label: 'Bell again' }), files: { f1: card } }
    expect(ownShapesIn(doc).map((shape) => shape.name)).toEqual(['Bell icon'])
  })
})

describe('a shape that stands by a stored 3D model', () => {
  const stands: NodeItem = { ...createNode({ layerId: 'l', kind: 'art', label: 'Bracket', size: BRACKET.size, style: { fill: BRACKET.fill } }), file: 'f1' }
  const files = { f1: BRACKET_FORM }

  it('is a shape of one\'s own by the card of its model with its solid, its name, its size and its fill', () => {
    const own = ownShapeOf(stands, files)
    expect(own).toEqual(BRACKET)
    expect(modelOf(own!.body)).toEqual(BRACKET_FORM)
  })

  it('is another shape than an image shape on the same entry, whose card is a file\'s and says no solid: 2 tiles', () => {
    const { solid: _solid, ...card } = BRACKET_FORM
    const held: NodeItem = { ...createNode({ layerId: 'l', kind: 'image', label: 'Bracket file' }), file: 'f1' }
    const asFile = ownShapeOf(held, files)!
    expect(asFile.body).toEqual({ file: card })
    expect(modelOf(asFile.body)).toBeNull()
    expect(sameBody(asFile, ownShapeOf(stands, files)!)).toBe(false)
    expect(ownShapesIn({ ...docOf(stands, held), files }).map((shape) => shape.name)).toEqual(['Bracket', 'Bracket file'])
  })

  it('is the model where the shape bears artwork too, and its parts where it has them', () => {
    expect(ownShapeOf({ ...stands, artSvg: ART }, files)?.body).toEqual({ file: BRACKET_FORM })
    expect(ownShapeOf({ ...figure, file: 'f1' }, files)?.body).toEqual({ parts: read.parts })
  })

  it('is none where the artwork shape\'s file names no entry, or an entry that says no solid', () => {
    expect(ownShapeOf(stands, {})).toBeNull()
    expect(ownShapeOf(stands, { f1: { name: 'notes.pdf', type: 'application/pdf', bytes: 9, hash: 'ab'.repeat(32) } })).toBeNull()
  })

  it('is listed once for a diagram where 2 shapes stand by the one model', () => {
    expect(ownShapesIn({ ...docOf(stands, { ...stands, label: 'Bracket again' }), files }).map((shape) => shape.name)).toEqual(['Bracket'])
  })
})
