import { describe, expect, it } from 'vitest'
import { SHAPE_FONTS } from '../model/choices'
import { conceptById, CONCEPT_GROUPS, createDocument, createNode, KINDS, layCopiedConcepts } from '../model/defaults'
import type { ShapeKind } from '../model/types'
import { EXTENT, parseDocument } from '../model/validate'
import { wordsAreAll } from '../model/wordsAreAll'
import { readCopiedShape } from './copied'
import { copiedShapeId } from './id'

const LISTS = { kinds: ['box'], groups: ['Agents'], hasGlyph: () => false }
const file = (more: Record<string, unknown> = {}): string => JSON.stringify({ name: 'Crate', hint: 'A box of work.', group: 'Agents', kind: 'box', ...more })

describe('a shape\'s file of a copied pack', () => {
  it('is read as the app reads any shape\'s file', () => {
    expect(readCopiedShape('crate', file({ size: { width: 110, depth: 80, height: 40 }, order: 2 }), LISTS)).toMatchObject({ ok: true, order: 2, shape: { id: 'crate', name: 'Crate', size: { width: 110, depth: 80, height: 40 } } })
    expect(readCopiedShape('crate', '{', LISTS)).toMatchObject({ ok: false })
  })

  it.each([
    [{ size: { width: 0.5 } }, '"size.width" must be a number from 1 to 100,000; it is 0.5.'],
    [{ size: { depth: 100_000.5 } }, '"size.depth" must be a number from 1 to 100,000; it is 100000.5.'],
    [{ size: { height: 1e308 } }, '"size.height" must be a number from 0 to 100,000; it is 1e+308.'],
    [{ order: 100_001 }, '"order" must be a number from 0 to 100,000; it is 100001.'],
  ])('is left where a side or its order is past what a drawing holds a shape to: %j', (more, says) => {
    expect(readCopiedShape('crate', file(more), LISTS)).toEqual({ ok: false, faults: [says] })
  })

  it('takes the least and the most the validator keeps of a shape in a drawing, and the validator keeps what it takes', () => {
    expect(readCopiedShape('crate', file({ size: { width: EXTENT + 1 } }), LISTS)).toMatchObject({ ok: false })
    for (const size of [{ width: 1, depth: 1, height: 5e-324 }, { width: EXTENT, depth: EXTENT, height: EXTENT }]) {
      expect(readCopiedShape('crate', file({ size }), LISTS)).toMatchObject({ ok: true, shape: { size } })
      const doc = createDocument()
      const node = createNode({ layerId: doc.groundLayerId, kind: 'box', size })
      doc.nodes[node.id] = node
      const read = parseDocument(JSON.parse(JSON.stringify(doc)))
      expect(read.doc.nodes[node.id].size).toEqual(size)
      expect(read.warnings).toEqual([])
    }
  })
})

describe('the font that a shape\'s file of a copied pack says', () => {
  const OUTLINES = { kinds: Object.keys(KINDS) as ShapeKind[], groups: CONCEPT_GROUPS, hasGlyph: () => false }
  const tally = (more: Record<string, unknown> = {}): string => JSON.stringify({ name: 'Tally sheet', hint: 'Figures in columns, one under the other', group: CONCEPT_GROUPS[0], kind: 'text', ...more })
  const read = (more: Record<string, unknown>) => readCopiedShape('tally-sheet', tally(more), OUTLINES)

  it('comes with a new shape of the pack\'s text, and the drawing keeps the word when it is read again', () => {
    const file = read({ style: { font: 'mono' } })
    if (!file.ok) throw new Error(`The file was refused: ${file.faults.join(' ')}`)
    expect(file.left).toEqual([])
    const id = copiedShapeId('inkwell', 'tally-sheet') ?? ''
    layCopiedConcepts([{ ...file.shape, id }])
    try {
      const doc = createDocument()
      const node = createNode({ layerId: doc.groundLayerId, concept: id })
      expect(node).toMatchObject({ kind: 'text', concept: id, style: { font: 'mono' } })
      doc.nodes[node.id] = node
      const again = parseDocument(JSON.parse(JSON.stringify(doc)))
      expect(again.doc.nodes[node.id].style.font).toBe('mono')
      expect(again.warnings).toEqual([])
    } finally {
      layCopiedConcepts([])
    }
  })

  it('is taken on the outlines on which the app draws a font, and left with one sentence on every other', () => {
    for (const kind of OUTLINES.kinds) {
      const file = read({ kind, style: { font: 'mono' } })
      expect(file.ok && file.shape.style?.font === 'mono', kind).toBe(wordsAreAll({ kind }))
      expect(file.ok && file.left, kind).toHaveLength(wordsAreAll({ kind }) ? 0 : 1)
    }
  })

  it('is each font that a shape of a drawing can have, and the sentence of any other word names them all', () => {
    for (const font of SHAPE_FONTS) expect(read({ style: { font } }), font).toMatchObject({ ok: true, shape: { style: { font } } })
    expect(read({ style: { font: 'slab' } })).toEqual({ ok: false, faults: [`"style.font" must be ${SHAPE_FONTS.map((font) => `"${font}"`).join(' or ')}; it is "slab".`] })
  })
})

