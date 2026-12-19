import { describe, expect, it, vi } from 'vitest'
import { buildRelief, packArtwork, parseArtwork } from '../../art'
import { footprintOutline, nodeFootprint, outlineExit, pointInOutline } from '../../geometry/outline'
import { bodyOutlines } from '../../geometry/shapes3d'
import { ZONE_DASH_FRAME, ZONE_LINE_DASH, ZONE_WALL, zoneDashPaint, zoneLineDashes } from '../../geometry/zoneWall'
import { INK_DARK, INK_LIGHT, mix } from '../../model/colors'
import { createDocument, createEdge, createLayer, createNode, KINDS } from '../../model/defaults'
import { contentOf } from '../../model/diagrams'
import { patchedHomeLoop, putHomeLoop } from '../../model/homeLoop'
import type { ArchDocument, EdgeItem, NodeItem, Vec3 } from '../../model/types'
import { homeLoops } from '../../samples/testing'
import { EDGE_LABEL } from '../../scene/edges/look'
import { artFaceSpot, captionWidth, CORNER_INSET, cornerLabelWidth, faceLabelBox, nameBox, nameOnStage, standingFaceSpot, standingSize } from '../../scene/nodes/labelLayout'
import { renderSvg } from '../svg'
import { fitText, measureText, MIN_FIT } from '../text'
import { buildFlatDiagram, connectorBox, DEFAULT_PADDING, isolateLayer, shapeExtent, standsUpright } from './build'
import { polylineLength } from './connectors'
import { flatten, pathBox } from './path'
import { labelBox, symbolSilhouette } from './symbols'
import { artworkDocument, nestedDocument, ROBOT_ART, TEST_THEME, TILE_ART, TURNS, turnedDocument } from './testDiagrams'

// These tests are about the flat model, not about routing: connectors run straight from centre to centre,
// which is also the hardest case for cutting them back to the shapes' outlines.
vi.mock('../../geometry/routing', async (original) => {
  const { edgeAttachY } = await import('../../model/geometry')
  const routeEdge = (doc: ArchDocument, edge: EdgeItem) => {
    const a = doc.nodes[edge.source.nodeId]
    const b = doc.nodes[edge.target.nodeId]
    if (!a || !b) return null
    const p0: Vec3 = { x: a.position.x, y: edgeAttachY(doc, a), z: a.position.z }
    const p1: Vec3 = { x: b.position.x, y: edgeAttachY(doc, b), z: b.position.z }
    const mid: Vec3 = { x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2, z: (p0.z + p1.z) / 2 }
    return { id: edge.id, points: [p0, p1], samples: [p0, p1], length: 1, pointAt: () => mid, tangentAt: () => ({ x: 1, y: 0, z: 0 }), labelAt: mid, sourceSide: 'e', targetSide: 'w' }
  }
  const getRoutes = (doc: ArchDocument) => {
    const routes = new Map()
    for (const edge of Object.values(doc.edges)) {
      const route = routeEdge(doc, edge)
      if (route) routes.set(edge.id, route)
    }
    return routes
  }
  // The router's own figures stay: the rule of a connector with one end on the page reads its lead from them.
  return { ...(await original<typeof import('../../geometry/routing')>()), routeEdge, getRoutes, exactRoutes: getRoutes }
})

function docWith(nodes: NodeItem[], edges: EdgeItem[] = [], base = createDocument('Test')): ArchDocument {
  for (const n of nodes) base.nodes[n.id] = n
  for (const e of edges) base.edges[e.id] = e
  return base
}

function twoLayers() {
  const doc = createDocument('Layers')
  const lower = doc.layers[0]
  const upper = createLayer('Upper', 1, 'l_upper')
  doc.layers.push(upper)
  return { doc, lower, upper }
}

describe('bounds', () => {
  it('wraps the drawing, its outlines and the padding', () => {
    const doc = createDocument()
    docWith([createNode({ id: 'a', layerId: doc.layers[0].id, x: 0, z: 0, label: '', style: { strokeWidth: 2 } })], [], doc)
    // a 160 x 80 box, half the 2-unit outline on every side, 40 units of padding
    expect(buildFlatDiagram(doc).bounds).toEqual({ x: -121, y: -81, width: 242, height: 162 })
    expect(buildFlatDiagram(doc, { padding: 0 }).bounds).toEqual({ x: -81, y: -41, width: 162, height: 82 })
  })

  it('uses the rotated extent of a turned shape', () => {
    const doc = createDocument()
    docWith([createNode({ id: 'a', layerId: doc.layers[0].id, kind: 'box', label: '', rotation: 90, style: { strokeWidth: 0 } })], [], doc)
    const { bounds } = buildFlatDiagram(doc, { padding: 0 })
    expect(bounds.width).toBeCloseTo(80, 6)
    expect(bounds.height).toBeCloseTo(160, 6)
  })

  it('gives finite bounds for a shape turned by a number beyond every angle', () => {
    const doc = createDocument()
    const node = createNode({ id: 'a', layerId: doc.layers[0].id, kind: 'box', label: 'Turned far', style: { strokeWidth: 0 } })
    docWith([{ ...node, rotation: 1e308 }], [], doc)
    const { bounds } = buildFlatDiagram(doc, { padding: 0 })
    expect([bounds.x, bounds.y, bounds.width, bounds.height].every(Number.isFinite)).toBe(true)
    // however far it is turned, a box of 160 by 80 takes no more room than its diagonal
    expect(Math.max(bounds.width, bounds.height)).toBeLessThanOrEqual(Math.hypot(160, 80) + 1e-6)
  })

  it('includes captions below shapes and connector labels', () => {
    const doc = createDocument()
    const layer = doc.layers[0].id
    docWith([createNode({ id: 'p', layerId: layer, kind: 'person', label: 'A person with a long caption', style: { strokeWidth: 0 } })], [], doc)
    const { bounds } = buildFlatDiagram(doc, { padding: 0 })
    expect(bounds.y).toBeCloseTo(-36, 6)
    expect(bounds.y + bounds.height).toBeGreaterThan(36 + 13) // footprint + at least one line of 13-unit text
    expect(bounds.width).toBeGreaterThan(64) // the caption is wider than the icon
  })

  it('is never empty', () => {
    const { bounds, layers } = buildFlatDiagram(createDocument())
    expect(layers).toHaveLength(1)
    expect(bounds.width).toBeGreaterThan(100)
    expect(bounds.height).toBeGreaterThan(100)
    const svg = renderSvg(createDocument())
    expect(svg.width).toBeGreaterThan(0)
    expect(svg.svg).toContain('<svg')
  })
})

describe('layers', () => {
  it('draws the visible layers, bottom to top, by default', () => {
    const { doc, lower, upper } = twoLayers()
    const hidden = createLayer('Hidden', 2, 'l_hidden')
    hidden.visible = false
    doc.layers.push(hidden)
    docWith(
      [
        createNode({ id: 'a', layerId: lower.id }),
        createNode({ id: 'b', layerId: upper.id }),
        createNode({ id: 'c', layerId: hidden.id }),
      ],
      [],
      doc,
    )
    const flat = buildFlatDiagram(doc)
    expect(flat.layers.map((l) => l.name)).toEqual([lower.name, 'Upper'])
    expect(flat.layers.map((l) => l.index)).toEqual([0, 1])
    expect(flat.layers.flatMap((l) => l.shapes.map((s) => s.id))).toEqual(['a', 'b'])
  })

  it('draws exactly the chosen layers, in stack order, even hidden ones', () => {
    const { doc, lower, upper } = twoLayers()
    upper.visible = false
    docWith([createNode({ id: 'a', layerId: lower.id }), createNode({ id: 'b', layerId: upper.id })], [], doc)
    expect(buildFlatDiagram(doc, { layerIds: [upper.id, lower.id] }).layers.map((l) => l.id)).toEqual([lower.id, upper.id])
    expect(buildFlatDiagram(doc, { layerIds: [upper.id] }).layers.flatMap((l) => l.shapes.map((s) => s.id))).toEqual(['b'])
    expect(buildFlatDiagram(doc, { layerIds: ['nope'] }).layers).toEqual([])
  })

  it('puts zones under everything else on their layer and keeps document order otherwise', () => {
    const doc = createDocument()
    const layer = doc.layers[0].id
    docWith(
      [
        createNode({ id: 'box1', layerId: layer }),
        createNode({ id: 'zone1', layerId: layer, kind: 'zone' }),
        createNode({ id: 'box2', layerId: layer }),
        createNode({ id: 'zone2', layerId: layer, kind: 'zone' }),
      ],
      [],
      doc,
    )
    expect(buildFlatDiagram(doc).layers[0].shapes.map((s) => s.id)).toEqual(['zone1', 'zone2', 'box1', 'box2'])
  })
})

