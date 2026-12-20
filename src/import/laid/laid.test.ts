import { describe, expect, it } from 'vitest'
import { layoutDiagram } from '../../api/layout'
import { shapeThemes } from '../../art/registry'
import { conceptById, createNode, KINDS } from '../../model/defaults'
import { footprintBounds, pointInFootprint } from '../../model/geometry'
import type { Rect2 } from '../../model/geometry'
import type { ArchDocument, NodeItem } from '../../model/types'
import { EXTENT, parseDocument } from '../../model/validate'
import { carriesOldKey } from '../testing/oldKeyDecidesNothing'
import { laidOut } from './index'
import type { Drawn, Sign } from './index'
import { LAID_LIMITS } from './limits'
import { box, chain, fan, joins } from './testing/drawn'

function opened(drawn: Drawn, fileName = 'plan.mmd'): { doc: ArchDocument; leftOut: unknown[] } {
  const out = laidOut(fileName, drawn)
  if ('refused' in out) throw new Error(`refused: ${out.refused.kind}`)
  return out
}

const apart = (a: Rect2, b: Rect2): boolean => a.maxX <= b.minX || b.maxX <= a.minX || a.maxZ <= b.minZ || b.maxZ <= a.minZ
const shapesOf = (doc: ArchDocument): NodeItem[] => Object.values(doc.nodes).filter((node) => node.kind !== 'zone')
const span = (doc: ArchDocument): { width: number; depth: number } => {
  const all = Object.values(doc.nodes).map(footprintBounds)
  return { width: Math.max(...all.map((r) => r.maxX)) - Math.min(...all.map((r) => r.minX)), depth: Math.max(...all.map((r) => r.maxZ)) - Math.min(...all.map((r) => r.minZ)) }
}
const noneOnAnother = (doc: ArchDocument): boolean => shapesOf(doc).every((a, i, all) => all.every((b, j) => j <= i || apart(footprintBounds(a), footprintBounds(b))))

/** Zones three deep, a zone beside them and a second zone in the outer one, a box in each and one in none. */
const DEEP: Drawn = {
  shapes: [box('A', 0), box('B', 1), box('C', 2), box('D', 3), box('E', 4), box('F')],
  zones: [{ label: 'Outer' }, { label: 'Middle', zone: 0 }, { label: 'Inner', zone: 1 }, { label: 'Beside' }, { label: 'Second middle', zone: 0 }],
  connectors: [joins(0, 1), joins(1, 2), joins(2, 3), joins(4, 5)],
  direction: 'right',
}
const LOOP: Drawn = { shapes: [box('One'), box('Two'), box('Three')], zones: [], connectors: [joins(0, 1), joins(1, 2), joins(2, 0)], direction: 'down' }
const TO_A_ZONE: Drawn = {
  shapes: [box('Caller'), box('Inside', 0)],
  zones: [{ label: 'System' }],
  connectors: [{ from: { shape: 0 }, to: { zone: 0 }, label: 'calls' }, { from: { zone: 0 }, to: { shape: 1 } }],
  direction: 'right',
}
const TO_ITSELF: Drawn = { shapes: [box('Again'), box('Other')], zones: [], connectors: [joins(0, 0), joins(0, 1)], direction: 'right' }
const EMPTY_ZONE: Drawn = { shapes: [box('One'), box('Two')], zones: [{ label: 'Nothing here' }], connectors: [joins(0, 1)], direction: 'right' }
const SIX_LINES: Drawn = { shapes: [box(Array.from({ length: 6 }, (_, at) => `Line ${at + 1} of the box`).join('\n'))], zones: [], connectors: [], direction: 'down' }
const EVERY: ReadonlyArray<[string, Drawn]> = [
  ['zones three deep', DEEP],
  ['a loop of three', LOOP],
  ['a connector to a zone', TO_A_ZONE],
  ['a shape joined to itself', TO_ITSELF],
  ['a zone with nothing in it', EMPTY_ZONE],
  ['a label of six lines', SIX_LINES],
  ['a chain of forty', chain(40)],
]

