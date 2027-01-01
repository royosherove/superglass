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

/** Where the second shape stands so that a short text has room between the two, and where it stands so that the text has none. */
const [WITH_ROOM, WITHOUT_ROOM] = [260, 170]

/** Two shapes, with room for a short text between them unless said, and the connector `ab`, which says this size for its text, or none. */
function diagram(own?: number, ofDrawing?: number, apart = WITH_ROOM): ArchDocument {
  const made = createDocument('checked')
  made.nodes.a = createNode({ id: 'a', kind: 'box', label: 'Asker', x: 0, z: 0, layerId: made.layers[0].id })
  made.nodes.b = createNode({ id: 'b', kind: 'box', label: 'Answerer', x: apart, z: 0, layerId: made.layers[0].id })
  made.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b', label: 'reads', style: own === undefined ? {} : { fontSize: own } })
  if (ofDrawing !== undefined) made.settings.connectorFontSize = ofDrawing
  return made
}

const labelFindings = (doc: ArchDocument) => checkDocument(doc).filter(({ kind }) => kind === 'label')

describe('the check of a drawing whose connectors say a size for their text', () => {
  it('finds nothing of a text that has room at the usual size', () => {
    expect(labelFindings(diagram())).toEqual([])
  })

  /** The sentence up to its last part, which says how to mend it. */
  const UP_TO_THE_CURE = /^The label "reads" of connector ab lies on [^:]+\. /
  const AS_ALWAYS = 'The connector is too short or hidden there: route it another way, or make room.'
  const BY_THE_CONNECTOR = 'The connector is too short or hidden there: route it another way, make room, or lower the text size: "fontSize" in the "style" of the connector.'
  const BY_THE_DRAWING = 'The connector is too short or hidden there: route it another way, make room, or lower the text size: "connectorFontSize" in setSettings.'

  it.each([
    ['the connector’s own size', 60, undefined, WITH_ROOM, BY_THE_CONNECTOR],
    ['the size of the drawing', undefined, 60, WITH_ROOM, BY_THE_DRAWING],
    ['the connector’s own size, one above the usual', USUAL + 1, undefined, WITHOUT_ROOM, BY_THE_CONNECTOR],
    ['the size of the drawing, one above the usual', undefined, USUAL + 1, WITHOUT_ROOM, BY_THE_DRAWING],
    ['the connector’s own size in a drawing that says another', USUAL + 1, 60, WITHOUT_ROOM, BY_THE_CONNECTOR],
  ])('finds a text that lies on a shape at %s, as no new kind of finding, and the sentence it always said ends in one way more to mend it: the property that says the size', (_, own, ofDrawing, apart, cure) => {
    const [finding, ...more] = labelFindings(diagram(own, ofDrawing, apart))
    expect(more).toEqual([])
    expect(Object.keys(finding).sort()).toEqual(['connectors', 'kind', 'message', 'shapes'])
    expect(finding.connectors).toEqual(['ab'])
    expect(finding.message.replace(UP_TO_THE_CURE, '')).toBe(cure)
  })

  it.each([
    ['says no size, and neither does its drawing', undefined, undefined],
    ['says the usual size', USUAL, undefined],
    ['follows a drawing that says the usual size', undefined, USUAL],
    ['says a size under the usual one', USUAL - 1, undefined],
    ['says a size under the usual one in a drawing that says 60', USUAL - 1, 60],
  ])('says the sentence it always said, whole, of a text without room whose connector %s', (_, own, ofDrawing) => {
    const [finding, ...more] = labelFindings(diagram(own, ofDrawing, WITHOUT_ROOM))
    expect(more).toEqual([])
    expect(finding.message.replace(UP_TO_THE_CURE, '')).toBe(AS_ALWAYS)
  })
})

describe('the shapes that the check names under one text', () => {
  /** A drawing in which the text of the connector `ab` has no room and lies on its two shapes and on this many more, heaped under the middle of the line. */
  function heaped(more: number): ArchDocument {
    const made = diagram(undefined, undefined, WITHOUT_ROOM)
    for (let at = 0; at < more; at++) made.nodes[`h${at}`] = createNode({ id: `h${at}`, kind: 'box', label: `Heap ${at}`, x: WITHOUT_ROOM / 2, z: 30 + at, layerId: made.layers[0].id })
    return made
  }
  /** The shapes of a finding as its sentence names them. */
  const named = (made: ArchDocument, shapes: readonly string[]) => shapes.map((id) => `"${made.nodes[id].label}" (${id})`).join(', ')

  it('names every shape where the text lies on five, and its list holds all five: the sentence and the list it always gave', () => {
    const made = heaped(3)
    const [finding] = labelFindings(made)
    expect([...finding.shapes].sort()).toEqual(['a', 'b', 'h0', 'h1', 'h2'])
    expect(finding.message).toContain(` lies on ${named(made, finding.shapes)}. The connector is too short`)
  })

  it('names five shapes and counts the rest where the text lies on six, and its list holds the five that the sentence names', () => {
    const made = heaped(4)
    const [finding] = labelFindings(made)
    expect(finding.shapes).toHaveLength(5)
    expect(new Set(finding.shapes).size).toBe(5)
    expect(finding.message).toContain(` lies on ${named(made, finding.shapes)} and 1 more. The connector is too short`)
  })
})
