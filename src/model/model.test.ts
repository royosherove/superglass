import { describe, expect, it } from 'vitest'
import { inkFor, isHexColor, mix, parseHex, resolveEdgeColor, resolveStroke, resolveTextColor, toHex } from './colors'
import { CONCEPTS, createDocument, createEdge, createLayer, createNode, KINDS, resolveEdgeFlow, resolveNodeSim } from './defaults'
import {
  contentBounds,
  edgeAttachY,
  footprintBounds,
  footprintCorners,
  nodeBaseY,
  pointInFootprint,
  rotateLocal,
  sheetRect,
  snap,
  unrotateLocal,
} from './geometry'
import { isCrossLayerEdge, isNodeEditable, layerElevation, visibleEdges, visibleNodes } from './layers'

function twoLayerDoc() {
  const doc = createDocument()
  const ground = doc.layers[0]
  const top = createLayer('Top', 1)
  doc.layers.push(top)
  const a = createNode({ id: 'n_a', layerId: ground.id, x: 0, z: 0 })
  const b = createNode({ id: 'n_b', layerId: top.id, x: 300, z: 100 })
  doc.nodes[a.id] = a
  doc.nodes[b.id] = b
  const e = createEdge({ id: 'e_ab', source: a.id, target: b.id })
  doc.edges[e.id] = e
  return { doc, ground, top, a, b, e }
}

describe('colours', () => {
  it('parses and prints hex', () => {
    expect(parseHex('#fff')).toEqual({ r: 255, g: 255, b: 255 })
    expect(parseHex('#102030')).toEqual({ r: 16, g: 32, b: 48 })
    expect(toHex({ r: 16, g: 32, b: 48 })).toBe('#102030')
    expect(isHexColor('#abc')).toBe(true)
    expect(isHexColor('red')).toBe(false)
    expect(isHexColor(12)).toBe(false)
  })

  it('picks readable ink', () => {
    expect(inkFor('#000000')).toBe(inkFor('#0f2440'))
    expect(inkFor('#ffffff')).not.toBe(inkFor('#000000'))
    expect(mix('#000000', '#ffffff', 0.5)).toBe('#808080')
  })

  it('resolves auto colours against fill and background', () => {
    const { doc, a, e } = twoLayerDoc()
    a.style.fill = '#1d1f24'
    expect(resolveTextColor(a, doc.settings.background)).toBe(inkFor('#1d1f24'))
    expect(resolveStroke(a, doc.settings.background)).not.toBe('auto')
    expect(resolveEdgeColor(e, '#ffffff')).toBe(inkFor('#ffffff'))
    e.style.color = '#ff0000'
    expect(resolveEdgeColor(e, '#ffffff')).toBe('#ff0000')
    const caption = createNode({ layerId: 'x', kind: 'person' })
    expect(resolveTextColor(caption, '#0f2440')).toBe(inkFor('#0f2440'))
  })
})

describe('defaults', () => {
  it('builds nodes from kinds and concepts', () => {
    const n = createNode({ layerId: 'l', concept: 'database', theme: 'classic' })
    expect(n.kind).toBe('cylinder')
    expect(n.concept).toBe('database')
    expect(n.label).toBe('Database')
    expect(n.size).toEqual(KINDS.cylinder.size)
    const s = createNode({ layerId: 'l', concept: 'service', theme: 'classic' })
    expect(s.size.height).toBe(44)
    expect(s.size.width).toBe(KINDS.roundedBox.size.width)
  })

  it('every concept refers to a real kind and has a unique id', () => {
    const ids = new Set<string>()
    for (const c of CONCEPTS) {
      expect(KINDS[c.kind]).toBeDefined()
      expect(ids.has(c.id)).toBe(false)
      ids.add(c.id)
    }
  })

  it('resolves partial flow settings', () => {
    const n = createNode({ layerId: 'l', sim: { rate: 3 } })
    expect(resolveNodeSim(n).rate).toBe(3)
    expect(resolveNodeSim(n).routing).toBe('random')
    expect(resolveEdgeFlow(createEdge({ source: 'a', target: 'b' })).enabled).toBe(true)
  })
})

describe('layers', () => {
  it('computes elevations from the ground layer', () => {
    const { doc, ground, top } = twoLayerDoc()
    expect(layerElevation(doc, ground.id)).toBe(0)
    expect(layerElevation(doc, top.id)).toBe(doc.settings.layerSpacing)
    doc.groundLayerId = top.id
    expect(layerElevation(doc, ground.id)).toBe(-doc.settings.layerSpacing)
    expect(layerElevation(doc, 'missing')).toBe(0)
  })

  it('hides nodes and edges of hidden layers', () => {
    const { doc, top, e } = twoLayerDoc()
    expect(visibleNodes(doc)).toHaveLength(2)
    expect(visibleEdges(doc)).toHaveLength(1)
    expect(isCrossLayerEdge(doc, e)).toBe(true)
    top.visible = false
    expect(visibleNodes(doc)).toHaveLength(1)
    expect(visibleEdges(doc)).toHaveLength(0)
  })

  it('knows what is editable', () => {
    const { doc, ground, a } = twoLayerDoc()
    expect(isNodeEditable(doc, a)).toBe(true)
    ground.locked = true
    expect(isNodeEditable(doc, a)).toBe(false)
  })
})

describe('geometry', () => {
  it('rotates clockwise seen from above, and back', () => {
    const n = createNode({ layerId: 'l', rotation: 90 })
    const east = rotateLocal(n, 10, 0)
    expect(east.x).toBeCloseTo(0)
    expect(east.z).toBeCloseTo(10)
    const back = unrotateLocal(n, east.x, east.z)
    expect(back.x).toBeCloseTo(10)
    expect(back.z).toBeCloseTo(0)
  })

  it('computes footprints for rotated nodes', () => {
    const n = createNode({ layerId: 'l', x: 100, z: 50, size: { width: 200, depth: 100 }, rotation: 90 })
    const b = footprintBounds(n)
    expect(b.maxX - b.minX).toBeCloseTo(100)
    expect(b.maxZ - b.minZ).toBeCloseTo(200)
    expect(footprintCorners(n)).toHaveLength(4)
    expect(pointInFootprint(n, { x: 100, z: 140 })).toBe(true)
    expect(pointInFootprint(n, { x: 190, z: 50 })).toBe(false)
  })

  it('places nodes on their layer plus lift', () => {
    const { doc, b } = twoLayerDoc()
    b.lift = 30
    expect(nodeBaseY(doc, b)).toBe(doc.settings.layerSpacing + 30)
    expect(edgeAttachY(doc, b)).toBeGreaterThan(nodeBaseY(doc, b))
  })

  it('snaps and bounds', () => {
    expect(snap(27, 20)).toBe(20)
    expect(snap(31, 20)).toBe(40)
    expect(snap(31, 0)).toBe(31)
    const { doc } = twoLayerDoc()
    const box = contentBounds(doc)
    expect(box.min.x).toBeLessThan(0)
    expect(box.max.x).toBeGreaterThan(300)
    expect(box.max.y).toBeGreaterThan(doc.settings.layerSpacing)
    const sheet = sheetRect(doc)
    expect(Math.abs(sheet.minX % doc.settings.gridSize)).toBe(0)
    expect(sheet.maxX - sheet.minX).toBeGreaterThanOrEqual(640)
    const empty = contentBounds(createDocument())
    expect(Number.isFinite(empty.min.x)).toBe(true)
  })
})