describe('a drawing whose file says no places, laid out', () => {
  it('sets two joined shapes apart, the second after the first along the direction', () => {
    const right = opened({ ...chain(2), direction: 'right' }).doc
    expect(footprintBounds(right.nodes.n2).minX).toBeGreaterThan(footprintBounds(right.nodes.n1).maxX)
    expect(right.nodes.n2.position.z).toBe(right.nodes.n1.position.z)
    const down = opened({ ...chain(2), direction: 'down' }).doc
    expect(footprintBounds(down.nodes.n2).minZ).toBeGreaterThan(footprintBounds(down.nodes.n1).maxZ)
    expect(down.nodes.n2.position.x).toBe(down.nodes.n1.position.x)
  })

  it('leaves the middle of every shape in the outline of its own zone and of no other zone as deep, zones three deep', () => {
    const { doc } = opened(DEEP)
    const deep = (zone: number): number => (DEEP.zones[zone].zone === undefined ? 1 : deep(DEEP.zones[zone].zone as number) + 1)
    const zoneAt = (zone: number): NodeItem => doc.nodes[`z${zone + 1}`]
    DEEP.shapes.forEach((shape, at) => {
      const node = doc.nodes[`n${at + 1}`]
      const around = DEEP.zones.map((_, zone) => zone).filter((zone) => pointInFootprint(zoneAt(zone), node.position))
      if (shape.zone === undefined) return expect(around).toEqual([])
      expect(around).toContain(shape.zone)
      expect(around.filter((zone) => deep(zone) === deep(shape.zone as number))).toEqual([shape.zone])
      const smallest = [...around].sort((a, b) => zoneAt(a).size.width * zoneAt(a).size.depth - zoneAt(b).size.width * zoneAt(b).size.depth)[0]
      expect(smallest).toBe(shape.zone)
    })
    DEEP.zones.forEach((zone, at) => {
      if (zone.zone !== undefined) expect(pointInFootprint(zoneAt(zone.zone), zoneAt(at).position)).toBe(true)
    })
    expect(noneOnAnother(doc)).toBe(true)
  })

  it('makes a connector that ends on a zone, and sets the zone after what leads to it', () => {
    const { doc, leftOut } = opened(TO_A_ZONE)
    expect([doc.edges.e1.source.nodeId, doc.edges.e1.target.nodeId, doc.edges.e1.label]).toEqual(['n1', 'z1', 'calls'])
    expect([doc.edges.e2.source.nodeId, doc.edges.e2.target.nodeId]).toEqual(['z1', 'n2'])
    expect(leftOut).toEqual([])
    expect(footprintBounds(doc.nodes.z1).minX).toBeGreaterThanOrEqual(footprintBounds(doc.nodes.n1).maxX)
    expect(pointInFootprint(doc.nodes.z1, doc.nodes.n2.position)).toBe(true)
  })

  it('lays a shape that is a sign at the least size of its kind, in its zone and with its connectors, and every other shape as before', () => {
    const signed: Drawn = { ...TO_A_ZONE, shapes: [{ kind: 'ellipse', label: '', sign: 'dot' }, { kind: 'ellipse', label: '', zone: 0, sign: 'ringedDot' }] }
    const { doc } = opened(signed)
    for (const sign of [doc.nodes.n1, doc.nodes.n2]) expect([sign.size.width, sign.size.depth, sign.label]).toEqual([KINDS.ellipse.minSize.width, KINDS.ellipse.minSize.depth, ''])
    expect(pointInFootprint(doc.nodes.z1, doc.nodes.n2.position)).toBe(true)
    expect(Object.values(doc.edges).map((edge) => [edge.source.nodeId, edge.target.nodeId])).toEqual([['n1', 'z1'], ['z1', 'n2']]) // prettier-ignore
    const plain = opened({ ...signed, shapes: signed.shapes.map(({ sign: _sign, ...shape }) => shape) }).doc
    // A dot has no outline and a ringed dot a wider one than a shape of its kind: both in the colours of the kind.
    const [dot, ringed, usual] = [doc.nodes.n1, doc.nodes.n2, plain.nodes.n1].map((shape) => shape.style)
    expect(dot.strokeWidth).toBe(0)
    expect(ringed.strokeWidth).toBeGreaterThan(usual.strokeWidth)
    expect([dot, ringed].map((style) => ({ ...style, strokeWidth: usual.strokeWidth }))).toEqual([usual, usual])
    for (const shape of [plain.nodes.n1, plain.nodes.n2]) expect([shape.size.width, shape.size.depth]).toEqual([KINDS.ellipse.size.width, KINDS.ellipse.size.depth])
  })

  it.each([true, 'ring', 'constructor', 'toString', 7, {}])('draws a sign that is neither a dot nor a ringed dot (%j) as the plain dot', (neither) => {
    const { doc } = opened({ ...TO_A_ZONE, shapes: [{ kind: 'ellipse', label: '', sign: 'dot' }, { kind: 'ellipse', label: '', zone: 0, sign: neither as Sign }] })
    expect(doc.nodes.n2.style).toEqual(doc.nodes.n1.style)
  })

  it('sets the three shapes of a loop apart', () => {
    const { doc } = opened(LOOP)
    expect(Object.keys(doc.edges)).toEqual(['e1', 'e2', 'e3'])
    expect(noneOnAnother(doc)).toBe(true)
  })

  it('keeps a connector from a shape to itself', () => {
    const { doc } = opened(TO_ITSELF)
    expect([doc.edges.e1.source.nodeId, doc.edges.e1.target.nodeId]).toEqual(['n1', 'n1'])
    expect(noneOnAnother(doc)).toBe(true)
  })

  it('gives a zone with nothing in it the usual size of a zone, clear of the shapes', () => {
    const { doc } = opened(EMPTY_ZONE)
    expect([doc.nodes.z1.size.width, doc.nodes.z1.size.depth]).toEqual([KINDS.zone.size.width, KINDS.zone.size.depth])
    for (const shape of shapesOf(doc)) expect(apart(footprintBounds(shape), footprintBounds(doc.nodes.z1))).toBe(true)
  })

  it('makes a box wider and deeper for a label of six lines', () => {
    const { doc } = opened(SIX_LINES)
    expect([doc.nodes.n1.size.width, doc.nodes.n1.size.depth]).toEqual([200, 160])
    expect(doc.nodes.n1.label.split('\n')).toHaveLength(6)
  })

  it('carries the label of a connector and what its line looks like, and nothing else of a style', () => {
    const style = { arrowEnd: 'none', arrowStart: 'arrow', dash: 'dashed', width: 4, color: '#ff0000' } as Drawn['connectors'][number]['style']
    const { doc } = opened({ ...chain(2), connectors: [{ ...joins(0, 1), label: 'reads', style }] })
    expect(doc.edges.e1.label).toBe('reads')
    expect(doc.edges.e1.style).toMatchObject({ arrowEnd: 'none', arrowStart: 'arrow', dash: 'dashed', width: 4, color: 'auto' })
  })

  it('lays equal cells where the flow would make a zone longer than a side may be', () => {
    const { doc } = opened(fan(800, 1))
    expect(Math.max(doc.nodes.z1.size.width, doc.nodes.z1.size.depth)).toBeLessThanOrEqual(EXTENT)
    expect(new Set(shapesOf(doc).map((shape) => shape.position.x)).size).toBeGreaterThan(2)
    expect(noneOnAnother(doc)).toBe(true)
    expect(shapesOf(doc).every((shape) => pointInFootprint(doc.nodes.z1, shape.position))).toBe(true)
  })

  it.each([
    ['in no zone', fan(999)],
    ['in one zone', fan(998, 1)],
  ])('lays one shape joined to hundreds in equal cells, where the flow is a column of them: %s', (_, drawn) => {
    const { doc } = opened(drawn)
    const { width, depth } = span(doc)
    expect(Math.max(width, depth)).toBeLessThan(LAID_LIMITS.longestFlow / 2)
    expect(new Set(shapesOf(doc).map((shape) => shape.position.x)).size).toBeGreaterThan(20)
    expect(new Set(shapesOf(doc).map((shape) => shape.position.z)).size).toBeGreaterThan(20)
    expect(noneOnAnother(doc)).toBe(true)
  })

  it('keeps the flow of a chain of three hundred: rows of six, each under the end of the one before', () => {
    const { doc } = opened(chain(300))
    expect(span(doc)).toEqual({ width: 1560, depth: 9880 })
    const first = [1, 2, 3, 4, 5, 6].map((nth) => doc.nodes[`n${nth}`].position)
    expect(new Set(first.map((at) => at.z)).size).toBe(1)
    expect(first.map((at) => at.x)).toEqual([...first.map((at) => at.x)].sort((a, b) => a - b))
    expect(doc.nodes.n7.position.z).toBeGreaterThan(doc.nodes.n6.position.z)
    expect(doc.nodes.n7.position.x).toBe(doc.nodes.n6.position.x)
  })

  it.each(EVERY)('gives the same document for the same drawing twice, but for its id: %s', (_, drawn) => {
    const first = opened(drawn).doc
    const second = opened(drawn).doc
    expect(second.id).not.toBe(first.id)
    expect({ ...second, id: '' }).toEqual({ ...first, id: '' })
  })

  it.each(EVERY)('leaves nothing for a second layout to move: %s', (_, drawn) => {
    const { doc } = opened(drawn)
    expect(layoutDiagram(doc, { layerIds: [doc.layers[0].id], grid: doc.settings.gridSize, direction: drawn.direction }).moved).toEqual([])
  })

  it.each(EVERY)('makes a document that is read back with no repair: %s', (_, drawn) => {
    const { doc } = opened(drawn)
    const written = JSON.parse(JSON.stringify(doc))
    const read = parseDocument(written)
    expect([read.repairs, read.warnings, read.kept]).toEqual([0, [], []])
    expect(JSON.parse(JSON.stringify(read.doc))).toEqual(written)
  })

  it('names the shapes, zones and connectors n1, z1, e1 in the order given, on one layer', () => {
    const { doc } = opened(DEEP)
    expect(Object.keys(doc.nodes)).toEqual(['n1', 'n2', 'n3', 'n4', 'n5', 'n6', 'z1', 'z2', 'z3', 'z4', 'z5'])
    expect(Object.keys(doc.edges)).toEqual(['e1', 'e2', 'e3', 'e4'])
    expect(DEEP.shapes.map((_, at) => doc.nodes[`n${at + 1}`].label)).toEqual(['A', 'B', 'C', 'D', 'E', 'F'])
    expect(DEEP.zones.map((_, at) => [doc.nodes[`z${at + 1}`].kind, doc.nodes[`z${at + 1}`].label])).toEqual(DEEP.zones.map((zone) => ['zone', zone.label]))
    expect(doc.layers).toHaveLength(1)
    expect(new Set(Object.values(doc.nodes).map((node) => node.layerId))).toEqual(new Set([doc.layers[0].id]))
  })

  it('names the diagram as the file without its ending, and writes no key about running it', () => {
    expect(opened(chain(1), 'plan.mmd').doc.name).toBe('plan')
    expect(opened(chain(1), 'my.plan.v2.puml').doc.name).toBe('my.plan.v2')
    expect(opened(chain(1), 'plan').doc.name).toBe('plan')
    expect(carriesOldKey(opened(chain(1), 'plan.mmd').doc)).toBe(false)
  })

  it('opens a drawing with nothing in it as an empty diagram', () => {
    const { doc } = opened({ shapes: [], zones: [], connectors: [], direction: 'right' })
    expect([Object.keys(doc.nodes), Object.keys(doc.edges)]).toEqual([[], []])
  })
})

