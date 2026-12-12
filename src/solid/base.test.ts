import { describe, expect, it } from 'vitest'
import { nodeFootprint } from '../geometry/outline'
import { nodeOutlines } from '../geometry/shapes3d'
import { createDocument, createNode } from '../model/defaults'
import { nodeStandingHeight } from '../model/geometry'
import type { NodeItem } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { bodyParts } from './body'
import { BICYCLE, LEGO_PERSON } from './testing/figures'
import { partsOf } from './testing/partsOf'

const ARTWORK = '<svg viewBox="0 0 40 40"><rect x="4" y="4" width="32" height="32" fill="#336699"/></svg>'

function figure(parts: unknown, more: Partial<Parameters<typeof createNode>[0]> = {}): NodeItem {
  return createNode({ layerId: 'l', parts: partsOf(parts), ...more })
}

describe('a shape of parts is an art shape on its base', () => {
  it('is made of kind art, named as its parts say, with the base as its size', () => {
    expect(figure(LEGO_PERSON)).toMatchObject({ kind: 'art', label: 'Lego person', size: { width: 120, depth: 147, height: 147 } })
    expect(figure(BICYCLE)).toMatchObject({ kind: 'art', label: 'Bicycle', size: { width: 120, depth: 66, height: 66 } })
  })

  it('keeps the name it was given, and the size it was asked for where the figure fills it evenly', () => {
    expect(figure(LEGO_PERSON, { label: 'Courier', size: { width: 60, depth: 60, height: 60 } })).toMatchObject({
      label: 'Courier',
      size: { width: 49, depth: 60, height: 60 },
    })
  })

  it('lets parts win over artwork: the shape carries no artwork beside them', () => {
    const node = createNode({ layerId: 'l', parts: partsOf(LEGO_PERSON), artSvg: ARTWORK, art: 'classic/person' })
    expect(node).not.toHaveProperty('artSvg')
    expect(node).not.toHaveProperty('art')
    expect(bodyParts(node)).toEqual(partsOf(LEGO_PERSON))
  })

  // The stage, the router in the page and the router in Node read ONE outline: the plain block of the shape's
  // size, which the tree gives an art shape that has no artwork. No hull is reckoned or kept.
  it.each([
    ['the lego person', LEGO_PERSON],
    ['the bicycle', BICYCLE],
  ])('meets a connector, a press and the selection at the rectangle of its base: %s', (_name, parts) => {
    const node = figure(parts)
    const { width, depth, height } = node.size
    const corners = (points: ReadonlyArray<{ x: number; z: number }>) => [
      Math.min(...points.map((p) => p.x)),
      Math.max(...points.map((p) => p.x)),
      Math.min(...points.map((p) => p.z)),
      Math.max(...points.map((p) => p.z)),
    ]
    const base = [-width / 2, width / 2, -depth / 2, depth / 2]
    expect(corners(nodeFootprint(node))).toEqual(base)
    for (const outline of nodeOutlines(node)) expect(corners(outline)).toEqual(base)
    expect(nodeStandingHeight(node)).toBe(height)
  })
})

describe('is this shape\'s body a figure of parts', () => {
  it('answers the parts of an art shape that has them, and nothing for artwork or a plain shape', () => {
    expect(bodyParts(figure(LEGO_PERSON))).toEqual(partsOf(LEGO_PERSON))
    expect(bodyParts(createNode({ layerId: 'l', artSvg: ARTWORK }))).toBeNull()
    expect(bodyParts(createNode({ layerId: 'l', kind: 'box' }))).toBeNull()
  })

  it('answers nothing for a shape of another kind that carries parts: every branch on parts is inside kind art', () => {
    expect(bodyParts({ kind: 'box', parts: partsOf(LEGO_PERSON) })).toBeNull()
  })
})

describe('a document with a shape of parts', () => {
  function read(shape: Record<string, unknown>) {
    const doc = createDocument('Parts')
    const raw = JSON.parse(serializeDocument(doc))
    raw.nodes.n1 = { id: 'n1', layerId: doc.layers[0].id, label: 'Figure', position: { x: 0, z: 0 }, lift: 0, rotation: 0, ...shape }
    const { doc: read, warnings } = parseDocument(raw)
    return { node: read.nodes.n1, warnings: warnings.filter((warning) => warning.includes('n1')), text: serializeDocument(read) }
  }

  it('reads a shape that names no kind as an art shape of its parts, on its base, with no word against its parts', () => {
    const { node, warnings } = read({ parts: LEGO_PERSON })
    expect(warnings.join(' ')).not.toContain('parts')
    expect(node).toMatchObject({ kind: 'art', size: { width: 120, depth: 147, height: 147 }, parts: partsOf(LEGO_PERSON) })
  })

  it('keeps the size the document has', () => {
    const size = { width: 200, depth: 245, height: 245 }
    expect(read({ kind: 'art', parts: BICYCLE, size }).node.size).toEqual(size)
  })

  it('writes the parts the one way the app writes them: what was read reads back as itself', () => {
    const first = read({ kind: 'art', parts: BICYCLE })
    expect(serializeDocument(parseDocument(JSON.parse(first.text)).doc)).toBe(first.text)
  })

  it('drops artwork beside readable parts, saying so', () => {
    const { node, warnings } = read({ kind: 'art', parts: LEGO_PERSON, artSvg: ARTWORK })
    expect(node).not.toHaveProperty('artSvg')
    expect(warnings.filter((warning) => warning.includes('"artSvg" is not drawn beside "parts"; ignored.'))).toHaveLength(1)
  })

  it('drops parts that cannot be read with one warning that says the first thing wrong, and the shape falls as artwork without artwork does', () => {
    const wrong = { superglass: 'shape/1', parts: [{ is: 'cylinder', at: [0, 0, 0], size: [1, 2, 3] }, { is: 'gear' }] }
    const { node, warnings } = read({ kind: 'art', parts: wrong })
    expect(node).not.toHaveProperty('parts')
    expect(node.kind).toBe('roundedBox')
    expect(warnings.filter((warning) => warning.includes('"parts"'))).toHaveLength(1)
    expect(warnings.join(' ')).toContain('"parts" cannot be used: part 1: a cylinder\'s size is [across, height]. Ignored.')
  })

  it('drops parts from a shape of another kind', () => {
    const { node, warnings } = read({ kind: 'box', parts: LEGO_PERSON })
    expect(node).not.toHaveProperty('parts')
    expect(node.kind).toBe('box')
    expect(warnings.join(' ')).toContain('"parts" is for artwork shapes, and this is not one; ignored.')
  })

  it('writes a document with no parts as it was written before: no shape gains the field', () => {
    const doc = createDocument('Plain')
    doc.nodes.n1 = createNode({ layerId: doc.layers[0].id, kind: 'box', id: 'n1' })
    expect(serializeDocument(doc)).not.toContain('"parts"')
  })
})