describe('a shape of a copied pack that bears the name of a shape of the app', () => {
  it('is drawn as its own file says, under its own id, and the shape of the app stands beside it', () => {
    const lists = { kinds: Object.keys(KINDS) as ShapeKind[], groups: CONCEPT_GROUPS, hasGlyph: () => false }
    const own = readCopiedShape('azure-firewall', JSON.stringify({ name: 'Azure Firewall', hint: 'The firewall as the harbour team draws it', group: 'Agents', kind: 'box' }), lists)
    if (!own.ok) throw new Error(`The file was refused: ${own.faults.join(' ')}`)
    const id = copiedShapeId('harbour', 'azure-firewall') ?? ''
    layCopiedConcepts([{ ...own.shape, id }])
    try {
      const doc = createDocument()
      const node = createNode({ layerId: doc.groundLayerId, concept: id })
      expect(node).toMatchObject({ kind: 'box', concept: id })
      doc.nodes[node.id] = node
      const again = parseDocument(JSON.parse(JSON.stringify(doc)))
      expect([again.doc.nodes[node.id].concept, again.doc.nodes[node.id].kind, again.warnings]).toEqual([id, 'box', []])
      expect([conceptById(id)?.group, conceptById('azure-firewall')?.group]).toEqual(['Agents', 'Access and safety'])
    } finally {
      layCopiedConcepts([])
    }
  })

  it('is drawn as its own file says where it bears the name of a service of Google Cloud that the app has a shape for', () => {
    const lists = { kinds: Object.keys(KINDS) as ShapeKind[], groups: CONCEPT_GROUPS, hasGlyph: () => false }
    const own = readCopiedShape('spanner', JSON.stringify({ name: 'Google Cloud Spanner', hint: 'The ledger database as the harbour team draws it', group: 'Tools', kind: 'hexagon' }), lists)
    if (!own.ok) throw new Error(`The file was refused: ${own.faults.join(' ')}`)
    const id = copiedShapeId('harbour', 'spanner') ?? ''
    layCopiedConcepts([{ ...own.shape, id }])
    try {
      const doc = createDocument()
      const node = createNode({ layerId: doc.groundLayerId, concept: id })
      expect(node).toMatchObject({ kind: 'hexagon', concept: id })
      doc.nodes[node.id] = node
      const again = parseDocument(JSON.parse(JSON.stringify(doc)))
      expect([again.doc.nodes[node.id].concept, again.doc.nodes[node.id].kind, again.warnings]).toEqual([id, 'hexagon', []])
      expect([conceptById(id)?.group, conceptById('gcp-spanner')?.group]).toEqual(['Tools', 'Architecture'])
    } finally {
      layCopiedConcepts([])
    }
  })

  it('is drawn as its own file says where it bears the name of a service of Azure that the app has a shape for since', () => {
    const lists = { kinds: Object.keys(KINDS) as ShapeKind[], groups: CONCEPT_GROUPS, hasGlyph: () => false }
    const own = readCopiedShape('watch', JSON.stringify({ name: 'Azure Monitor', hint: 'The monitor as the harbour team draws it', group: 'Agents', kind: 'diamond' }), lists)
    if (!own.ok) throw new Error(`The file was refused: ${own.faults.join(' ')}`)
    const id = copiedShapeId('harbour', 'watch') ?? ''
    layCopiedConcepts([{ ...own.shape, id }])
    try {
      const doc = createDocument()
      const node = createNode({ layerId: doc.groundLayerId, concept: id })
      expect(node).toMatchObject({ kind: 'diamond', concept: id })
      doc.nodes[node.id] = node
      const again = parseDocument(JSON.parse(JSON.stringify(doc)))
      expect([again.doc.nodes[node.id].concept, again.doc.nodes[node.id].kind, again.warnings]).toEqual([id, 'diamond', []])
      expect([conceptById(id)?.group, conceptById('azure-monitor')?.group]).toEqual(['Agents', 'CI/CD'])
    } finally {
      layCopiedConcepts([])
    }
  })

  it('is drawn as its own file says where it bears the name of a service of Google Cloud that the app has a shape for since its third set', () => {
    const lists = { kinds: Object.keys(KINDS) as ShapeKind[], groups: CONCEPT_GROUPS, hasGlyph: () => false }
    const own = readCopiedShape('steps', JSON.stringify({ name: 'Google Cloud Workflows', hint: 'The steps of a landing as the harbour team draws them', group: 'Tools', kind: 'hexagon' }), lists)
    if (!own.ok) throw new Error(`The file was refused: ${own.faults.join(' ')}`)
    const id = copiedShapeId('harbour', 'steps') ?? ''
    layCopiedConcepts([{ ...own.shape, id }])
    try {
      const doc = createDocument()
      const node = createNode({ layerId: doc.groundLayerId, concept: id })
      expect(node).toMatchObject({ kind: 'hexagon', concept: id })
      doc.nodes[node.id] = node
      const again = parseDocument(JSON.parse(JSON.stringify(doc)))
      expect([again.doc.nodes[node.id].concept, again.doc.nodes[node.id].kind, again.warnings]).toEqual([id, 'hexagon', []])
      expect([conceptById(id)?.group, conceptById('gcp-workflows')?.group]).toEqual(['Tools', 'Workflows'])
    } finally {
      layCopiedConcepts([])
    }
  })
})
