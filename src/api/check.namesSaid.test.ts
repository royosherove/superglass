import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { checkReport, describeCheck } from './check'
import { applyOps } from './ops'
import { pictureNames } from './pictureNames'

/**
 * The finding of an empty zone ends in a line to copy that names the zone. It names it by its label where a
 * sentence says that label whole, and by its id where it does not: a label that is cut short names no zone.
 */

/** A drawing with one empty zone z, labelled as a file may hold it. */
function drawingWith(label: string): ArchDocument {
  const doc = applyOps(createDocument('Test'), [{ op: 'addShape', id: 'z', kind: 'zone', label: 'Zone' }]).doc
  doc.nodes.z.label = label
  return doc
}

/** What the layout says of the zone. */
function said(doc: ArchDocument): string {
  return applyOps(doc, [{ op: 'layout' }]).warnings.find((warning) => warning.includes('has nothing inside it')) ?? ''
}

describe('the line to copy of an empty zone', () => {
  it('names the zone by its label, to the letter, where the label is an honest one', () => {
    expect(said(drawingWith('Build zone'))).toBe('ops[0] (layout): Zone "Build zone" (z) has nothing inside it: put shapes in it with "in": "Build zone", or remove it.')
  })

  it('names the zone by its id where its label is longer than a sentence says', () => {
    expect(said(drawingWith('B'.repeat(61)))).toBe(`ops[0] (layout): Zone "${'B'.repeat(40)}…" (z) has nothing inside it: put shapes in it with "in": "z", or remove it.`)
  })

  it('writes a line break and an unseen mark of the label out, so that the line can be copied as it stands', () => {
    expect(said(drawingWith('Build\nzone\u202e'))).toBe('ops[0] (layout): Zone "Build zone\\u202e" (z) has nothing inside it: put shapes in it with "in": "Build\\nzone\\u202e", or remove it.')
  })
})

/** A name with marks that a file keeps and no person sees: a turn of the line's direction and a mark of no width. */
const HIDDEN = 'Pay\u202ements\u200b'
const HIDDEN_SAID = '"Pay\\u202ements\\u200b"'

/** A drawing with a shape c and a diagram inside it (g1), each named as a file may hold it. */
function inside(name: string): ArchDocument {
  const doc = applyOps(createDocument('Test'), [
    { op: 'addShape', id: 'c', label: 'C' },
    { op: 'createSubDiagram', shape: 'c', name: 'Inside C' },
  ]).doc
  doc.nodes.c.label = name
  if (doc.diagrams) doc.diagrams.g1.name = name
  return doc
}

describe('the name of a layer in what the check found', () => {
  it('is written out as the name of a shape is, of two shapes on one layer and on two', () => {
    const doc = applyOps(createDocument('Test'), [
      { op: 'addLayer', id: 'shelf', name: 'The "cold" shelf' },
      ...['Oven', 'Till'].map((label) => ({ op: 'addShape', id: label.toLowerCase(), kind: 'box', label, layer: 'shelf', position: { x: 0, z: 0 }, size: { width: 120, depth: 80 } })),
      { op: 'addShape', id: 'van', kind: 'box', label: 'The "big" van', layer: 'Layer 1', position: { x: 0, z: 0 }, size: { width: 120, depth: 80 } },
    ]).doc
    const found = checkReport(doc).findings.map(({ message }) => message)
    expect(found).toContainEqual(expect.stringContaining('"Oven" (oven) and "Till" (till) overlap on layer "The \\"cold\\" shelf".'))
    expect(found).toContainEqual(expect.stringMatching(/"Oven" \(oven\) on "The \\"cold\\" shelf" and "The \\"big\\" van" \(van\) on "[^"]+" are on top of each other/))
  })
})

describe('the words of a connector in what the check found', () => {
  it('are said with their unseen marks written out, and whole', () => {
    const words = `${HIDDEN} ${'by hand '.repeat(20)}"soon"`
    const doc = applyOps(createDocument('Test'), [
      ...['a', 'b', 'c'].map((id, at) => ({ op: 'addShape', id, kind: 'box', label: id, position: { x: at * 220, z: 0 }, size: { width: 120, depth: 80 } })),
      { op: 'connect', id: 'k', from: 'a', to: 'c', routing: 'straight' },
    ]).doc
    doc.edges.k.label = words
    const [message] = checkReport(doc).findings.filter(({ kind }) => kind === 'through').map((finding) => finding.message)
    expect(message).toContain(`Connector k ${HIDDEN_SAID.slice(0, -1)} ${'by hand '.repeat(20)}\\"soon\\"" ("a" (a) to "c" (c)) runs through`)
    expect(message).not.toContain('\u202e')
  })
})

describe('the check\'s list of the diagrams it looked at', () => {
  it('names a diagram inside a shape, and that shape, with their unseen marks written out', () => {
    expect(describeCheck(checkReport(inside(HIDDEN)))).toContain(`\n- g1 ${HIDDEN_SAID} (inside ${HIDDEN_SAID}): `)
  })

  it('names them to the letter where they are honest names', () => {
    expect(describeCheck(checkReport(inside('Front')))).toContain('\n- g1 "Front" (inside "Front"): ')
  })
})

describe('the names that the sentence under a picture spells out', () => {
  /** What a picture in 3D says of the names that stand on plates, of a drawing whose one shape has a name of two lines. */
  const said = (label: string): string | null => {
    const doc = applyOps(createDocument('Test'), [{ op: 'addShape', id: 'a', label: 'A' }]).doc
    doc.nodes.a.label = label
    return pictureNames(doc, { diagram: null, width: 1280, height: 800, flat: false, facing: true })
  }

  it('have their unseen marks written out', () => {
    expect(said(`${HIDDEN}\nsecond line`)).toContain(`may lie over what stands behind: "Pay\\u202ements\\u200b second line";`)
  })

  it('read to the letter where they are honest names', () => {
    expect(said('Orders\nservice')).toContain('may lie over what stands behind: "Orders service";')
  })
})
