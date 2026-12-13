import { describe, expect, it } from 'vitest'
import { applyOps } from '../api/ops'
import { boxWithALine as drawing, savedBefore as writtenBefore, SIDES_MARK as MARK, STOOD_AFTER_A_QUARTER } from '../testing/savedBefore'
import type { ArchDocument } from './types'
import { documentAnswered, parseDocument, serializeDocument } from './validate'

describe('the sides of a connector in a file', () => {
  it('a drawing with no rotated shape is written as it always was', () => {
    expect(serializeDocument(drawing(0))).not.toContain('"sides"')
  })

  it('an end with no side of its own on a rotated shape needs no mark either', () => {
    for (const side of ['auto', 'up', 'down'] as const) expect(serializeDocument(drawing(90, { side }))).not.toContain('"sides"')
  })

  it('a connector with a side on a rotated shape says that its sides are of the stage, and is read back as it is', () => {
    const doc = drawing(90)
    const text = serializeDocument(doc)
    expect(text).toContain(MARK)
    const read = parseDocument(text)
    expect(read.doc.edges.line).toEqual(doc.edges.line)
    expect(read.warnings).toEqual([])
    expect(read.repairs).toBe(0)
    expect(read.kept).toEqual([])
    expect(serializeDocument(read.doc)).toBe(text)
  })

  it('a drawing saved before is tied once to the side of the stage where its end stood, and never a second time', () => {
    const before = writtenBefore(drawing(90))
    expect(before).not.toContain('"sides"')
    const first = parseDocument(before).doc
    // The east side of a box turned a quarter faced south: 0.4 towards its own south end is 0.4 towards the west.
    expect(first.edges.line.source).toEqual(STOOD_AFTER_A_QUARTER)
    const again = parseDocument(serializeDocument(first)).doc
    expect(again.edges.line.source).toEqual(first.edges.line.source)
  })

  it('a drawing handed over as an object says sides of the stage and is read as it is: only a saved text can be of before', () => {
    const doc = drawing(90)
    // What the app holds and what an operation built: the drawing as the model holds it, which carries no mark.
    const handed = JSON.parse(JSON.stringify(doc)) as unknown
    expect(parseDocument(handed).doc.edges.line).toEqual(doc.edges.line)
    // A saved text that was read into an object first, as a request's body is: its mark is known and not kept.
    const read = parseDocument(JSON.parse(serializeDocument(doc)) as unknown)
    expect(read.doc.edges.line).toEqual(doc.edges.line)
    expect(read.kept).toEqual([])
    expect(read.warnings).toEqual([])
  })

  it('anything but the one word is refused with a warning, never kept, and the connector is read as one of before', () => {
    // A look-alike of the word is written by its number: its e is the Cyrillic one.
    for (const said of ['"shape"', '7', 'true', '["stage"]', '"Stage"', '"stage "', '"stag\\u0435"', `"${'stage'.repeat(60)}"`]) {
      const read = parseDocument(serializeDocument(drawing(90)).replace(MARK, `"sides": ${said}`))
      expect(read.warnings.join(' '), said).toContain('"sides"')
      expect(read.kept, said).toEqual([])
      expect(read.doc.edges.line, said).not.toHaveProperty('sides')
      expect(read.doc.edges.line.source, said).toEqual(STOOD_AFTER_A_QUARTER)
      expect(serializeDocument(read.doc).split('"sides"'), said).toHaveLength(2)
    }
  })

  it('a connector that carries the mark and has no end with a side on a rotated shape is read as it is and written without it', () => {
    const plain = serializeDocument(drawing(0))
    const marked = plain.replace('"id": "line",', `"id": "line",\n      ${MARK},`)
    expect(marked).toContain(MARK)
    const read = parseDocument(marked)
    expect(read.warnings).toEqual([])
    expect(read.kept).toEqual([])
    expect(serializeDocument(read.doc)).toBe(plain)
  })

  it('the tie is no repair and says nothing: a drawing of before that is opened has nothing to save', () => {
    const read = parseDocument(writtenBefore(drawing(90)))
    expect(read.repairs).toBe(0)
    expect(read.warnings).toEqual([])
  })

  it('the mark stands after the properties this build knows and before those it only keeps', () => {
    const doc = drawing(90)
    ;(doc.edges.line as unknown as Record<string, unknown>).zebra = true
    const written = JSON.parse(serializeDocument(doc)) as { edges: Record<string, Record<string, unknown>> }
    expect(Object.keys(written.edges.line).slice(-2)).toEqual(['sides', 'zebra'])
  })

  it('a drawing saved before with no rotated shape is read as it is', () => {
    const doc = drawing(0)
    expect(parseDocument(writtenBefore(doc)).doc.edges.line).toEqual(doc.edges.line)
  })

  it('a rotation by an operation changes no connector, and its answer names none', () => {
    const doc = drawing(0)
    const turned = applyOps(doc, [{ op: 'updateShape', shape: 'wide', rotation: 105 }])
    expect(turned.doc.nodes.wide.rotation).toBe(105)
    expect(turned.doc.edges).toEqual(doc.edges)
    expect(JSON.stringify(turned.results)).not.toContain('line')
  })
})