describe('colours', () => {
  function sample(background: string) {
    const doc = createDocument()
    doc.settings.background = background
    const layer = doc.layers[0].id
    return docWith(
      [
        createNode({ id: 'text', layerId: layer, kind: 'text', label: 'Free text', x: -300 }),
        createNode({ id: 'dark', layerId: layer, label: 'On a dark fill', style: { fill: '#1d1f24' } }),
        createNode({ id: 'light', layerId: layer, label: 'On a light fill', x: 300, style: { fill: '#ffffff' } }),
        createNode({ id: 'zone', layerId: layer, kind: 'zone', label: 'Zone', z: 400 }),
        createNode({ id: 'fixed', layerId: layer, label: 'Fixed', z: 800, style: { textColor: '#ff0000', stroke: '#00ff00' } }),
      ],
      [createEdge({ id: 'auto', source: 'text', target: 'light', label: 'label' }), createEdge({ id: 'red', source: 'dark', target: 'zone', style: { color: '#e5383b' } })],
      doc,
    )
  }
  const byId = (flat: ReturnType<typeof buildFlatDiagram>) => {
    const shapes = Object.fromEntries(flat.layers.flatMap((l) => l.shapes).map((s) => [s.id, s]))
    const connectors = Object.fromEntries(flat.layers.flatMap((l) => l.connectors).map((c) => [c.id, c]))
    return { shapes, connectors }
  }

  it('writes the text of a connector in its own colour on a plate of its own colour, on a page and with none', () => {
    const doc = sample('#0f2440')
    Object.assign(doc.edges.auto.style, { textColor: '#ffe066', textBackground: '#101820' })
    for (const flat of [buildFlatDiagram(doc), buildFlatDiagram(doc, { background: null })]) {
      const label = byId(flat).connectors.auto.label
      expect(label?.color).toBe('#ffe066')
      expect(label?.plate).toMatchObject({ color: '#101820', opacity: EDGE_LABEL.flatOpacity })
    }
    // On a plate of its own colour a text that says no colour is in the ink that reads on the plate.
    delete doc.edges.auto.style.textColor
    expect(byId(buildFlatDiagram(doc)).connectors.auto.label?.color).toBe(INK_LIGHT)
    doc.edges.auto.style.textBackground = '#ffe066'
    expect(byId(buildFlatDiagram(doc)).connectors.auto.label?.color).toBe(INK_DARK)
    // A see-through connector: its text is mixed toward the page, its plate is not.
    Object.assign(doc.edges.auto.style, { textColor: '#e5383b', opacity: 0.5 })
    const faint = byId(buildFlatDiagram(doc)).connectors.auto.label
    expect(faint?.color).toBe(mix('#0f2440', '#e5383b', 0.5))
    expect(faint?.plate?.color).toBe('#ffe066')
  })

  it('draws a connector whose colours of the text are no colours as one that says neither', () => {
    const doc = sample('#0f2440')
    Object.assign(doc.edges.auto.style, { textColor: 'red', textBackground: 'none' })
    expect(byId(buildFlatDiagram(doc)).connectors.auto.label).toEqual(byId(buildFlatDiagram(sample('#0f2440'))).connectors.auto.label)
  })

  it('resolves auto inks against a dark background', () => {
    const flat = buildFlatDiagram(sample('#0f2440'))
    const { shapes, connectors } = byId(flat)
    expect(flat.background).toBe('#0f2440')
    expect(flat.ink).toBe(INK_LIGHT)
    expect(shapes.text.label?.color).toBe(INK_LIGHT) // text sits on the page
    expect(shapes.zone.label?.color).toBe(INK_LIGHT)
    expect(shapes.dark.label?.color).toBe(INK_LIGHT) // text sits on its own fill
    expect(shapes.light.label?.color).toBe(INK_DARK)
    expect(connectors.auto.color).toBe(INK_LIGHT)
    expect(connectors.auto.label?.color).toBe(INK_LIGHT)
    expect(connectors.auto.label?.plate?.color).toBe('#0f2440')
    // a label is written in its connector's colour, as on the stage; a see-through connector's is mixed toward the page
    const coloured = sample('#0f2440')
    coloured.edges.auto.style.color = '#e5383b'
    expect(byId(buildFlatDiagram(coloured)).connectors.auto.label?.color).toBe('#e5383b')
    coloured.edges.auto.style.opacity = 0.5
    const half = byId(buildFlatDiagram(coloured)).connectors.auto
    expect(half.color).toBe('#e5383b')
    expect(half.label?.color).toBe(mix('#0f2440', '#e5383b', 0.5))
    expect(connectors.red.color).toBe('#e5383b')
  })

  it('resolves auto inks against a light background', () => {
    const flat = buildFlatDiagram(sample('#f3f5f9'))
    const { shapes, connectors } = byId(flat)
    expect(flat.ink).toBe(INK_DARK)
    expect(shapes.text.label?.color).toBe(INK_DARK)
    expect(shapes.zone.label?.color).toBe(INK_DARK)
    expect(shapes.dark.label?.color).toBe(INK_LIGHT)
    expect(shapes.light.label?.color).toBe(INK_DARK)
    expect(connectors.auto.color).toBe(INK_DARK)
  })

  it('lets the caller override the background', () => {
    const doc = sample('#0f2440')
    const flat = buildFlatDiagram(doc, { background: '#ffffff' })
    expect(flat.background).toBe('#ffffff')
    expect(byId(flat).connectors.auto.color).toBe(INK_DARK)
  })

  it('resolves auto inks against white when the page is transparent', () => {
    const flat = buildFlatDiagram(sample('#0f2440'), { background: null })
    const { shapes, connectors } = byId(flat)
    expect(flat.background).toBeNull()
    expect(flat.inkBackground).toBe('#ffffff')
    expect(shapes.text.label?.color).toBe(INK_DARK)
    expect(connectors.auto.color).toBe(INK_DARK)
    expect(connectors.auto.label?.plate?.color).toBe('#ffffff')
  })

  it('keeps explicit colours and derives outlines from fills', () => {
    const { shapes } = byId(buildFlatDiagram(sample('#0f2440')))
    expect(shapes.fixed.label?.color).toBe('#ff0000')
    expect(shapes.fixed.stroke).toBe('#00ff00')
    expect(shapes.light.stroke).toBe('#949494') // white darkened by 42%
    expect(shapes.light.fill).toBe('#ffffff')
    expect(shapes.text.stroke).toBeNull()
    expect(shapes.text.parts).toEqual([])
  })

  it('fades a zone through its fill and any other shape as a whole', () => {
    const doc = createDocument()
    const layer = doc.layers[0].id
    docWith([createNode({ id: 'zone', layerId: layer, kind: 'zone' }), createNode({ id: 'box', layerId: layer, style: { opacity: 0.5 } })], [], doc)
    const { shapes } = byId(buildFlatDiagram(doc))
    expect(shapes.zone.opacity).toBe(1)
    expect(shapes.zone.fillOpacity).toBeCloseTo(0.16, 6)
    const [wall, floor] = shapes.zone.parts
    expect(floor.stroke).not.toBeNull()
    expect(floor.dash).toBeNull() // a solid outline, as on the stage
    expect(floor.fillOpacity).toBeUndefined()
    // Under the floor the wall's band: as strong as the stage paints the wall, with no line of its own.
    expect([wall.role, wall.fill, wall.stroke, wall.fillOpacity]).toEqual(['wall', floor.fill, null, 0.38])
    expect(shapes.box.opacity).toBe(0.5)
    expect(shapes.box.fillOpacity).toBe(1)
    expect(shapes.box.parts[0].dash).toBeNull()
  })
})

describe('labels', () => {
  it('centres face labels and wraps them inside the shape', () => {
    const doc = createDocument()
    docWith([createNode({ id: 'a', layerId: doc.layers[0].id, label: 'Person writing code for the new pull request' })], [], doc)
    const label = buildFlatDiagram(doc).layers[0].shapes[0].label
    expect(label).toMatchObject({ x: 0, y: 0, align: 'middle', valign: 'middle', fontSize: 15, bold: true, maxWidth: 144 })
    expect(label?.lines).toEqual(['Person writing code for', 'the new pull request'])
    for (const line of label?.lines ?? []) expect(measureText(line, 15, true)).toBeLessThanOrEqual(144)
    expect(label?.height).toBeCloseTo(2 * 18, 6)
    expect(label?.text).toBe('Person writing code for the new pull request')
  })

  it('shrinks a label that would not fit on its shape, as the app does', () => {
    const doc = createDocument()
    const text = 'A much longer label that cannot possibly fit on a box of this size at the usual font size'
    docWith([createNode({ id: 'a', layerId: doc.layers[0].id, label: text }), createNode({ id: 't', layerId: doc.layers[0].id, kind: 'text', x: 400, label: text })], [], doc)
    const [box, free] = buildFlatDiagram(doc).layers[0].shapes
    expect(box.label?.fontSize).toBeLessThan(15)
    expect(box.label?.fontSize).toBeGreaterThanOrEqual(9 - 1e-9) // never below 60%
    // … and says so, for exports that hold small names at a size that can be read: this one must stay on its shape
    expect(box.label?.shrunk).toBe(true)
    expect(free.label?.shrunk).toBeUndefined()
    expect(box.label?.lineHeight).toBeCloseTo((box.label?.fontSize ?? 0) * 1.2, 6)
    for (const line of box.label?.lines ?? []) expect(measureText(line, box.label?.fontSize ?? 0, true)).toBeLessThanOrEqual(144)
    // free text is never shrunk: it keeps its size and simply runs on
    expect(free.label?.fontSize).toBe(20)
    expect(free.label?.lines.length).toBeGreaterThan(3)
  })

  it('puts captions below and zone titles in the corner', () => {
    const doc = createDocument()
    const layer = doc.layers[0].id
    docWith([createNode({ id: 'p', layerId: layer, kind: 'person', label: 'person' }), createNode({ id: 'z', layerId: layer, kind: 'zone', label: 'Boundary' })], [], doc)
    const [zone, person] = buildFlatDiagram(doc).layers[0].shapes
    expect(person.label).toMatchObject({ x: 0, align: 'middle', valign: 'top' })
    expect(person.label?.y).toBeGreaterThan(person.height / 2)
    expect(zone.label).toMatchObject({ align: 'start', valign: 'top' })
    expect(zone.label?.x).toBeGreaterThan(-zone.width / 2)
    expect(zone.label?.x).toBeLessThan(-zone.width / 2 + 20)
    expect(zone.label?.y).toBeLessThan(-zone.height / 2 + 20)
  })

  it('has no label for empty text, and names shapes after their label or kind', () => {
    const doc = createDocument()
    const layer = doc.layers[0].id
    docWith([createNode({ id: 'a', layerId: layer, label: '  \n ' }), createNode({ id: 'b', layerId: layer, kind: 'cylinder', label: 'Orders\ndatabase' })], [], doc)
    const [a, b] = buildFlatDiagram(doc).layers[0].shapes
    expect(a.label).toBeNull()
    expect(a.name).toBe('Rounded box')
    expect(b.label?.lines).toEqual(['Orders', 'database'])
    expect(b.name).toBe('Orders database')
  })

  it('carries pictures on their card, fitted and never stretched, and their captions', () => {
    const doc = createDocument()
    // a picture twice as wide as it is deep (the first bytes of a PNG say so), in shapes of three proportions
    const header = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 2, 0x58, 0, 0, 1, 0x2c, 8, 6, 0, 0, 0]
    const src = `data:image/png;base64,${Buffer.from(header).toString('base64')}`
    const picture = (id: string, width: number, depth: number, imageSrc = src) =>
      createNode({ id, layerId: doc.layers[0].id, kind: 'image', label: 'Logo', imageSrc, size: { width, depth, height: 4 } })
    docWith([picture('same', 200, 100), picture('square', 160, 160), picture('tall', 80, 240), picture('unknown', 200, 100, 'data:image/png;base64,AAAA')], [], doc)
    const [same, square, tall, unknown] = buildFlatDiagram(doc).layers[0].shapes

    for (const shape of [same, square, tall]) {
      const image = shape.image as NonNullable<typeof shape.image>
      expect(image.href).toBe(src)
      expect(image.fitted).toBe(true)
      // its own proportions, centred, and inside the shape with a little of the card showing all round
      expect(image.width / image.height, shape.id).toBeCloseTo(2, 9)
      expect([image.x + image.width / 2, image.y + image.height / 2], shape.id).toEqual([0, 0])
      expect(image.width, shape.id).toBeLessThan(shape.width)
      expect(image.height, shape.id).toBeLessThan(shape.height)
    }
    // the room is the slab's flat top less the stage's margin: here 0.88 + 0.6 from every edge
    expect(same.image?.height).toBeCloseTo(100 - 2 * 1.48, 9)
    expect(square.image?.width).toBeCloseTo(160 - 2 * 1.48, 9)
    expect(square.image?.height).toBeCloseTo((160 - 2 * 1.48) / 2, 9)
    expect(tall.image?.width).toBeCloseTo(80 - 2 * 1.48, 9)

    // a picture whose size cannot be read gets the whole room; whatever draws it fits it
    expect(unknown.image).toEqual({ href: 'data:image/png;base64,AAAA', x: -98.52, y: -48.52, width: 197.04, height: 97.04, fitted: false })

    // the card under the picture: the slab in the shape's fill (no outline by default)
    for (const shape of [same, square, tall, unknown]) {
      expect(shape.parts.map((p) => [p.role, p.fill, p.stroke]), shape.id).toEqual([['frame', shape.fill, null]])
    }
    const shape = same
    expect(shape.label?.valign).toBe('top')
  })
})

