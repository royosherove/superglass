import { describe, expect, it } from 'vitest'
import { NO_TEXT_PLATE } from '../model/colors'
import { createDocument, createEdge, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { whatChanged } from '../flags/whatChanged'
import { parseDocument, serializeDocument } from '../model/validate'
import { describeChanges } from './diff'
import { applyOps } from './ops'
import { describeDocument } from './outline'

/**
 * A connector that says in its file that no plate is drawn under its text, under the operations of an agent:
 * an operation that changes another field leaves the word where it stands.
 */

/** Three shapes in a row; the connector `pq` says that no plate is drawn under its text, `qr` says nothing for it. */
function drawing(): ArchDocument {
  const doc = createDocument('Parcels')
  const layerId = doc.layers[0].id
  ;['p', 'q', 'r'].forEach((id, at) => (doc.nodes[id] = createNode({ id, kind: 'box', x: at * 420, z: 0, layerId })))
  doc.edges.pq = createEdge({ id: 'pq', source: 'p', target: 'q', label: 'sends each parcel', style: { textPlate: NO_TEXT_PLATE } })
  doc.edges.qr = createEdge({ id: 'qr', source: 'q', target: 'r', label: 'weighs' })
  return doc
}

const after = (...ops: unknown[]): ArchDocument => applyOps(drawing(), ops).doc

describe('a connector that says that no plate is drawn under its text', () => {
  it.each<[string, unknown]>([
    ['updateConnector that changes its text', { op: 'updateConnector', connector: 'pq', label: 'returns each parcel' }],
    ['updateConnector that changes the width of its line', { op: 'updateConnector', connector: 'pq', style: { width: 3 } }],
    ['updateConnector that changes the colour and the dash of its line', { op: 'updateConnector', connector: 'pq', style: { color: '#e5383b', dash: 'dashed' } }],
    ['updateConnector that sets a colour and a size of its text', { op: 'updateConnector', connector: 'pq', style: { textColor: '#aabbcc', fontSize: 16 } }],
    ['updateConnector that takes the colour of its text away', { op: 'updateConnector', connector: 'pq', style: { textColor: null } }],
    ['updateConnector that lays bend points', { op: 'updateConnector', connector: 'pq', waypoints: [{ x: 200, z: 90 }] }],
    ['updateConnector that attaches its end to another shape', { op: 'updateConnector', connector: 'pq', to: 'r' }],
    ['updateWhere that changes the colour of the line of every connector', { op: 'updateWhere', connectors: {}, set: { style: { color: '#2a9d8f' } } }],
    ['updateShape that moves the shape at its start', { op: 'updateShape', shape: 'p', position: { x: -60, z: 30 } }],
  ])('keeps the word under %s', (_, op) => {
    const doc = after(op)
    expect(doc.edges.pq.style.textPlate).toBe(NO_TEXT_PLATE)
    expect('textPlate' in doc.edges.qr.style).toBe(false)
  })

  it('keeps the word through several operations in one call, and the change of each stands', () => {
    const doc = after(
      { op: 'updateConnector', connector: 'pq', style: { width: 3 } },
      { op: 'updateWhere', connectors: {}, set: { style: { dash: 'dotted' } } },
      { op: 'updateConnector', connector: 'pq', label: 'returns each parcel' },
    )
    expect(doc.edges.pq).toMatchObject({ label: 'returns each parcel', style: { width: 3, dash: 'dotted', textPlate: NO_TEXT_PLATE } })
  })
})

describe('what an agent reads of the plate under the text of a connector', () => {
  /** The line of a connector in the outline of a drawing. */
  const lineOf = (doc: ArchDocument, id: string): string => describeDocument(doc).split('\n').find((line) => line.includes(`${id} "`)) ?? ''
  /** One drawing for every row: two drawings made apart are two documents, and the comparison says that alone. */
  const BARE = drawing()
  /** The drawing with this word for the plate of `pq`; undefined takes it away. */
  function saying(word: string | undefined): ArchDocument {
    const doc = structuredClone(BARE)
    if (word === undefined) delete doc.edges.pq.style.textPlate
    else doc.edges.pq.style.textPlate = word
    return doc
  }
  /** The drawing as a file of the earlier form says it: the word where the colour of the plate stands. */
  function earlier(): ArchDocument {
    const file = JSON.parse(serializeDocument(saying(undefined))) as { edges: Record<string, { style: Record<string, unknown> }> }
    file.edges.pq.style.textBackground = 'none'
    return parseDocument(file).doc
  }

  it('the outline says text plate none on the line of the connector, and nothing of a plate on a line that says no word', () => {
    expect(lineOf(BARE, 'pq')).toContain('text plate none')
    expect(lineOf(BARE, 'pq')).not.toContain('text background')
    expect(lineOf(BARE, 'qr')).not.toContain('text plate')
  })

  it('the comparison says the word set as to none, and the word taken away as back to drawn', () => {
    expect(describeChanges(saying(undefined), BARE)).toEqual(['changed the text plate of connector pq to none'])
    expect(describeChanges(BARE, saying(undefined))).toEqual(['changed the text plate of connector pq back to drawn'])
  })

  it('a file of the earlier form reads the same in the outline and in the comparison', () => {
    expect(lineOf(earlier(), 'pq')).toBe(lineOf(BARE, 'pq'))
    expect(describeChanges(saying(undefined), earlier())).toEqual(['changed the text plate of connector pq to none'])
    expect(describeChanges(BARE, earlier())).toEqual([])
  })

  it('another word out of a file is said between quotation marks, in the outline and in the comparison', () => {
    expect(lineOf(saying('Later-word'), 'pq')).toContain('text plate "Later-word"')
    expect(describeChanges(BARE, saying('Later-word'))).toEqual(['changed the text plate of connector pq to "Later-word"'])
  })

  it('the comparison says a word that differs from none only in its capitals as a change, each way, and the flags say restyled', () => {
    const capital = saying('None')
    expect(describeChanges(BARE, capital)).toEqual(['changed the text plate of connector pq to "None"'])
    expect(describeChanges(capital, BARE)).toEqual(['changed the text plate of connector pq to none'])
    for (const [before, now] of [[BARE, capital], [capital, BARE]]) {
      expect(whatChanged(before, now)).toEqual([expect.objectContaining({ kind: 'connector', id: 'pq', how: 'changed', which: ['restyled'] })])
    }
  })

  it('the comparison says nothing of a colour of the plate that differs only in its capitals', () => {
    const plate = (colour: string): ArchDocument => {
      const doc = structuredClone(BARE)
      doc.edges.pq.style.textBackground = colour
      return doc
    }
    expect(describeChanges(plate('#aa55cc'), plate('#AA55CC'))).toEqual([])
    expect(whatChanged(plate('#aa55cc'), plate('#AA55CC'))).toEqual([])
  })

  it('a colour of the plate beside the word is said beside it', () => {
    const doc = structuredClone(BARE)
    doc.edges.pq.style.textBackground = '#113355'
    expect(lineOf(doc, 'pq')).toMatch(/text background #113355.*text plate none/)
  })
})
