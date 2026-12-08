import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import type { ArchDocument, ID, NodeItem, SubDiagram } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'

/**
 * The shape inside that an end of a connector says (`EdgeEnd.inside`), as a file holds it: kept where it names a
 * shape of the diagram that the end's shape opens, left out with one sentence where it does not.
 *
 * Source, W and After in the main diagram; W opens "g" (First, Mid, Last); "arrives" goes in at Mid and
 * "leaves" comes out of Last.
 */
function drawing(): ArchDocument {
  const doc = createDocument('Ways')
  const put = (id: ID, x: number, layerId = doc.groundLayerId): NodeItem => createNode({ id, concept: 'step', label: id, layerId, x, z: 0, theme: 'classic' })
  doc.nodes = { source: put('source', -300), w: put('w', 0), after: put('after', 300) }
  doc.nodes.w.explodesTo = 'g'
  doc.edges.arrives = createEdge({ id: 'arrives', source: 'source', target: 'w' })
  doc.edges.arrives.target = { nodeId: 'w', side: 'w', offset: 0.5, inside: 'mid' }
  doc.edges.leaves = createEdge({ id: 'leaves', source: 'w', target: 'after' })
  doc.edges.leaves.source.inside = 'last'
  const inner: SubDiagram = {
    id: 'g',
    name: 'Inside W',
    layers: [createLayer('Layer 1', 0, 'gl')],
    groundLayerId: 'gl',
    nodes: { first: put('first', 0, 'gl'), mid: put('mid', 300, 'gl'), last: put('last', 600, 'gl') },
    edges: {},
    views: [],
  }
  doc.diagrams = { g: inner }
  return doc
}

/** The file of a document, as an object a test can write into by hand. */
const file = (doc: ArchDocument): { edges: Record<string, { source: Record<string, unknown>; target: Record<string, unknown> }>; nodes: Record<string, Record<string, unknown>>; diagrams: Record<string, { nodes: Record<string, unknown>; edges: Record<string, unknown> }> } =>
  JSON.parse(serializeDocument(doc))

describe('a file with ways said', () => {
  it('is written and read with no repair, and written again as the same text', () => {
    const doc = drawing()
    const text = serializeDocument(doc)
    const read = parseDocument(text)
    expect(read.warnings).toEqual([])
    expect(read.repairs).toBe(0)
    expect(read.doc).toEqual(doc)
    expect(read.doc.edges.arrives.target).toEqual({ nodeId: 'w', side: 'w', offset: 0.5, inside: 'mid' })
    expect(serializeDocument(read.doc)).toBe(text)
  })

  it('keeps a way inside a diagram inside, into a diagram one level further in, and at a shape that opens the diagram it stands in', () => {
    const doc = drawing()
    const inner = doc.diagrams!.g
    inner.nodes.mid.explodesTo = 'h'
    inner.nodes.last.explodesTo = 'g'
    inner.edges.deep = createEdge({ id: 'deep', source: 'first', target: 'mid' })
    inner.edges.deep.target.inside = 'far'
    inner.edges.self = createEdge({ id: 'self', source: 'last', target: 'first' })
    inner.edges.self.source.inside = 'first'
    doc.diagrams!.h = { id: 'h', name: 'Inside Mid', layers: [createLayer('Layer 1', 0, 'hl')], groundLayerId: 'hl', nodes: { far: createNode({ id: 'far', concept: 'step', layerId: 'hl', theme: 'classic' }) }, edges: {}, views: [] }
    const read = parseDocument(serializeDocument(doc))
    expect(read.warnings).toEqual([])
    expect(read.doc).toEqual(doc)
  })
})