describe('a word that is wider than its line', () => {
  const LONG = 'Pneumonoultramicroscopicsilicovolcanoconiosis'

  it('stands on one line under a picture shape 140 wide, in a block as wide as the word', () => {
    const doc = createDocument()
    docWith([createNode({ id: 'p', layerId: doc.layers[0].id, kind: 'image', label: 'Compliance', size: { width: 140, depth: 100, height: 4 }, style: { fontSize: 36 } })], [], doc)
    const label = buildFlatDiagram(doc).layers[0].shapes[0].label
    const word = measureText('Compliance', 36, label?.bold)
    expect(label?.maxWidth).toBe(140)
    expect(word).toBeGreaterThan(140)
    expect(label?.lines).toEqual(['Compliance'])
    expect(label?.width).toBeCloseTo(word, 9)
    expect(label?.fontSize).toBe(36)
  })

  it('stands on one line in the title of a zone and in the label of a connector', () => {
    const doc = createDocument()
    const layerId = doc.layers[0].id
    const shapes = [createNode({ id: 'z', layerId, kind: 'zone', label: LONG, style: { fontSize: 36 } }), createNode({ id: 'a', layerId, z: 600 }), createNode({ id: 'b', layerId, x: 600, z: 600 })]
    docWith(shapes, [createEdge({ id: 'e', source: 'a', target: 'b', label: LONG })], doc)
    const layer = buildFlatDiagram(doc).layers[0]
    for (const label of [layer.shapes.find((shape) => shape.id === 'z')?.label, layer.connectors[0].label]) {
      const word = measureText(LONG, label?.fontSize ?? 0, label?.bold, label?.italic)
      expect(word).toBeGreaterThan(label?.maxWidth ?? Infinity)
      expect(label?.lines).toEqual([LONG])
      expect(label?.width).toBeCloseTo(word, 9)
    }
  })

  it('is whole on the face of a box at the smallest letters where no size gives it room, and a shorter word shrinks there until it has room', () => {
    const doc = createDocument()
    const layerId = doc.layers[0].id
    docWith([createNode({ id: 'a', layerId, label: LONG }), createNode({ id: 'b', layerId, x: 400, label: 'Compliance', style: { fontSize: 36 } })], [], doc)
    const [whole, shrunk] = buildFlatDiagram(doc).layers[0].shapes.map((shape) => shape.label)
    const room = labelBox('box', doc.nodes.a.size.width, doc.nodes.a.size.depth, 15)
    expect({ fontSize: whole?.fontSize, lines: whole?.lines }).toEqual(fitText(LONG, 15, room.width, room.height, true, { wholeWords: true }))
    expect(whole?.lines).toEqual([LONG])
    expect(whole?.fontSize).toBeCloseTo(15 * MIN_FIT, 6)
    expect(whole?.width).toBeGreaterThan(room.width)
    expect(shrunk?.lines).toEqual(['Compliance'])
    expect(shrunk?.fontSize).toBeLessThan(36)
    expect(shrunk?.width).toBeLessThanOrEqual(shrunk?.maxWidth ?? 0)
  })
})