describe('a shape of a drawing that names its concept', () => {
  const NAMED: Drawn = {
    shapes: [{ kind: 'box', label: 'Rider', concept: 'c4-person' }, { kind: 'box', label: 'Rentals', concept: 'c4-container', zone: 0 }, box('Plain', 1)],
    zones: [{ label: 'Bike share', concept: 'c4-deployment-node' }, { label: 'Depot' }],
    connectors: [joins(0, 1)],
    direction: 'down',
  }

  it('is the shape that the Library adds: the outline, the colour and the id of its concept, the same in every icon set', () => {
    const { doc } = opened(NAMED)
    for (const [id, concept] of [['n1', 'c4-person'], ['n2', 'c4-container'], ['z1', 'c4-deployment-node']]) {
      for (const theme of shapeThemes()) {
        const added = createNode({ layerId: 'l1', concept, theme: theme.id })
        expect([doc.nodes[id].kind, doc.nodes[id].style, doc.nodes[id].concept, doc.nodes[id].art]).toEqual([added.kind, added.style, concept, added.art])
      }
    }
    expect(doc.nodes.n1.label).toBe('Rider')
    expect(doc.nodes.z1.kind).toBe('zone')
    expect(pointInFootprint(doc.nodes.z1, doc.nodes.n2.position)).toBe(true)
    const read = parseDocument(JSON.parse(JSON.stringify(doc)))
    expect([read.repairs, read.warnings, read.kept]).toEqual([0, [], []])
  })

  it('leaves a shape and a zone that name none as they were', () => {
    const { doc } = opened(NAMED)
    const { doc: plain } = opened({ ...NAMED, shapes: [box('Rider'), box('Rentals', 0), box('Plain', 1)], zones: [{ label: 'Bike share' }, { label: 'Depot' }] })
    expect([doc.nodes.n3.concept, doc.nodes.z2.concept]).toEqual([undefined, undefined])
    expect([doc.nodes.n3.kind, doc.nodes.n3.style, doc.nodes.n3.size]).toEqual([plain.nodes.n3.kind, plain.nodes.n3.style, plain.nodes.n3.size])
    expect(doc.nodes.z2.style).toEqual(plain.nodes.z2.style)
    expect(Object.values(plain.nodes).some((node) => node.concept !== undefined)).toBe(false)
  })

  it('is never smaller than its concept says, and grows for its label as every laid shape does', () => {
    const words = Array.from({ length: 7 }, () => 'x'.repeat(30)).join('\n')
    for (const id of ['c4-container', 'c4-database', 'c4-queue', 'c4-component', 'c4-person']) {
      const concept = conceptById(id) as NonNullable<ReturnType<typeof conceptById>>
      const least = { ...KINDS[concept.kind].size, ...concept.size }
      const size = (label: string) => opened({ shapes: [{ kind: 'box', label, concept: id }], zones: [], connectors: [], direction: 'down' }).doc.nodes.n1.size
      expect([size('Web').width, size('Web').depth]).toEqual([least.width, least.depth])
      expect(size(words).width).toBeGreaterThanOrEqual(least.width)
      expect(size(words).depth).toBeGreaterThanOrEqual(least.depth)
    }
    const container = opened({ shapes: [{ kind: 'box', label: words, concept: 'c4-container' }], zones: [], connectors: [], direction: 'down' }).doc.nodes.n1.size
    expect([container.width, container.depth]).toEqual([320, 160])
  })
})
