import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import type { ArchDocument, ID, NodeItem } from '../model/types'
import { checkReport, describeCheck } from './check'
import { checkSteps } from './checkBound'

/** What the check says of names that nobody reads in 3D. The shop is made up. */

function shop(add: (put: (id: ID, label: string, x: number, z: number, of?: { height?: number; style?: Partial<NodeItem['style']> }) => void, doc: ArchDocument) => void): ArchDocument {
  const doc = createDocument('Bicycle shop')
  const layerId = doc.layers[0].id
  add((id, label, x, z, of = {}) => {
    const node = createNode({ id, kind: 'box', label, layerId, x, z })
    doc.nodes[id] = { ...node, size: { ...node.size, height: of.height ?? node.size.height }, style: { ...node.style, ...of.style } }
  }, doc)
  return doc
}

/** A low basket behind a tower: seen from the south-east, the tower stands before it. `far`: how far the basket is behind it. */
const tower = (far: number, height = 500) =>
  shop((put) => {
    put('n4', 'Basket', 0, 0, { style: { fontSize: 44 } })
    put('n5', 'Orders', far * 0.7, far, { height })
  })

const in3d = (doc: ArchDocument) => (checkReport(doc).notes ?? []).filter((note) => note.kind === 'hidden-in-3d' || note.kind === 'words-on-head')

/** The view from the south-east, or from another side round the drawing, saved as the view it opens with. */
function opensFrom(doc: ArchDocument, round: number, up: number, far = 900): ArchDocument {
  const [az, el] = [round, up].map((angle) => (angle * Math.PI) / 180)
  doc.views = [{ id: 'v', name: 'Opening', start: true, pose: { position: [Math.sin(az) * Math.cos(el) * far, Math.sin(el) * far, Math.cos(az) * Math.cos(el) * far], target: [0, 0, 0], projection: 'perspective', zoom: 1 } }]
  return doc
}

describe('the note of a name that is hidden in 3D', () => {
  it('names the shape before it and the shape whose name it is, and is no finding', () => {
    const report = checkReport(tower(160))
    expect(in3d(tower(160))).toEqual([
      { kind: 'hidden-in-3d', message: 'In 3D "Orders" hides the name of "Basket" (n4). More room between the rows, or a steeper saved view.', shapes: ['n4', 'n5'] },
    ])
    expect(report.findings).toEqual([])
    expect(describeCheck(report)).toContain('Noted, nothing to fix:\n- In 3D "Orders" hides')
  })

  it('says nothing where the shape before it is low or far away', () => {
    expect(in3d(tower(160, 40))).toEqual([])
    expect(in3d(tower(1200))).toEqual([])
  })

  it('looks from the view that the drawing opens with', () => {
    // From the other side the basket stands before the tower; from right above nothing hides anything.
    expect(in3d(opensFrom(tower(160), 215, 35))).toEqual([])
    expect(in3d(opensFrom(tower(160), 35, 85))).toEqual([])
    expect(in3d(opensFrom(tower(160), 35, 35))).toHaveLength(1)
  })

  it('says nothing of a view near level, where names stand up', () => {
    expect(in3d(opensFrom(tower(160), 35, 10))).toEqual([])
  })

  it('says nothing of a body that is seen through, and of names that face the camera', () => {
    const glass = tower(160)
    glass.nodes.n5.style.opacity = 0.3
    expect(in3d(glass)).toEqual([])
    const facing = tower(160)
    facing.settings.labelMode = 'billboard'
    expect(in3d(facing)).toEqual([])
  })

  it('reads the shapes where they stand, also in a drawing that lays its layers apart in the flat view', () => {
    const apart = tower(160)
    const upper = createLayer('Upper', 1)
    apart.layers.push(upper)
    apart.nodes.n5.layerId = upper.id
    apart.settings.layersApart = true
    apart.settings.layerSpacing = 0
    expect(in3d(apart)).toHaveLength(1)
  })

  it('costs the check nothing: one that has no steps left for it says nothing of 3D and is as good as before', () => {
    const steps = checkSteps()
    checkReport(tower(160), {}, steps)
    const report = checkReport(tower(160), {}, checkSteps(steps.taken + 1))
    expect([report.findings, report.notes]).toEqual([[], undefined])
  })

  it('says more than five as one line with their count', () => {
    const row = shop((put) => {
      for (let at = 0; at < 6; at++) {
        put(`low${at}`, `B${at}`, at * 400, 0, { style: { fontSize: 44 } })
        put(`high${at}`, `Tower ${at}`, at * 400 + 110, 160, { height: 500 })
      }
    })
    const notes = in3d(row)
    expect(notes).toHaveLength(1)
    expect(notes[0].message).toMatch(/^In 3D \d names are hidden by the shapes before them: "B0" \(low0\), .* and \d more\. More room/)
  })
})

describe('the note of words that lie on an arrowhead', () => {
  /** A line whose head stands at the east side of the till, where the usual view, from the south-east, sees it. */
  const line = (label: string, gap: number): ArchDocument =>
    shop((put, doc) => {
      put('a', 'Till', 0, 0)
      put('b', 'Bench', 160 + gap, 0)
      doc.edges.e3 = createEdge({ id: 'e3', source: 'b', target: 'a', label })
    })

  it('names the connector and what moves its words', () => {
    const notes = in3d(line('sends the order', 50))
    expect(notes).toHaveLength(1)
    expect(notes[0]).toMatchObject({ kind: 'words-on-head', shapes: [], connectors: ['e3'] })
    expect(notes[0].message).toBe('In 3D the words of e3 "sends the order" ("Bench" (b) to "Till" (a)) lie on the head of its own arrow. "labelAlong" moves words along their line.')
  })

  it('says nothing where the line has room for its words, or no head', () => {
    expect(in3d(line('sends', 500))).toEqual([])
    const plain = line('sends the order', 50)
    plain.edges.e3.style.arrowEnd = 'none'
    expect(in3d(plain)).toEqual([])
  })

  it('reckons a head at the far side of its shape where it is drawn: on its line, where the shape leaves it in sight', () => {
    const away = line('sends the order', 50)
    away.edges.e3 = createEdge({ id: 'e3', source: 'a', target: 'b', label: 'sends the order' })
    expect(in3d(away).map((note) => note.kind)).toEqual(['words-on-head'])
    away.nodes.b.style.opacity = 0.5
    expect(in3d(away).map((note) => note.kind)).toEqual(['words-on-head'])
  })

  it('says nothing of a head that another shape before it hides', () => {
    const doc = line('sends the order', 50)
    const wall = createNode({ id: 'w', kind: 'box', label: 'Oven', layerId: doc.layers[0].id, x: 60, z: 90 })
    wall.size = { width: 300, depth: 40, height: 6 }
    doc.nodes.w = wall
    expect(in3d(doc).map((note) => note.kind)).toEqual(['words-on-head'])
    wall.size = { ...wall.size, height: 400 }
    expect(in3d(doc).filter((note) => note.kind === 'words-on-head')).toEqual([])
  })
})