describe('connectors', () => {
  it('cuts a connector back to the outlines of the shapes it joins', () => {
    const doc = createDocument()
    const layer = doc.layers[0].id
    const a = createNode({ id: 'a', layerId: layer, x: 0, z: 0 })
    const b = createNode({ id: 'b', layerId: layer, kind: 'diamond', x: 400, z: 300 })
    docWith([a, b], [createEdge({ id: 'e', source: 'a', target: 'b' })], doc)
    const connector = buildFlatDiagram(doc).layers[0].connectors[0]
    const start = connector.points[0]
    const end = connector.points[connector.points.length - 1]

    const exitA = outlineExit(footprintOutline('roundedBox', 160, 80), 400, 300)
    expect(start.x).toBeCloseTo(exitA.x, 2)
    expect(start.y).toBeCloseTo(exitA.z, 2)
    const exitB = outlineExit(footprintOutline('diamond', b.size.width, b.size.depth), -400, -300)
    expect(end.x).toBeCloseTo(400 + exitB.x, 2)
    expect(end.y).toBeCloseTo(300 + exitB.z, 2)
    expect(polylineLength(connector.points)).toBeLessThan(500)
    expect(connector.name).toBe('Box to Decision')
  })

  it('stops at the drawn can, which is wider than a cylinder’s round footprint', () => {
    const doc = createDocument()
    const layer = doc.layers[0].id
    const a = createNode({ id: 'a', layerId: layer, x: -400, z: -330 })
    const b = createNode({ id: 'b', layerId: layer, kind: 'cylinder', x: 0, z: 0 })
    docWith([a, b], [createEdge({ id: 'e', source: 'a', target: 'b' })], doc)
    const end = buildFlatDiagram(doc).layers[0].connectors[0].points.at(-1)!
    const local = { x: end.x, z: end.y }
    expect(pointInOutline(footprintOutline('cylinder', 120, 120), local)).toBe(false) // outside the circle …
    const silhouette = symbolSilhouette('cylinder', 120, 120)
    const inward = { x: local.x * 0.98, z: local.z * 0.98 }
    const outward = { x: local.x * 1.02, z: local.z * 1.02 }
    expect(pointInOutline(silhouette, inward)).toBe(true) // … exactly on the edge of the can
    expect(pointInOutline(silhouette, outward)).toBe(false)
  })

  it('keeps a turned can and a turned standing figure upright with their names level, and connectors stop at the upright symbol', () => {
    const doc = createDocument()
    const layer = doc.layers[0].id
    const can = createNode({ id: 'can', layerId: layer, kind: 'cylinder', x: 0, z: 0, label: 'Database', rotation: 45, size: { width: 160, depth: 100 } })
    const user = createNode({ id: 'user', layerId: layer, kind: 'actor', x: 400, z: 0, label: 'User', rotation: 45 })
    const box = createNode({ id: 'box', layerId: layer, kind: 'box', x: 0, z: 300, label: 'Box', rotation: 45 })
    const from = createNode({ id: 'from', layerId: layer, x: -500, z: 0 })
    docWith([can, user, box, from], [createEdge({ id: 'e', source: 'from', target: 'can' })], doc)
    const flat = buildFlatDiagram(doc)
    const [a, b, c] = flat.layers[0].shapes
    // the symbols stand as they do unturned; every other kind turns its body
    expect([a.rotation, b.rotation, c.rotation]).toEqual([0, 0, 45])
    // the can is drawn in the room its turned shape takes: 160 by 100 at 45 degrees is as wide as it is deep
    const side = Math.hypot(160, 100) / Math.SQRT2
    expect(a.width).toBeCloseTo(side, 9)
    expect(a.height).toBeCloseTo(side, 9)
    // the connector ends on the upright can's west side, not where a can lying at 45 degrees would be
    const end = flat.layers[0].connectors[0].points.at(-1)!
    const silhouette = symbolSilhouette('cylinder', side, side)
    expect(pointInOutline(silhouette, { x: end.x + 0.5, z: end.y })).toBe(true)
    expect(pointInOutline(silhouette, { x: end.x - 0.5, z: end.y })).toBe(false)
    expect(end.x).toBeCloseTo(-side / 2, 0)
    // the level name is counted in what the shape takes up: the figure's caption hangs centred under it
    const extent = shapeExtent(b)
    expect(b.cx - extent.minX).toBeCloseTo(extent.maxX - b.cx, 6)
    expect(extent.maxY).toBeGreaterThan(shapeExtent({ ...b, label: null }).maxY)
  })

  it('draws a turned can where the stage shows its shape, and ends connectors on it', () => {
    const doc = createDocument()
    const layer = doc.layers[0].id
    // a long can, 240 by 100, turned a quarter turn: on the stage it is 100 wide and 240 deep
    const can = createNode({ id: 'can', layerId: layer, kind: 'cylinder', x: 0, z: 0, label: 'Database', rotation: 90, size: { width: 240, depth: 100 } })
    const above = createNode({ id: 'above', layerId: layer, x: 0, z: -400 })
    const beside = createNode({ id: 'beside', layerId: layer, x: -400, z: 0 })
    docWith([can, above, beside], [createEdge({ id: 'down', source: 'above', target: 'can' }), createEdge({ id: 'across', source: 'beside', target: 'can' })], doc)
    const flat = buildFlatDiagram(doc)
    const shape = flat.layers[0].shapes[0]
    expect([shape.width, shape.height, shape.rotation]).toEqual([100, 240, 0])
    // the can itself stays in that room, with half its outline over the edge
    const half = shape.strokeWidth / 2
    const room = shapeExtent({ ...shape, label: null })
    expect([room.minX, room.minY, room.maxX, room.maxY].map((v) => Number(v.toFixed(6)))).toEqual([-50 - half, -120 - half, 50 + half, 120 + half])
    // … and so does its name, level on the body of the can
    const whole = shapeExtent(shape)
    expect([whole.minX, whole.minY, whole.maxX, whole.maxY].map((v) => Number(v.toFixed(6)))).toEqual([-50 - half, -120 - half, 50 + half, 120 + half])
    // the connector from above reaches the top of the can, the one from the west its side
    const [down, across] = flat.layers[0].connectors
    expect(down.points.at(-1)!.y).toBeCloseTo(-120, 0)
    expect(across.points.at(-1)!.x).toBeCloseTo(-50, 0)
    // a half turn leaves the can as it is, and so does no turn at all
    for (const rotation of [0, 180, -180, 360]) {
      doc.nodes.can = { ...can, rotation }
      const [same] = buildFlatDiagram(doc).layers[0].shapes
      expect([same.width, same.height], String(rotation)).toEqual([240, 100])
    }
    // the mark of a diagram inside hangs on the can as it is drawn
    doc.nodes.can = { ...can, explodesTo: 'g_inner' }
    doc.diagrams = { g_inner: { id: 'g_inner', name: 'Inner', ...contentOf(createDocument('Inner')) } }
    const marked = buildFlatDiagram(doc).layers[0].shapes[0]
    expect(marked.inside!.x).toBeGreaterThan(0)
    expect(marked.inside!.x).toBeLessThan(50)
    expect(marked.inside!.y).toBeLessThan(-80)
  })

  it('respects rotation when cutting', () => {
    const doc = createDocument()
    const layer = doc.layers[0].id
    // a 160 x 80 box turned a quarter turn is 80 wide: a horizontal connector leaves it at x = 40
    docWith(
      [createNode({ id: 'a', layerId: layer, kind: 'box', rotation: 90 }), createNode({ id: 'b', layerId: layer, kind: 'box', x: 400 })],
      [createEdge({ id: 'e', source: 'a', target: 'b' })],
      doc,
    )
    const { points } = buildFlatDiagram(doc).layers[0].connectors[0]
    expect(points[0].x).toBeCloseTo(40, 2)
    expect(points.at(-1)!.x).toBeCloseTo(320, 2)
  })

  it('includes a connector whole only when both ends are on included layers, and draws it with the upper one', () => {
    const { doc, lower, upper } = twoLayers()
    docWith(
      [
        createNode({ id: 'a', layerId: lower.id, x: 0 }),
        createNode({ id: 'b', layerId: lower.id, x: 300 }),
        createNode({ id: 'c', layerId: upper.id, x: 600 }),
      ],
      [createEdge({ id: 'same', source: 'a', target: 'b' }), createEdge({ id: 'cross', source: 'c', target: 'b' })],
      doc,
    )
    const all = buildFlatDiagram(doc)
    expect(all.layers[0].connectors.map((c) => c.id)).toEqual(['same'])
    expect(all.layers[1].connectors.map((c) => c.id)).toEqual(['cross'])
    expect(all.layers[1].connectors[0].crossLayer).toBe(true)

    const lowerOnly = buildFlatDiagram(doc, { layerIds: [lower.id] })
    expect(lowerOnly.layers[0].connectors.map((c) => c.id)).toEqual(['same'])

    upper.visible = false
    expect(buildFlatDiagram(doc).layers.flatMap((l) => l.connectors.filter((c) => !c.pieces).map((c) => c.id))).toEqual(['same'])
  })

  describe('with one end on an included layer', () => {
    /** `a` and `b` on the lower layer, `c` on the upper; `same` joins a and b, `down` runs from c to b, `up` from a to c. */
    function crossing() {
      const { doc, lower, upper } = twoLayers()
      docWith(
        [createNode({ id: 'a', layerId: lower.id, x: 0 }), createNode({ id: 'b', layerId: lower.id, x: 300 }), createNode({ id: 'c', layerId: upper.id, x: 700 })],
        [
          createEdge({ id: 'same', source: 'a', target: 'b' }),
          createEdge({ id: 'down', source: 'c', target: 'b', label: 'reads' }),
          createEdge({ id: 'up', source: 'a', target: 'c', style: { arrowEnd: 'none' } }),
        ],
        doc,
      )
      return { doc, lower, upper }
    }

    it('is drawn from the shape on the page as pieces that fade, with that shape’s layer, marked as crossing layers', () => {
      const { doc, upper } = crossing()
      upper.visible = false
      const flat = buildFlatDiagram(doc)
      expect(flat.layers).toHaveLength(1)
      expect(flat.layers[0].connectors.map((c) => c.id)).toEqual(['same', 'down', 'up'])
      const [, down, up] = flat.layers[0].connectors
      expect(down.crossLayer && up.crossLayer).toBe(true)
      // Shown at its target: the pieces run toward `b`, fainter first, and the last carries the arrowhead at the shape.
      const line = down.pieces!.filter((piece) => !piece.name.endsWith('(head)'))
      expect(line.length).toBeGreaterThan(1)
      expect(line[0].opacity).toBeLessThan(line[line.length - 1].opacity)
      expect(line[line.length - 1].endHead).toBe('arrow')
      // Nothing of it is drawn as far as the shape that is not on the page.
      const c = doc.nodes.c.position.x
      for (const piece of [...down.pieces!, ...up.pieces!]) for (const point of piece.points) expect(point.x).toBeLessThan(c - 100)
      // The shape itself is not drawn, and stands in only to end the path at its outline.
      expect(flat.layers[0].shapes.map((s) => s.id)).toEqual(['a', 'b'])
    })

    it('grows the page for it: no piece of it, and no arrowhead in flight, lies outside the bounds', () => {
      const { doc, upper } = crossing()
      upper.visible = false
      const flat = buildFlatDiagram(doc)
      const { x, y, width, height } = flat.bounds
      const pieces = flat.layers.flatMap((l) => l.connectors).flatMap((c) => c.pieces ?? [])
      expect(pieces.length).toBeGreaterThan(8)
      for (const piece of pieces) {
        const box = connectorBox(piece)
        expect(box.minX, piece.name).toBeGreaterThanOrEqual(x)
        expect(box.minY, piece.name).toBeGreaterThanOrEqual(y)
        expect(box.maxX, piece.name).toBeLessThanOrEqual(x + width)
        expect(box.maxY, piece.name).toBeLessThanOrEqual(y + height)
      }
      // Without the two that fade the page is narrower: `up` runs out to the east of the last shape that is drawn.
      delete doc.edges.down
      delete doc.edges.up
      expect(buildFlatDiagram(doc).bounds.width).toBeLessThan(width)
    })

    it('with every layer on the page the bounds are what they always were: the shapes and the connectors, padded', () => {
      const { doc } = crossing()
      const flat = buildFlatDiagram(doc)
      const boxes = flat.layers.flatMap((l) => [...l.shapes.map(shapeExtent), ...l.connectors.map(connectorBox)])
      const [minX, minY] = [Math.min(...boxes.map((b) => b.minX)), Math.min(...boxes.map((b) => b.minY))]
      const [maxX, maxY] = [Math.max(...boxes.map((b) => b.maxX)), Math.max(...boxes.map((b) => b.maxY))]
      expect(flat.bounds).toEqual({ x: minX - DEFAULT_PADDING, y: minY - DEFAULT_PADDING, width: maxX - minX + 2 * DEFAULT_PADDING, height: maxY - minY + 2 * DEFAULT_PADDING })
    })

    it.each([
      ['open', true],
      ['closed', false],
    ])('is not drawn on a page of a layer asked for by name, the other layer’s eye %s', (_eye, visible) => {
      const { doc, lower, upper } = crossing()
      upper.visible = visible
      expect(buildFlatDiagram(doc, { layerIds: [lower.id] }).layers[0].connectors.map((c) => c.id)).toEqual(['same'])
    })

    it('leaves a page of a layer asked for by name as large as that layer: the bounds of the drawing without the other layer’s shape', () => {
      const { doc, lower } = crossing()
      const { bounds } = buildFlatDiagram(doc, { layerIds: [lower.id] })
      delete doc.edges.down
      delete doc.edges.up
      delete doc.nodes.c
      expect(bounds).toEqual(buildFlatDiagram(doc).bounds)
    })

    it('is left out of a page of one layer, as every connector between layers is', () => {
      const { doc, lower, upper } = crossing()
      upper.visible = false
      expect(isolateLayer(buildFlatDiagram(doc), lower.id).layers[0].connectors.map((c) => c.id)).toEqual(['same'])
    })

    it('is whole again with every layer on the page: no pieces', () => {
      const { doc } = crossing()
      expect(buildFlatDiagram(doc).layers.flatMap((l) => l.connectors).some((c) => c.pieces)).toBe(false)
    })

    it('with “show only” on is drawn only where both its shapes are among those shown', () => {
      const { doc, upper } = crossing()
      upper.visible = false
      const ids = (shownNodeIds: string[]) => buildFlatDiagram(doc, { shownNodeIds }).layers.flatMap((l) => l.connectors.map((c) => c.id))
      expect(ids(['a', 'b', 'c'])).toEqual(['same', 'down', 'up'])
      expect(ids(['a', 'b'])).toEqual(['same'])
      expect(ids(['b', 'c'])).toEqual(['down'])
    })

    it('draws nothing of a connector with neither end on the page', () => {
      const { doc, lower, upper } = crossing()
      lower.visible = false
      upper.visible = false
      expect(buildFlatDiagram(doc).layers).toEqual([])
    })
  })

  it('isolates a layer in the frame of the whole diagram', () => {
    const { doc, lower, upper } = twoLayers()
    docWith(
      [createNode({ id: 'a', layerId: lower.id, x: 0 }), createNode({ id: 'b', layerId: upper.id, x: 600 }), createNode({ id: 'c', layerId: upper.id, x: 900 })],
      [createEdge({ id: 'cross', source: 'a', target: 'b' }), createEdge({ id: 'upper', source: 'b', target: 'c' })],
      doc,
    )
    const all = buildFlatDiagram(doc)
    const top = isolateLayer(all, upper.id)
    expect(top.bounds).toEqual(all.bounds)
    expect(top.layers.map((l) => l.id)).toEqual([upper.id])
    expect(top.layers[0].shapes.map((s) => s.id)).toEqual(['b', 'c'])
    expect(top.layers[0].connectors.map((c) => c.id)).toEqual(['upper'])
    expect(isolateLayer(all, lower.id).layers[0].connectors).toEqual([])
  })

  it('leaves out a connector to the zone its shape lies in and one that has lost an end', () => {
    const { doc, lower, upper } = twoLayers()
    docWith(
      [
        createNode({ id: 'a', layerId: lower.id }),
        createNode({ id: 'above', layerId: upper.id }), // straight above `a`: that connector is drawn, as a short line at `above`
        createNode({ id: 'inside', layerId: lower.id, kind: 'zone', size: { width: 600, depth: 400 } }),
      ],
      [
        createEdge({ id: 'riser', source: 'a', target: 'above', label: 'riser' }),
        createEdge({ id: 'swallowed', source: 'a', target: 'inside' }), // `a` lies wholly inside the zone
        createEdge({ id: 'dangling', source: 'a', target: 'gone' }),
      ],
      doc,
    )
    expect(buildFlatDiagram(doc).layers.flatMap((l) => l.connectors.map((c) => c.id))).toEqual(['riser'])
  })

  it('carries style, heads and a label on the visible part of the path', () => {
    const doc = createDocument()
    const layer = doc.layers[0].id
    docWith(
      [createNode({ id: 'a', layerId: layer, kind: 'box', x: 0 }), createNode({ id: 'b', layerId: layer, kind: 'box', x: 400 })],
      [createEdge({ id: 'e', source: 'a', target: 'b', label: 'calls', style: { dash: 'dashed', width: 4, arrowStart: 'dot', arrowEnd: 'arrow', opacity: 0.5, color: '#2f5fd0' } })],
      doc,
    )
    const c = buildFlatDiagram(doc).layers[0].connectors[0]
    expect(c).toMatchObject({ dash: 'dashed', width: 4, startHead: 'dot', endHead: 'arrow', opacity: 0.5, color: '#2f5fd0', crossLayer: false })
    expect(c.points).toHaveLength(2)
    expect(c.points[0].x).toBeCloseTo(80, 3)
    expect(c.points[1].x).toBeCloseTo(320, 3)
    expect(c.points.map((p) => p.y)).toEqual([0, 0])
    expect(c.label).toMatchObject({ text: 'calls', lines: ['calls'], x: 200, y: 0, bold: false })
    expect(c.label?.plate).toBeDefined()
  })

  it('the plate of a connector label and of a text of a loop has the padding, the corners and the line height of the stage', () => {
    const doc = homeLoops()
    putHomeLoop(doc, patchedHomeLoop(doc, 'h_east', { outLabel: 'retry' })!)
    doc.edges.e = createEdge({ id: 'e', source: 'n_home', target: 'n_north', label: 'calls' })
    const [layer] = buildFlatDiagram(doc).layers
    const labels = [layer.connectors[0].label, ...layer.homeLoops.flatMap((loop) => loop.labels ?? [])]
    expect(labels.map((label) => label?.text)).toEqual(['calls', 'retry'])
    for (const label of labels) {
      expect(label?.plate).toMatchObject({ padX: EDGE_LABEL.padX, padY: EDGE_LABEL.padY, radius: EDGE_LABEL.cornerRadius, opacity: EDGE_LABEL.flatOpacity })
      expect(label?.lineHeight).toBe(label!.fontSize * EDGE_LABEL.lineHeight)
    }
  })

  it('moves a label that would sit inside a shape to the middle of the visible path', () => {
    const doc = createDocument()
    const layer = doc.layers[0].id
    // The big box swallows the midpoint between the two centres (where the mock router puts the label).
    docWith(
      [createNode({ id: 'a', layerId: layer, kind: 'box', x: 0, size: { width: 600, depth: 80 } }), createNode({ id: 'b', layerId: layer, kind: 'box', x: 500, size: { width: 100, depth: 80 } })],
      [createEdge({ id: 'e', source: 'a', target: 'b', label: 'next' })],
      doc,
    )
    const c = buildFlatDiagram(doc).layers[0].connectors[0]
    expect(c.points[0].x).toBeCloseTo(300, 2)
    expect(c.points.at(-1)!.x).toBeCloseTo(450, 2)
    expect(c.label?.x).toBeCloseTo(375, 2)
  })
})

