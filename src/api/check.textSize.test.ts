import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../model/defaults'
import { connectorTextSize } from '../model/textSize'
import type { ArchDocument } from '../model/types'
import { checkDocument, labelBox } from './check'

/** The size of the text on a connector while neither it nor its drawing says one. */
const USUAL = connectorTextSize(undefined, {})
const AT = { x: 100, y: 0, z: 40 }

describe('the box that the check reckons for the text of a connector', () => {
  it('at the usual size is 16 high, 6.2 a letter wide, with 6 either side: the numbers the check always had', () => {
    expect(labelBox('reads', AT, USUAL)).toEqual({ minX: AT.x - ((5 * 6.2) / 2 + 6), maxX: AT.x + ((5 * 6.2) / 2 + 6), minZ: AT.z - 16 / 2, maxZ: AT.z + 16 / 2 })
  })

  it('grows and shrinks with the size of the text, and the room either side stays', () => {
    for (const times of [0.5, 2, 4]) {
      const box = labelBox('reads', AT, USUAL * times)
      expect([box?.minX, box?.maxX]).toEqual([AT.x - ((5 * 6.2 * times) / 2 + 6), AT.x + ((5 * 6.2 * times) / 2 + 6)])
      expect([box?.minZ, box?.maxZ]).toEqual([AT.z - (16 * times) / 2, AT.z + (16 * times) / 2])
    }
  })

  it('is none for a connector that says nothing, at any size', () => {
    expect([labelBox('  ', AT, USUAL), labelBox('', AT, 200)]).toEqual([null, null])
  })
})

/** Two shapes with room for a short text between them, and the connector `ab`, which says this size for its text, or none. */
function diagram(own?: number, ofDrawing?: number): ArchDocument {
  const made = createDocument('checked')
  made.nodes.a = createNode({ id: 'a', kind: 'box', label: 'Asker', x: 0, z: 0, layerId: made.layers[0].id })
  made.nodes.b = createNode({ id: 'b', kind: 'box', label: 'Answerer', x: 260, z: 0, layerId: made.layers[0].id })
  made.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b', label: 'reads', style: own === undefined ? {} : { fontSize: own } })
  if (ofDrawing !== undefined) made.settings.connectorFontSize = ofDrawing
  return made
}

const labelFindings = (doc: ArchDocument) => checkDocument(doc).filter(({ kind }) => kind === 'label')

describe('the check of a drawing whose connectors say a size for their text', () => {
  it('finds nothing of a text that has room at the usual size', () => {
    expect(labelFindings(diagram())).toEqual([])
  })

  it.each([
    ['the connector’s own size', 60, undefined],
    ['the size of the drawing', undefined, 60],
  ])('finds a text that lies on a shape at %s, in the sentence it always said and as no new kind of finding', (_, own, ofDrawing) => {
    const [finding, ...more] = labelFindings(diagram(own, ofDrawing))
    expect(more).toEqual([])
    expect(finding.connectors).toEqual(['ab'])
    expect(finding.message).toMatch(/^The label "reads" of connector ab lies on .+: the connector is too short or hidden there\. Route it another way, or make room\.$/)
  })
})