/** A drawing whose shape `host` holds a diagram of its own: a copy of `inner`'s shapes and connectors. */
function withADiagramInside(inner: ArchDocument): ArchDocument {
  const doc = drawing(0)
  const { layers, groundLayerId, nodes, edges, views } = structuredClone(inner)
  doc.nodes.wide.explodesTo = 'g1'
  doc.diagrams = { g1: { id: 'g1', name: 'Inside', layers, groundLayerId, nodes, edges, views } }
  return doc
}

describe('a drawing answered as an object', () => {
  it('carries the mark on the connectors that a file carries it on, and differs from the drawing by nothing else', () => {
    const doc = drawing(90)
    const before = JSON.stringify(doc)
    const answered = documentAnswered(doc)
    expect(JSON.stringify(answered)).toContain('"sides":"stage"')
    expect(answered.edges.line).toEqual({ ...doc.edges.line, sides: 'stage' })
    expect({ ...answered, edges: doc.edges }).toEqual(doc)
    // The drawing in memory is left as it was: the mark is of what is handed out.
    expect(JSON.stringify(doc)).toBe(before)
    expect(doc.edges.line).not.toHaveProperty('sides')
    // The same connectors as in the file, and no other.
    const written = JSON.parse(serializeDocument(doc)) as { edges: Record<string, Record<string, unknown>> }
    for (const id of Object.keys(doc.edges)) expect(Object.hasOwn(answered.edges[id], 'sides'), id).toBe(Object.hasOwn(written.edges[id], 'sides'))
  })

  it('written to a file as it came and opened, round after round, has every end where it was', () => {
    const doc = drawing(90)
    let held = doc
    for (let round = 1; round <= 4; round++) {
      const read = parseDocument(JSON.stringify(documentAnswered(held)))
      expect(read.doc.edges.line, `round ${round}`).toEqual(doc.edges.line)
      expect(read.warnings, `round ${round}`).toEqual([])
      expect(read.kept, `round ${round}`).toEqual([])
      held = read.doc
    }
  })

  it('is the drawing itself where no end has a side on a rotated shape', () => {
    for (const doc of [drawing(0), drawing(90, { side: 'auto' }), drawing(90, { side: 'up' }), withADiagramInside(drawing(0))]) expect(documentAnswered(doc)).toBe(doc)
  })

  it('answered a second time is what it was', () => {
    const answered = documentAnswered(drawing(90))
    expect(documentAnswered(answered)).toBe(answered)
  })

  it('read as an object it is the drawing, with nothing kept and nothing said', () => {
    const doc = drawing(90)
    const read = parseDocument(JSON.parse(JSON.stringify(documentAnswered(doc))) as unknown)
    expect(read.doc.edges.line).toEqual(doc.edges.line)
    expect(read.kept).toEqual([])
    expect(read.warnings).toEqual([])
  })

  it('says it of a diagram inside a shape too, and that diagram opens from a file where it was', () => {
    const doc = withADiagramInside(drawing(90))
    const answered = documentAnswered(doc)
    expect(answered.diagrams?.g1.edges.line).toEqual({ ...doc.diagrams?.g1.edges.line, sides: 'stage' })
    expect(answered.edges).toBe(doc.edges)
    const read = parseDocument(JSON.stringify(answered))
    expect(read.doc.diagrams?.g1.edges.line).toEqual(doc.diagrams?.g1.edges.line)
    expect(read.warnings).toEqual([])
  })
})