describe('a connector between two shapes that stand one over the other on two layers', () => {
  type Joined = Partial<Parameters<typeof createEdge>[0]>
  /** "Draft" on the lower layer and "Writer" on the upper one, `dx` to its right, joined by `edges` (one from Writer down, unless said). */
  function stacked(dx = 0, edges: Joined[] = [{}]) {
    const { doc, lower, upper } = twoLayers()
    docWith(
      [createNode({ id: 'below', layerId: lower.id, label: 'Draft' }), createNode({ id: 'above', layerId: upper.id, x: dx, label: 'Writer' })],
      edges.map((edge, at) => createEdge({ id: `down${at}`, source: 'above', target: 'below', ...edge })),
      doc,
    )
    return { doc, lower, upper }
  }
  const connectorsOf = (doc: ArchDocument) => buildFlatDiagram(doc).layers.flatMap((l) => l.connectors)
  const meet = (a: ReturnType<typeof connectorBox>, b: ReturnType<typeof connectorBox>) => a.minX < b.maxX && b.minX < a.maxX && a.minY < b.maxY && b.minY < a.maxY

  it.each([
    ['straight over it', 0],
    ['partly over it, where the line would lie under both', 60],
  ])('is drawn as a short line at the upper shape that ends at the name of the other layer: %s', (_, dx) => {
    const { doc, lower } = stacked(dx)
    const flat = buildFlatDiagram(doc)
    expect(flat.layers[0].connectors).toEqual([])
    expect(flat.layers[1].connectors).toHaveLength(1)
    const [line] = flat.layers[1].connectors
    expect(line).toMatchObject({ id: 'down0', name: 'Writer to Draft', sourceId: 'above', targetId: 'below', crossLayer: true, upright: true })
    expect(line).toMatchObject({ width: 2.5, dash: 'solid', opacity: 1, startHead: 'none', endHead: 'arrow' })
    // from the outline of the upper box, on its north side, straight out into the air: its arrowhead and 28 units of bare line
    expect(line.points).toHaveLength(2)
    expect(line.points[0].y).toBeCloseTo(-40, 1)
    expect(line.points.map((p) => p.x)).toEqual([dx, dx])
    expect(line.points[0].y - line.points[1].y).toBeCloseTo(28 + 13, 6)
    // the name of the lower layer stands beyond the free end, clear of it
    expect(line.label).toMatchObject({ lines: [lower.name], x: dx, align: 'middle', valign: 'middle' })
    expect(line.label!.y + line.label!.height / 2 + line.label!.plate!.padY).toBeCloseTo(line.points[1].y - 4, 6)
  })

  it('runs the short line as its connector runs, so each line end stays at its own end', () => {
    const { doc } = stacked(0, [{ source: 'below', target: 'above', style: { arrowStart: 'bar', arrowEnd: 'dot' } }])
    const [line] = connectorsOf(doc)
    expect(line).toMatchObject({ name: 'Draft to Writer', sourceId: 'below', targetId: 'above', startHead: 'bar', endHead: 'dot' })
    // it ends at the outline of the upper shape, and begins in the air, where its bar lies against no shape
    expect(line.points[1].y).toBeCloseTo(-40, 1)
    expect(line.points[0].y).toBeLessThan(-70)
    expect(line.startFacing).toBeUndefined()
  })

  it('says the connector’s own label and under it the name of the layer', () => {
    const { doc, lower } = stacked(0, [{ label: 'checks' }])
    expect(connectorsOf(doc)[0].label).toMatchObject({ text: `checks\n${lower.name}`, lines: ['checks', lower.name] })
  })

  it('names a layer that has no name as the title of its page does', () => {
    const { doc, lower } = stacked()
    lower.name = ''
    expect(connectorsOf(doc)[0].label?.lines).toEqual(['Layer'])
  })

  it('keeps two short lines at one shape apart and off a shape that stands near it', () => {
    const { doc, upper } = stacked(0, [{}, { label: 'reads' }])
    const [first, second] = connectorsOf(doc)
    // north, then west
    expect(first.points[1].y).toBeLessThan(-40)
    expect(second.points[1].x).toBeLessThan(-80)
    expect(meet(connectorBox(first), connectorBox(second))).toBe(false)

    // a box 50 units north of the upper shape: the first line leaves on the west side, the second on the east side
    docWith([createNode({ id: 'beyond', layerId: upper.id, z: -130, label: 'Review' })], [], doc)
    const flat = buildFlatDiagram(doc)
    const beyond = shapeExtent(flat.layers[1].shapes.find((s) => s.id === 'beyond')!)
    const [west, east] = flat.layers.flatMap((l) => l.connectors)
    expect(west.points[1].x).toBeLessThan(-80)
    expect(east.points[1].x).toBeGreaterThan(80)
    expect(east.points.map((p) => p.y)).toEqual([0, 0])
    for (const line of [west, east]) expect(meet(connectorBox(line), beyond)).toBe(false)
    expect(meet(connectorBox(west), connectorBox(east))).toBe(false)
  })

  it('stands as far beyond a lower shape that reaches farther as beyond its own: the line end and the label lie in the air, off that shape', () => {
    const { doc, lower } = stacked()
    doc.nodes.below.size = { ...doc.nodes.below.size, width: 400, depth: 300 }
    const flat = buildFlatDiagram(doc)
    const below = shapeExtent(flat.layers[0].shapes[0])
    const [line] = flat.layers[1].connectors
    // the line still leaves the outline of the upper shape on its north side, and ends 28 units and its arrowhead beyond the lower one
    expect(line.points[0].y).toBeCloseTo(-40, 1)
    expect(line.points[1].y).toBeCloseTo(-150 - (28 + 13), 6)
    const head = connectorBox({ ...line, points: [{ x: 0, y: line.points[1].y + 13 }, line.points[1]], label: null })
    const plate = connectorBox({ ...line, points: [{ x: 0, y: line.label!.y }], label: line.label })
    expect(line.label!.lines).toEqual([lower.name])
    for (const part of [head, plate]) expect(meet(part, below)).toBe(false)
  })

  it('is laid after every connector that has a line and keeps off it: a connector that leaves on the same side sends it to the next side', () => {
    const { doc, upper } = stacked()
    docWith([createNode({ id: 'next', layerId: upper.id, z: -300, label: 'Review' })], [createEdge({ id: 'asks', source: 'above', target: 'next', label: 'asks' })], doc)
    const drawn = connectorsOf(doc)
    const asks = drawn.find((c) => c.id === 'asks')!
    const line = drawn.find((c) => c.id === 'down0')!
    // "asks" runs north from the upper shape, one stretch with its label on it: the short line leaves on the west side
    expect(asks.points.map((p) => p.x)).toEqual([0, 0])
    expect(line.points.map((p) => p.y)).toEqual([0, 0])
    expect(line.points[1].x).toBeLessThan(-80)
    expect(meet(connectorBox(line), connectorBox(asks))).toBe(false)
    expect(drawn.map((c) => c.id)).toEqual(['asks', 'down0'])
  })

  it('may lie on a zone, which is ground', () => {
    const { doc, lower } = stacked()
    docWith([createNode({ id: 'ground', layerId: lower.id, kind: 'zone', size: { width: 900, depth: 500 } })], [], doc)
    expect(connectorsOf(doc)[0].points[1].y).toBeLessThan(-40)
  })

  it('is taken into the page with its label, and is on no page of a single layer', () => {
    const { doc, lower, upper } = stacked()
    const flat = buildFlatDiagram(doc)
    const box = connectorBox(flat.layers[1].connectors[0])
    expect(box.minY).toBeLessThan(-90)
    expect(flat.bounds.y).toBeCloseTo(box.minY - DEFAULT_PADDING, 6)
    for (const layer of [lower, upper]) expect(isolateLayer(flat, layer.id).layers[0].connectors).toEqual([])
  })
})