describe('a way that does not hold is left out with one sentence that names the connector and its diagram, and the connector stays', () => {
  it('an id that is no shape of the diagram inside', () => {
    const raw = file(drawing())
    raw.edges.arrives.target.inside = 'nobody'
    const read = parseDocument(raw)
    expect(read.warnings).toEqual(['Connector "arrives": "target.inside" names "nobody", which is no shape of the diagram "g" inside shape "w"; ignored.'])
    expect(read.repairs).toBe(1)
    expect(read.doc.edges.arrives.target).toEqual({ nodeId: 'w', side: 'w', offset: 0.5 })
    expect(read.doc.edges.leaves.source.inside).toBe('last')
    // A shape of the main diagram is no shape of the diagram inside.
    raw.edges.arrives.target.inside = 'after'
    expect(parseDocument(raw).warnings).toEqual(['Connector "arrives": "target.inside" names "after", which is no shape of the diagram "g" inside shape "w"; ignored.'])
  })

  it('at a shape with no diagram inside, and at one whose diagram is not in the file', () => {
    const raw = file(drawing())
    raw.edges.arrives.source.inside = 'mid'
    expect(parseDocument(raw).warnings).toEqual(['Connector "arrives": "source.inside" names "mid", but shape "source" has no diagram inside; ignored.'])
    // The link to a diagram that is not there is removed first (its own sentence), and then the way has nothing to name.
    const gone = file(drawing())
    delete gone.diagrams.g
    const read = parseDocument(gone)
    expect(read.warnings).toEqual([
      'Shape "w": the diagram "g" it explodes into does not exist; removed the link.',
      'Connector "arrives": "target.inside" names "mid", but shape "w" has no diagram inside; ignored.',
      'Connector "leaves": "source.inside" names "last", but shape "w" has no diagram inside; ignored.',
    ])
    expect(Object.keys(read.doc.edges)).toEqual(['arrives', 'leaves'])
    expect(read.doc.edges.leaves.source).toEqual({ nodeId: 'w', side: 'auto' })
  })

  it('in a diagram inside a shape, naming the diagram', () => {
    const doc = drawing()
    doc.diagrams!.g.nodes.mid.explodesTo = 'g'
    doc.diagrams!.g.edges.deep = createEdge({ id: 'deep', source: 'first', target: 'mid' })
    const raw = file(doc)
    ;(raw.diagrams.g.edges.deep as { target: Record<string, unknown> }).target.inside = 'nowhere'
    expect(parseDocument(raw).warnings).toEqual(['Connector "deep" in diagram "g": "target.inside" names "nowhere", which is no shape of the diagram "g" inside shape "mid"; ignored.'])
  })

  it('a value that is no id at all is said where the end is read, once', () => {
    const raw = file(drawing())
    raw.edges.arrives.target.inside = true
    const read = parseDocument(raw)
    expect(read.warnings).toHaveLength(1)
    expect(read.warnings[0]).toContain('"target.inside" was true, not the id of a shape; ignored.')
    expect('inside' in read.doc.edges.arrives.target).toBe(false)
  })

  it('a shape that is there and takes no part in a run is kept: that is a run’s to say', () => {
    const doc = drawing()
    doc.diagrams!.g.nodes.mid = { ...doc.diagrams!.g.nodes.mid, kind: 'note', concept: undefined }
    const read = parseDocument(serializeDocument(doc))
    expect(read.warnings).toEqual([])
    expect(read.doc.edges.arrives.target.inside).toBe('mid')
  })
})

describe('a file that says where on the shape inside an end stands', () => {
  /** The drawing with "arrives" let go on the top of Mid, a little left of its middle. */
  const placed = (): ArchDocument => {
    const doc = drawing()
    doc.edges.arrives.target.insideAt = { side: 'n', offset: -0.4 }
    return doc
  }

  it('is written and read back as it was, with no repair, and written again as the same text', () => {
    const text = serializeDocument(placed())
    const read = parseDocument(text)
    expect(read.warnings).toEqual([])
    expect(read.repairs).toBe(0)
    expect(read.doc.edges.arrives.target).toEqual({ nodeId: 'w', side: 'w', offset: 0.5, inside: 'mid', insideAt: { side: 'n', offset: -0.4 } })
    expect(serializeDocument(read.doc)).toBe(text)
  })

  it('a file without it reads as it always did: no place, no key, nothing said of it', () => {
    const read = parseDocument(serializeDocument(drawing()))
    expect(read.warnings).toEqual([])
    expect(Object.hasOwn(read.doc.edges.arrives.target, 'insideAt')).toBe(false)
    expect(Object.hasOwn(read.doc.edges.leaves.source, 'insideAt')).toBe(false)
  })

  it('goes, with one sentence, where the end names no shape inside, where it is no side and offset, and with a shape inside that is not there', () => {
    const noShape = file(placed())
    delete noShape.edges.arrives.target.inside
    const first = parseDocument(JSON.stringify(noShape))
    expect(first.doc.edges.arrives.target).toEqual({ nodeId: 'w', side: 'w', offset: 0.5 })
    expect(first.warnings.filter((line) => line.includes('insideAt'))).toHaveLength(1)

    const noPlace = file(placed())
    noPlace.edges.arrives.target.insideAt = { side: 'auto', offset: 0.2 }
    const second = parseDocument(JSON.stringify(noPlace))
    expect(second.doc.edges.arrives.target).toEqual({ nodeId: 'w', side: 'w', offset: 0.5, inside: 'mid' })
    expect(second.warnings.some((line) => line.includes('insideAt'))).toBe(true)

    const gone = file(placed())
    gone.edges.arrives.target.inside = 'nowhere'
    const third = parseDocument(JSON.stringify(gone))
    expect(third.doc.edges.arrives.target).toEqual({ nodeId: 'w', side: 'w', offset: 0.5 })
  })
})