describe('diagrams inside shapes', () => {
  const shapesOf = (doc: ArchDocument) => buildFlatDiagram(doc).layers.flatMap((l) => l.shapes)
  const shape = (doc: ArchDocument, id: string) => {
    const found = shapesOf(doc).find((s) => s.id === id)
    if (!found) throw new Error(`No shape "${id}"`)
    return found
  }

  it('marks the shapes that explode into an existing diagram, and only those', () => {
    const doc = nestedDocument()
    expect(shape(doc, 'orders').inside).toMatchObject({ diagramId: 'g_service', diagramName: 'Service internals' })
    expect(shape(doc, 'billing').inside).toMatchObject({ diagramId: 'g_service', diagramName: 'Service internals' })
    expect(shape(doc, 'shopper').inside).toBeNull()
    doc.nodes.shopper.explodesTo = 'g_gone' // a link to a diagram that is not there
    expect(shape(doc, 'shopper').inside).toBeNull()
  })

  it('draws the mark as a plate with stacked sheets, in the ink of the page', () => {
    const doc = nestedDocument()
    const dark = shape(doc, 'orders').inside!
    expect(dark.parts.map((p) => p.role)).toEqual(['plate', 'sheets'])
    const [plate, sheets] = dark.parts
    expect(plate.fill).toBe(INK_LIGHT)
    expect(plate.stroke).toBe(doc.settings.background)
    expect(sheets.fill).toBe(doc.settings.background)
    expect(sheets.stroke).toBeNull()
    // one closed outline, so that every program that reads a PowerPoint freeform draws all three sheets
    expect(sheets.path.filter((c) => c.op === 'M')).toHaveLength(1)
    expect(sheets.path.filter((c) => c.op === 'Z')).toHaveLength(1)
    // the sheets stay on the plate
    for (const c of sheets.path) if (c.op !== 'Z') expect(Math.hypot(c.x - dark.x, c.y - dark.y)).toBeLessThan(dark.radius * 0.8)

    doc.settings.background = '#ffffff'
    const light = shape(doc, 'orders').inside!
    expect(light.parts[0].fill).toBe(INK_DARK)
    expect(light.parts[1].fill).toBe('#ffffff')
  })

  it('puts the mark on the outline at the top-right corner, whatever the shape', () => {
    const doc = nestedDocument()
    const box = shape(doc, 'orders') // a rounded box, 160 x 80
    const onBox = box.inside!
    expect(onBox.radius).toBe(10)
    expect(onBox.x).toBeGreaterThan(box.width / 2 - onBox.radius)
    expect(onBox.x).toBeLessThan(box.width / 2)
    expect(onBox.y).toBeLessThan(-box.height / 2 + onBox.radius)
    expect(onBox.y).toBeGreaterThan(-box.height / 2)

    const diamond = shape(doc, 'billing')
    const onDiamond = diamond.inside!
    // its centre is just inside the upper-right edge of the diamond (the edge is where x / hw - y / hd = 1)
    expect(onDiamond.x).toBeGreaterThan(0)
    expect(onDiamond.y).toBeLessThan(0)
    const along = onDiamond.x / (diamond.width / 2) - onDiamond.y / (diamond.height / 2)
    expect(along).toBeGreaterThan(0.8)
    expect(along).toBeLessThan(1)

    doc.nodes.orders.size = { width: 30, depth: 24, height: 10 }
    expect(shape(doc, 'orders').inside!.radius).toBe(7) // never too small to read
  })

  it('counts the mark in the extent of the shape and of the drawing', () => {
    const doc = createDocument('One')
    docWith([{ ...createNode({ id: 'a', layerId: doc.layers[0].id, kind: 'box', label: '', size: { width: 100, depth: 60 }, style: { strokeWidth: 0 } }), explodesTo: 'g' }], [], doc)
    const plain = buildFlatDiagram(doc, { padding: 0 }).bounds
    expect(plain).toEqual({ x: -50, y: -30, width: 100, height: 60 })
    doc.diagrams = { g: { id: 'g', name: 'Inner', ...contentOf(createDocument()) } }
    const flat = buildFlatDiagram(doc, { padding: 0 })
    const mark = flat.layers[0].shapes[0].inside!
    const reach = mark.radius + mark.parts[0].strokeWidth / 2
    expect(flat.bounds.y).toBeCloseTo(mark.y - reach, 5) // the mark hangs over the top edge …
    expect(flat.bounds.x + flat.bounds.width).toBeCloseTo(mark.x + reach, 5) // … and over the right one
    expect(shapeExtent(flat.layers[0].shapes[0]).minX).toBe(-50)
  })

  it('names the drawing after the diagram that is open', () => {
    const doc = nestedDocument()
    expect(buildFlatDiagram(doc).name).toBe('Shop')
    const sub = doc.diagrams!.g_service
    const open: ArchDocument = { ...doc, ...contentOf(sub), openDiagramId: sub.id, trail: [{ ...contentOf(doc), diagramId: null, viaNodeId: 'orders' }] }
    const flat = buildFlatDiagram(open)
    expect(flat.name).toBe('Service internals')
    expect(flat.layers.flatMap((l) => l.shapes).map((s) => s.name)).toEqual(['Queue', 'Worker'])
    expect(flat.layers[0].shapes[1].inside?.diagramName).toBe('Worker loop')
  })
})

describe('shapes made of artwork', () => {
  const doc = artworkDocument()
  const flat = buildFlatDiagram(doc)
  const shape = (id: string) => {
    const found = flat.layers.flatMap((l) => l.shapes).find((s) => s.id === id)
    if (!found) throw new Error(`No shape "${id}"`)
    return found
  }
  const robotArt = parseArtwork(ROBOT_ART).artwork!

  it('carry their artwork, their body colour, their opacity and their rotation, and nothing else to draw', () => {
    const robot = shape('robot')
    expect(robot.kind).toBe('art')
    expect(robot.art).toEqual(robotArt)
    expect(robot.fill).toBe(robotArt.bodyFill)
    expect([robot.width, robot.height]).toEqual([96, 96])
    expect(robot.parts).toEqual([])
    expect(robot.image).toBeNull()
    // artwork brings its own lines: the shape has no border
    expect(robot.stroke).toBeNull()
    expect(robot.strokeWidth).toBe(0)
    expect([robot.opacity, robot.fillOpacity, robot.rotation]).toEqual([1, 1, 0])

    const turned = shape('turned')
    expect(turned.art).toEqual(robotArt)
    expect(turned.fill).toBe('#e5484d')
    expect([turned.width, turned.height, turned.rotation]).toEqual([144, 96, 30])
    expect(shape('faded').opacity).toBe(0.5)
    expect(shape('box').art).toBeNull()
  })

  it('draw a concept in the artwork of the diagram’s shape theme', () => {
    const agent = shape('agent')
    expect(doc.nodes.agent.art).toBe(`${TEST_THEME}/always-on-agent`)
    expect(agent.kind).toBe('art')
    expect(agent.art).toBe(packArtwork(`${TEST_THEME}/always-on-agent`))
    expect(agent.art).toEqual(robotArt)
    expect(agent.name).toBe('Always-on agent')
  })

  it('put the name under the artwork as a caption, in the ink of the page', () => {
    const { label } = shape('robot')
    // names under pictures are set at the size the artwork kind gives them (17)
    expect(KINDS.art.style.fontSize).toBe(17)
    expect(label).toMatchObject({ text: 'Robot', lines: ['Robot'], x: 0, y: 48 + 8, align: 'middle', valign: 'top', fontSize: KINDS.art.style.fontSize, color: INK_LIGHT })
    // a caption may run wider than its artwork before it wraps
    expect(label!.maxWidth).toBe(140)
    const onWhite = buildFlatDiagram(doc, { background: '#ffffff' }).layers[0].shapes.find((s) => s.id === 'robot')!
    expect(onWhite.label!.color).toBe(INK_DARK)
  })

  it('put the name on the face of artwork that asks for it, in an ink that reads on its body', () => {
    const tile = shape('tile')
    expect(tile.art).toEqual(parseArtwork(TILE_ART).artwork)
    expect(tile.art!.label).toBe('face')
    // centred on the tile and kept inside it; light on the dark tile whatever the page
    expect(tile.label).toMatchObject({ text: 'On the face', x: 0, y: 0, align: 'middle', valign: 'middle', color: INK_LIGHT })
    // the room the stage gives it: the tile's body (156 wide, 2 in from the edge of the picture), 8 in from its sides
    expect(tile.label!.maxWidth).toBe(156 - 16)
    expect(tile.label!.width).toBeLessThanOrEqual(156 - 16)
    expect(tile.label!.height).toBeLessThanOrEqual(90 - 12)

    const pale = docWith([createNode({ id: 'pale', layerId: 'x', artSvg: TILE_ART, label: 'Pale tile', style: { fill: '#ffe9a8' } })])
    pale.nodes.pale.layerId = pale.layers[0].id
    expect(buildFlatDiagram(pale).layers[0].shapes[0].label!.color).toBe(INK_DARK)
    pale.nodes.pale.style.textColor = '#ff0000'
    expect(buildFlatDiagram(pale).layers[0].shapes[0].label!.color).toBe('#ff0000')
    // a long name shrinks to stay on the tile, like any label on a shape
    pale.nodes.pale.label = 'A much longer name that cannot possibly fit on a tile of this size at the usual font size, however it is wrapped, because it simply goes on and on and on'
    const long = buildFlatDiagram(pale).layers[0].shapes[0].label!
    expect(long.fontSize).toBeLessThan(13)
    expect(long.lines.length).toBeGreaterThan(1)
    expect(long.width).toBeLessThanOrEqual(156 - 16)
  })

  it('keep the place of artwork that cannot be found with a plain block in the shape’s colour', () => {
    const lost = shape('lost')
    expect(lost.kind).toBe('art')
    expect(lost.art).toBeNull()
    expect(lost.parts.map((p) => p.role)).toEqual(['placeholder'])
    expect(lost.parts[0].fill).toBe(doc.nodes.lost.style.fill)
    expect(lost.label).toMatchObject({ text: 'Lost artwork', valign: 'top' })
    // artwork that is not text, or not artwork, is no artwork either
    const odd = docWith([createNode({ id: 'odd', layerId: 'x', kind: 'art', label: 'Odd' })])
    odd.nodes.odd.layerId = odd.layers[0].id
    ;(odd.nodes.odd as unknown as { artSvg: unknown }).artSvg = 42
    expect(buildFlatDiagram(odd).layers[0].shapes[0].art).toBeNull()
    odd.nodes.odd.artSvg = '<svg viewBox="0 0 10 10"><script>alert(1)</script></svg>'
    expect(buildFlatDiagram(odd).layers[0].shapes[0].art).toBeNull()
  })

  it('stop connectors at the outline of the artwork, not at the box around it', () => {
    const talk = flat.layers[0].connectors.find((c) => c.id === 'e_talk')!
    // the robot's body ends 10.75 short of its box on the east side (the outline includes half its line)
    expect(talk.points[0].x).toBeCloseTo(48 - 10.75, 0)
    expect(talk.points[0].y).toBeCloseTo(0, 6)
    // … and at the turned robot it stops on that robot's own outline
    const turned = doc.nodes.turned
    const end = talk.points.at(-1)!
    const a = (-turned.rotation * Math.PI) / 180
    const dx = end.x - turned.position.x
    const dy = end.y - turned.position.z
    const local = { x: dx * Math.cos(a) - dy * Math.sin(a), z: dx * Math.sin(a) + dy * Math.cos(a) }
    const outline = nodeFootprint(turned)
    expect(pointInOutline(outline, { x: local.x * 0.97, z: local.z * 0.97 })).toBe(true)
    expect(pointInOutline(outline, { x: local.x * 1.03, z: local.z * 1.03 })).toBe(false)
  })

  it('hang the mark of a diagram inside on the artwork’s outline', () => {
    const robot = shape('robot')
    expect(robot.inside).toMatchObject({ diagramId: 'g_robot', diagramName: 'Inside the robot' })
    const exit = outlineExit(nodeFootprint(doc.nodes.robot), 48, -48)
    // the antenna leaves the top-right corner of the box empty: the mark moves in to where the artwork is
    expect(exit.x).toBeLessThan(40)
    expect(robot.inside!.x).toBeCloseTo(exit.x - robot.inside!.radius * 0.3, 6)
    expect(robot.inside!.y).toBeCloseTo(exit.z + robot.inside!.radius * 0.3, 6)
    expect(shape('turned').inside).toBeNull()
  })

  it('count the caption in the extent of the shape', () => {
    const robot = shape('robot')
    const extent = shapeExtent(robot)
    expect(extent.minY).toBeLessThanOrEqual(-48)
    expect(extent.maxY).toBeCloseTo(48 + 8 + robot.label!.height, 6)
    expect(extent.minX).toBeLessThanOrEqual(-48)
    expect(flat.bounds.y + flat.bounds.height).toBeGreaterThanOrEqual(240 + 48)
  })
})

describe('without a DOM', () => {
  it('renders SVG in plain Node', () => {
    expect(typeof document).toBe('undefined')
    const doc = createDocument('Plain')
    docWith([createNode({ id: 'a', layerId: doc.layers[0].id, label: 'Hello' })], [], doc)
    const { svg, width, height } = renderSvg(doc)
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true)
    expect(svg).toContain('>Hello</tspan>')
    expect([width, height]).toEqual([242, 162])
  })
})

describe('show only', () => {
  const doc = nestedDocument() // Orders and Billing on "Services", Shopper on "Clients"; Orders to Billing, Shopper to Orders
  const idsOf = (flat: ReturnType<typeof buildFlatDiagram>) => flat.layers.flatMap((l) => l.shapes.map((s) => s.id)).sort()
  const linesOf = (flat: ReturnType<typeof buildFlatDiagram>) => flat.layers.flatMap((l) => l.connectors.map((c) => c.id)).sort()

  it('draws the shapes that are shown and the connectors whose two ends are both among them', () => {
    expect(idsOf(buildFlatDiagram(doc))).toEqual(['billing', 'orders', 'shopper'])
    const some = buildFlatDiagram(doc, { shownNodeIds: ['orders', 'billing'] })
    expect(idsOf(some)).toEqual(['billing', 'orders'])
    expect(linesOf(some)).toEqual(['e_pay'])
    // both layers are still there, one of them with nothing on it
    expect(some.layers.map((l) => l.shapes.length)).toEqual([2, 0])
    const one = buildFlatDiagram(doc, { shownNodeIds: ['shopper'] })
    expect(idsOf(one)).toEqual(['shopper'])
    expect(linesOf(one)).toEqual([])
  })

  it('frames the page on what is shown, and shows everything for null, nothing given or an empty list', () => {
    const whole = buildFlatDiagram(doc)
    const one = buildFlatDiagram(doc, { shownNodeIds: ['orders'] })
    expect(one.bounds.width).toBeLessThan(whole.bounds.width)
    expect(one.bounds.height).toBeLessThan(whole.bounds.height)
    expect(buildFlatDiagram(doc, { shownNodeIds: null })).toEqual(whole)
    expect(buildFlatDiagram(doc, { shownNodeIds: [] })).toEqual(whole)
    // ids of shapes that are not in the diagram draw nothing
    expect(idsOf(buildFlatDiagram(doc, { shownNodeIds: ['nobody'] }))).toEqual([])
  })
})

// Where the name of a shape lies is the stage's to say (scene/nodes/labelLayout.ts): these rows ask it there.
describe('the name of a rotated shape', () => {
  /** The shape of the drawing of turned shapes with the given id: as the document has it, and as the flat drawing says it. */
  function turnedBy(rotation: number) {
    const doc = turnedDocument(rotation)
    const shapes = new Map(buildFlatDiagram(doc).layers[0].shapes.map((shape) => [shape.id, shape]))
    return (id: string) => ({ node: doc.nodes[id], shape: shapes.get(id)!, label: shapes.get(id)!.label! })
  }

  it.each(TURNS)('says no turn of its own at %i degrees: the body of the shape turns, a can and a standing figure stand upright', (rotation) => {
    const drawn = turnedBy(rotation)
    for (const id of ['box', 'image', 'art', 'tile', 'text', 'zone', 'cylinder', 'pipe', 'actor']) {
      const { node, shape, label } = drawn(id)
      expect(shape.rotation, id).toBe(standsUpright(node.kind) ? 0 : rotation)
      expect(Object.keys(label), id).not.toContain('turn')
    }
  })

  it.each(TURNS)('lies level under a shape turned by %i degrees: centred under its middle, from the top that the stage gives it, wrapped by the room of the shape as it stands', (rotation) => {
    const drawn = turnedBy(rotation)
    for (const id of ['image', 'art', 'actor']) {
      const { node, label } = drawn(id)
      const name = nameOnStage(node)!
      expect([label.x, label.y, label.align, label.valign], id).toEqual([0, name.top, 'middle', 'top'])
      expect(label.maxWidth, id).toBe(captionWidth(standingSize(node)))
      expect(label.width, id).toBeGreaterThanOrEqual(name.halfWidth * 2)
      // the stage counts the bottom from the middle of the shape: the last digits of that sum are no room
      expect(label.height, id).toBeGreaterThan(name.bottom - name.top - 1e-9)
    }
  })

  it.each(TURNS)('lies level on the face of a shape turned by %i degrees, shrunk to stay in the room of the shape as it stands', (rotation) => {
    const drawn = turnedBy(rotation)
    for (const id of ['box', 'text', 'cylinder', 'pipe']) {
      const { node, label } = drawn(id)
      const room = faceLabelBox(node.kind, standingSize(node), node.style.fontSize)
      expect([label.align, label.valign, label.maxWidth], id).toEqual(['middle', 'middle', room.maxWidth])
      expect(label.height, id).toBeLessThanOrEqual(room.maxHeight + 1e-6)
    }
    for (const id of ['box', 'text']) expect([drawn(id).label.x, drawn(id).label.y], id).toEqual([0, 0])
  })

  it.each(TURNS)('lies on the middle of the body of artwork turned by %i degrees, as the body stands', (rotation) => {
    const { node, shape, label } = turnedBy(rotation)('tile')
    const spot = standingFaceSpot(node, artFaceSpot(buildRelief(shape.art!, node.size, node.style.fill), node.size, node.style.fontSize))
    expect([label.x, label.y, label.maxWidth]).toEqual([spot.x, spot.z, spot.maxWidth])
    expect(label.height).toBeLessThanOrEqual(spot.maxHeight + 1e-6)
  })

  it.each(TURNS)('lies where the symbol carries it at %i degrees: on the body of the can as it is drawn, and west of the lid of a pipe wherever the lid has gone', (rotation) => {
    const drawn = turnedBy(rotation)
    const can = drawn('cylinder')
    const onBody = labelBox('cylinder', can.shape.width, can.shape.height, can.node.style.fontSize)
    expect([can.label.x, can.label.y]).toEqual([onBody.x, onBody.y])
    const pipe = drawn('pipe')
    const { width, depth } = pipe.node.size
    const beside = labelBox('pipe', width, depth, pipe.node.style.fontSize)
    const spot = standingFaceSpot(pipe.node, { x: beside.x, z: beside.y, y: 0, top: 0, maxWidth: beside.width, maxHeight: beside.height })
    expect([pipe.label.x, pipe.label.y]).toEqual([spot.x, spot.z])
  })

  it.each(TURNS)('the title of a zone turned by %i degrees lies level inside the corner that is north-west on the page', (rotation) => {
    const { node, label } = turnedBy(rotation)('zone')
    const stands = standingSize(node)
    expect([label.x, label.y, label.align, label.valign]).toEqual([-stands.width / 2 + CORNER_INSET, -stands.depth / 2 + CORNER_INSET, 'start', 'top'])
    expect(label.maxWidth).toBe(cornerLabelWidth(stands, node.style.fontSize))
  })

  it('is framed whole where it lies, and no room is kept where it does not lie: a long name under a picture turned a quarter', () => {
    const doc = createDocument()
    const node = createNode({ id: 'image', layerId: doc.layers[0].id, kind: 'image', x: 40, z: 20, size: { width: 160, depth: 80 }, rotation: 90, label: 'A long name under a picture that is turned a quarter' })
    docWith([node], [], doc)
    const shape = buildFlatDiagram(doc).layers[0].shapes[0]
    const name = nameBox(nameOnStage(node)!)
    const whole = shapeExtent(shape)
    const body = shapeExtent({ ...shape, label: null })
    const half = shape.strokeWidth / 2
    // the card stands 80 wide and 160 deep, and the name is wider than it: the page holds both, and nothing west of the name
    expect([body.maxX - body.minX, body.maxY - body.minY]).toEqual([80 + 2 * half, 160 + 2 * half])
    expect(name.minX).toBeLessThan(body.minX)
    expect([whole.minX, whole.maxX].map((v) => Number(v.toFixed(6)))).toEqual([name.minX - half, name.maxX + half].map((v) => Number(v.toFixed(6))))
    expect([whole.minY, whole.maxY].map((v) => Number(v.toFixed(6)))).toEqual([body.minY, name.maxZ + half].map((v) => Number(v.toFixed(6))))
  })
})

describe('a zone that says a dash', () => {
  const SIZE = { width: 600, depth: 300 }
  const shapesOf = (nodes: NodeItem[], background?: string) => {
    const doc = createDocument()
    if (background) doc.settings.background = background
    docWith(nodes.map((node) => ({ ...node, layerId: doc.layers[0].id })), [], doc)
    return Object.fromEntries(buildFlatDiagram(doc).layers.flatMap((layer) => layer.shapes).map((shape) => [shape.id, shape]))
  }
  /** How many dashes the stage lays round a zone of `SIZE` whose frame is `wide` wide. */
  const dashesOnStage = (wide: number, dash: 'dashed' | 'dotted') => {
    const { gaps } = zoneLineDashes(bodyOutlines('zone', SIZE.width, SIZE.depth)[0], wide, dash)
    return gaps.filter((gap, k) => gap && !gaps[(k + 1) % gaps.length]).length
  }
  const around = (path: Parameters<typeof flatten>[0]) => {
    const [points] = flatten(path, 64)
    return polylineLength([...points, points[0]])
  }

  it.each(['dashed', 'dotted'] as const)('%s: its floor with no line and, over it, one line of the stage’s dashes in the zone’s own colour; no wall', (dash) => {
    const node = createNode({ id: 'zone', layerId: 'x', kind: 'zone', size: SIZE, style: { dash } })
    expect(node.style.dash).toBe(dash)
    const { zone } = shapesOf([node])
    expect(zone.parts.map((part) => part.role)).toEqual(['body', 'dashes'])
    const [floor, frame] = zone.parts
    expect([zone.stroke, zone.strokeWidth, zone.dash]).toEqual([null, 0, dash])
    expect([floor.fill, floor.stroke, floor.strokeWidth, floor.dash]).toEqual([node.style.fill, null, 0, null])
    // As wide as the stage paints the dashes of the usual walls, and as strong: a line's strength.
    expect([frame.fill, frame.stroke, frame.strokeWidth, frame.strokeOpacity]).toEqual([null, node.style.fill, ZONE_DASH_FRAME.thick, ZONE_WALL.line])
    // The line runs along the middle of the dashes: their outer edge is the zone's outline.
    expect(pathBox(frame.path)).toEqual({ minX: -297, minY: -147, maxX: 297, maxY: 147 })
    // As many dashes as the stage lays, stretched until they close, a dash to its gap as on the stage.
    const [ink, gap] = frame.dash!
    expect(((ink + gap) * dashesOnStage(ZONE_DASH_FRAME.thick, dash)) / around(frame.path)).toBeCloseTo(1, 3)
    expect(ink / gap).toBeCloseTo(ZONE_LINE_DASH[dash].ink / ZONE_LINE_DASH[dash].gap, 6)
  })

  it('draws its dashes as wide as its own line where that is wider than the usual frame', () => {
    const { zone } = shapesOf([createNode({ id: 'zone', layerId: 'x', kind: 'zone', size: SIZE, style: { dash: 'dashed', strokeWidth: 10 } })])
    const frame = zone.parts[1]
    expect(frame.strokeWidth).toBe(10)
    expect(pathBox(frame.path)).toEqual({ minX: -295, minY: -145, maxX: 295, maxY: 145 })
    const [ink, gap] = frame.dash!
    expect(((ink + gap) * dashesOnStage(10, 'dashed')) / around(frame.path)).toBeCloseTo(1, 3)
  })

  it('on a canvas where the zone’s own colour does not read as a line, the dashes are in the paint of the stage: nearer the ink', () => {
    const paper = '#f3f5f9'
    const node = createNode({ id: 'zone', layerId: 'x', kind: 'zone', size: SIZE, style: { dash: 'dashed' } })
    const [, frame] = shapesOf([node], paper).zone.parts
    const paint = zoneDashPaint(node.style.fill, node.style.opacity, paper)
    expect([frame.stroke, frame.strokeOpacity]).toEqual([paint.color, paint.strength])
    expect(frame.stroke).not.toBe(node.style.fill)
  })

  it('leaves a solid zone as it was, and a box that says a dash with its solid outline', () => {
    const { zone, box } = shapesOf([createNode({ id: 'zone', layerId: 'x', kind: 'zone', size: SIZE }), createNode({ id: 'box', layerId: 'x', kind: 'box', x: 900, style: { dash: 'dashed' } })])
    expect(zone.parts.map((part) => [part.role, part.dash, part.strokeOpacity])).toEqual([
      ['wall', null, undefined],
      ['body', null, undefined],
    ])
    expect([zone.parts[1].stroke, zone.dash]).toEqual([zone.stroke, undefined])
    expect(zone.stroke).not.toBeNull()
    expect(box.parts.map((part) => [part.role, part.dash, part.stroke])).toEqual([['body', null, box.stroke]])
    expect([box.stroke === null, box.dash]).toEqual([false, undefined])
  })
})

describe('a sticky note', () => {
  const typed = '# Plan\n\nBuy **fresh** milk at [the shop](https://shop.example/milk)\n\n- call *Ada*\n- `ship` it'
  const words = 'Plan\nBuy fresh milk at the shop\n- call Ada\n- ship it'

  /** A drawing of one sticky note with these words, wide enough for its longest line: a small document, or a plain note. */
  function noteDrawing(label: string, labelAs?: 'markdown'): ArchDocument {
    const doc = createDocument('A note')
    doc.nodes.note = createNode({ id: 'note', layerId: doc.layers[0].id, kind: 'note', label, size: { width: 900, depth: 600 } })
    if (labelAs) doc.nodes.note.labelAs = labelAs
    return doc
  }

  const noteOf = (doc: ArchDocument) => buildFlatDiagram(doc).layers[0].shapes.find((shape) => shape.id === 'note')!

  it('that is a small document is written by its words: a line a block, a list with its dashes, no mark and no address of a link', () => {
    const doc = noteDrawing(typed, 'markdown')
    const note = noteOf(doc)
    expect([note.label?.text, note.name]).toEqual([words, 'Plan Buy fresh milk at the shop - call Ada - ship it'])
    const { svg } = renderSvg(doc)
    expect(['**', '# Plan', '`', 'shop.example', 'https'].filter((mark) => svg.includes(mark))).toEqual([])
    expect(svg).toContain('- call Ada')
  })

  it('that is a small document gives its words to the name of a connector that leads from it', () => {
    const doc = noteDrawing(typed, 'markdown')
    doc.nodes.box = createNode({ id: 'box', layerId: doc.layers[0].id, kind: 'box', label: 'Shelf', x: 1400 })
    doc.edges.e = createEdge({ id: 'e', source: 'note', target: 'box' })
    expect(buildFlatDiagram(doc).layers[0].connectors[0].name).toBe('Plan Buy fresh milk at the shop - call Ada - ship it to Shelf')
  })

  it('that is a plain note is written to the letter, stars, hashes and the address and all', () => {
    const doc = noteDrawing(typed)
    expect(noteOf(doc).label?.text).toBe(typed)
    expect(renderSvg(doc).svg).toContain('**fresh**')
  })

  it('that is a small document and set in the monospace font is written by its words in that font', () => {
    const doc = noteDrawing('Buy **fresh** milk', 'markdown')
    doc.nodes.note.style.font = 'mono'
    expect([noteOf(doc).label?.text, noteOf(doc).label?.font]).toEqual(['Buy fresh milk', 'mono'])
  })

  it('that is a small document of words that would be markup is written as text: escaped, and without what no file can carry', () => {
    const [lt, gt, amp, quote, bell] = [60, 62, 38, 34, 7].map((code) => String.fromCodePoint(code))
    const [turnsLeft, markLeft] = [0x202e, 0x200f].map((code) => String.fromCodePoint(code))
    const doc = noteDrawing(`${lt}b onload=${quote}x${quote}${gt} ${amp} **co${bell}unted** ${turnsLeft}ti${markLeft}`, 'markdown')
    const { svg } = renderSvg(doc)
    expect(svg).toContain(`&lt;b onload=${quote}x${quote}&gt; &amp; co unted`)
    // The reader of marks leaves out what turns the direction of writing, and reads a control character as a space.
    expect([`${lt}b `, bell, '**', turnsLeft, markLeft].filter((raw) => svg.includes(raw))).toEqual([])
    expect(noteOf(doc).label?.text).toBe(`${lt}b onload=${quote}x${quote}${gt} ${amp} co unted ti`)
  })
})
