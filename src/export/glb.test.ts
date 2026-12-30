import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { artworkFromText, buildRelief } from '../art'
import ROBOT from '../art/testing/robot.svg?raw'
import { NO_TEXT_PLATE } from '../model/colors'
import { BASIC_KINDS, createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import { ZONE_WALL, zoneDashPaint, zoneWallStrength } from '../geometry/zoneWall'
import { chooseZoneWalls, resetZoneWalls } from '../ui/settings/zoneWallChoices'
import { connectorTextSize } from '../model/textSize'
import type { ArchDocument } from '../model/types'
import { keepLayerNames } from '../scene/stage/sheets/nameTabs'
import { buildGlb, buildModel, GLB_SCALE, slicePath, sweepTube } from './glb'
import type { LabelPainter, LabelSpec } from './glb'
import { readGlb, withFileReader } from './testing/glbFile'
import { expectSoundGeometry } from './testing/soundGeometry'

/** Two layers, a few kinds, an in-layer connector and a cross-layer one. */
function sampleDocument(): ArchDocument {
  const doc = createDocument('Order flow')
  const ground = doc.layers[0]
  ground.name = 'Services'
  const upper = createLayer('Clients', 1, 'l_upper')
  doc.layers.push(upper)
  const nodes = [
    createNode({ id: 'n_app', layerId: upper.id, x: 0, z: 0, label: 'Web app', style: { fill: '#45b6ff' } }),
    createNode({ id: 'n_api', layerId: ground.id, kind: 'hexagon', x: 0, z: 0, label: 'API gateway' }),
    createNode({ id: 'n_db', layerId: ground.id, kind: 'cylinder', x: 300, z: 0, label: 'Orders' }),
    createNode({ id: 'n_note', layerId: ground.id, kind: 'text', x: 0, z: 200, label: 'Draft' }),
    createNode({ id: 'n_zone', layerId: ground.id, kind: 'zone', x: 150, z: 0, label: 'Backend', size: { width: 600, depth: 300 } }),
  ]
  for (const node of nodes) doc.nodes[node.id] = node
  const edges = [
    createEdge({ id: 'e_1', source: 'n_app', target: 'n_api', label: 'calls' }),
    createEdge({ id: 'e_2', source: 'n_api', target: 'n_db', style: { dash: 'dashed', arrowStart: 'dot' } }),
  ]
  for (const edge of edges) doc.edges[edge.id] = edge
  return doc
}

function meshes(root: THREE.Object3D): THREE.Mesh[] {
  const found: THREE.Mesh[] = []
  root.traverse((object) => {
    if ((object as THREE.Mesh).isMesh) found.push(object as THREE.Mesh)
  })
  return found
}

function named(root: THREE.Object3D, name: string): THREE.Object3D {
  const found = root.getObjectByName(name)
  if (!found) throw new Error(`no object named "${name}"`)
  return found
}

/** How wide and how deep a mesh is, in metres. */
function widthAndDepth(mesh: THREE.Object3D): { width: number; depth: number } {
  const size = new THREE.Box3().setFromBufferAttribute((mesh as THREE.Mesh).geometry.getAttribute('position') as THREE.BufferAttribute).getSize(new THREE.Vector3())
  return { width: size.x, depth: size.z }
}

/** The stretch along x around a place that no triangle of a mesh covers, in metres: the gap that a line leaves there. */
function gapAlongX(mesh: THREE.Object3D, x: number): number {
  const { geometry } = mesh as THREE.Mesh
  const position = geometry.getAttribute('position')
  const index = geometry.getIndex()
  let before = -Infinity
  let after = Infinity
  for (let corner = 0; corner < (index ?? position).count; corner += 3) {
    const xs = [0, 1, 2].map((next) => position.getX(index ? index.getX(corner + next) : corner + next))
    if (Math.max(...xs) <= x) before = Math.max(before, ...xs)
    else if (Math.min(...xs) >= x) after = Math.min(after, ...xs)
    else return 0
  }
  return after - before
}

describe('sweepTube', () => {
  const corner = [new THREE.Vector3(0, 0, 0), new THREE.Vector3(100, 0, 0), new THREE.Vector3(100, 0, 80)]

  it('makes a closed tube with unit normals and valid triangles', () => {
    const tube = sweepTube(corner, 2, 8) as THREE.BufferGeometry
    expectSoundGeometry(tube)
    // Three rings of eight, plus a centre and a ring for each end cap.
    expect(tube.getAttribute('position').count).toBe(3 * 8 + 2 * 9)
    expect((tube.getIndex() as THREE.BufferAttribute).count).toBe((2 * 8 * 2 + 2 * 8) * 3)
  })

  it('keeps every wall point one radius from the path', () => {
    const tube = sweepTube([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 240, 0)], 3, 8) as THREE.BufferGeometry
    const position = tube.getAttribute('position')
    for (let i = 0; i < position.count; i++) {
      const distance = Math.hypot(position.getX(i), position.getZ(i))
      // Cap centres sit on the path itself.
      expect(distance < 1e-6 || Math.abs(distance - 3) < 1e-4).toBe(true)
    }
  })

  it('faces outward: every triangle’s winding agrees with its normals', () => {
    const tube = sweepTube(corner, 2, 8) as THREE.BufferGeometry
    const position = tube.getAttribute('position')
    const normal = tube.getAttribute('normal')
    const index = tube.getIndex() as THREE.BufferAttribute
    const a = new THREE.Vector3()
    const b = new THREE.Vector3()
    const c = new THREE.Vector3()
    const face = new THREE.Vector3()
    const average = new THREE.Vector3()
    for (let i = 0; i < index.count; i += 3) {
      const [ia, ib, ic] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)]
      a.fromBufferAttribute(position, ia)
      b.fromBufferAttribute(position, ib)
      c.fromBufferAttribute(position, ic)
      face.crossVectors(b.sub(a), c.sub(a))
      average
        .fromBufferAttribute(normal, ia)
        .add(new THREE.Vector3().fromBufferAttribute(normal, ib))
        .add(new THREE.Vector3().fromBufferAttribute(normal, ic))
      expect(face.dot(average)).toBeGreaterThan(0)
    }
  })

  it('drops repeated points and refuses a path with no length', () => {
    const doubled = [corner[0], corner[0].clone(), corner[1], corner[1].clone(), corner[2]]
    expect((sweepTube(doubled, 2, 8) as THREE.BufferGeometry).getAttribute('position').count).toBe(3 * 8 + 2 * 9)
    expect(sweepTube([corner[0], corner[0].clone()], 2)).toBeNull()
    expect(sweepTube([corner[0]], 2)).toBeNull()
  })
})

describe('slicePath', () => {
  const path = [new THREE.Vector3(0, 0, 0), new THREE.Vector3(100, 0, 0), new THREE.Vector3(100, 0, 100)]

  it('cuts a stretch out of a polyline, keeping the corners inside it', () => {
    const cut = slicePath(path, 50, 150)
    expect(cut.map((p) => p.toArray())).toEqual([
      [50, 0, 0],
      [100, 0, 0],
      [100, 0, 50],
    ])
  })

  it('returns the whole path for the whole length and clamps beyond the ends', () => {
    expect(slicePath(path, 0, 200)).toHaveLength(3)
    const over = slicePath(path, -20, 500)
    expect(over[0].toArray()).toEqual([0, 0, 0])
    expect(over.at(-1)?.toArray()).toEqual([100, 0, 100])
  })

  it('handles a stretch inside one segment', () => {
    expect(slicePath(path, 10, 30).map((p) => p.x)).toEqual([10, 30])
  })
})

describe('the size of the names of the layers in a model', () => {
  it('is the one the drawing says for them, else the usual one', () => {
    const sizes = (layerFontSize?: number): number[] => {
      const doc = sampleDocument()
      if (layerFontSize) doc.settings.layerFontSize = layerFontSize
      const of: number[] = []
      const { dispose } = buildModel(doc, { sheets: true }, ({ text, fontSize }) => (doc.layers.some(({ name }) => name === text) && of.push(fontSize), null))
      dispose()
      return of
    }
    expect([sizes(), sizes(30)]).toEqual([[14, 14], [30, 30]])
  })
})

describe('buildModel', () => {
  it('groups shapes by layer, names them after their labels and adds the connectors', () => {
    const { root, dispose } = buildModel(sampleDocument())
    expect(root.name).toBe('Order flow')
    expect(root.children.map((child) => child.name)).toEqual(['Base', 'Layer Services', 'Layer Clients', 'Connectors'])
    expect(named(root, 'Layer Clients').children.map((child) => child.name)).toEqual(['Clients sheet', 'Web app'])
    expect(named(root, 'Connectors').children.map((child) => child.name)).toEqual(['Web app to API gateway', 'API gateway to Orders'])
    dispose()
  })

  it('is one centimetre per diagram unit, with the scale baked in', () => {
    const { root, dispose } = buildModel(sampleDocument())
    root.updateMatrixWorld(true)
    root.traverse((object) => expect(object.scale.toArray()).toEqual([1, 1, 1]))
    const box = new THREE.Box3().setFromObject(named(root, 'Web app shape'))
    const size = box.getSize(new THREE.Vector3())
    expect(size.x).toBeCloseTo(160 * GLB_SCALE, 4)
    expect(size.y).toBeCloseTo(28 * GLB_SCALE, 4)
    expect(size.z).toBeCloseTo(80 * GLB_SCALE, 4)
    // The upper layer is one layer spacing (240 units) above the ground, and shapes stand on their layer.
    expect(box.min.y).toBeCloseTo(240 * GLB_SCALE, 4)
    expect(new THREE.Box3().setFromObject(named(root, 'Orders shape')).min.y).toBeCloseTo(0, 4)
    dispose()
  })

  it('gives free text no body, and bordered shapes a border', () => {
    const { root, dispose } = buildModel(sampleDocument())
    expect(named(root, 'Draft').children).toHaveLength(0)
    const gateway = named(root, 'API gateway shape') as THREE.Mesh
    expect(Array.isArray(gateway.material)).toBe(true)
    expect(gateway.geometry.groups.length).toBe((gateway.material as THREE.Material[]).length)
    dispose()
  })

  it('places and turns shapes like the stage does', () => {
    const doc = sampleDocument()
    doc.nodes.n_db.rotation = 30
    doc.nodes.n_db.lift = 50
    const { root, dispose } = buildModel(doc)
    const group = named(root, 'Orders')
    expect(group.position.toArray()).toEqual([300 * GLB_SCALE, 50 * GLB_SCALE, 0])
    expect(group.rotation.y).toBeCloseTo((-30 * Math.PI) / 180, 10)
    dispose()
  })

  it('shares one material between shapes of the same colour', () => {
    const doc = sampleDocument()
    const twin = createNode({ id: 'n_twin', layerId: doc.layers[0].id, x: -300, z: 0, label: 'Twin', style: { fill: '#45b6ff', strokeWidth: 0 } })
    doc.nodes[twin.id] = twin
    doc.nodes.n_app.style.strokeWidth = 0
    const { root, dispose } = buildModel(doc)
    expect((named(root, 'Twin shape') as THREE.Mesh).material).toBe((named(root, 'Web app shape') as THREE.Mesh).material)
    dispose()
  })

  it('makes translucent shapes translucent', () => {
    const { root, dispose } = buildModel(sampleDocument())
    const zone = named(root, 'Backend shape') as THREE.Mesh
    const fill = (Array.isArray(zone.material) ? zone.material[0] : zone.material) as THREE.MeshStandardMaterial
    expect(fill.transparent).toBe(true)
    expect(fill.opacity).toBeCloseTo(0.16, 5)
    dispose()
  })

  it('writes a zone’s wall see-through in the zone’s own colour and the line on its top at the line’s strength, as the stage paints them', () => {
    const doc = sampleDocument()
    const { root, dispose } = buildModel(doc)
    const [, line, wall] = (named(root, 'Backend shape') as THREE.Mesh).material as THREE.MeshStandardMaterial[]
    expect(wall.color.getHexString()).toBe(new THREE.Color(doc.nodes.n_zone.style.fill).getHexString())
    expect([wall.transparent, wall.opacity]).toEqual([true, zoneWallStrength(doc.nodes.n_zone.style.opacity)])
    expect(wall.opacity).toBeCloseTo(0.38, 5)
    expect([line.transparent, line.opacity]).toEqual([true, ZONE_WALL.line])
    expect(line.color.getHexString()).not.toBe(wall.color.getHexString())
    dispose()
  })

  it('writes a zone that says a dash as its floor and its low dashes, in the zone’s own colour as strong as a line, with no wall and no line', () => {
    const top = (doc: ArchDocument) => {
      const { root, dispose } = buildModel(doc)
      const zone = named(root, 'Backend shape') as THREE.Mesh
      zone.geometry.computeBoundingBox()
      const read = { materials: zone.material as THREE.MeshStandardMaterial[], top: zone.geometry.boundingBox!.max.y }
      dispose()
      return read
    }
    const doc = sampleDocument()
    const solid = top(doc)
    doc.nodes.n_zone.style.dash = 'dashed'
    const dashed = top(doc)
    expect([solid.materials.length, dashed.materials.length]).toEqual([3, 2])
    const [, dashes] = dashed.materials
    expect(dashes.color.getHexString()).toBe(new THREE.Color(doc.nodes.n_zone.style.fill).getHexString())
    expect([dashes.transparent, dashes.opacity]).toEqual([true, ZONE_WALL.line])
    // A kerb, a quarter of the wall over the floor.
    expect(dashed.top).toBeLessThan(solid.top / 2)
  })

  it('writes the dashes of a zone on a canvas where its own colour does not read in the paint of the stage: nearer the ink', () => {
    const doc = sampleDocument()
    doc.settings.background = '#f3f5f9'
    const { fill, opacity } = doc.nodes.n_zone.style
    doc.nodes.n_zone.style.dash = 'dashed'
    const { root, dispose } = buildModel(doc)
    const [, dashes] = (named(root, 'Backend shape') as THREE.Mesh).material as THREE.MeshStandardMaterial[]
    const paint = zoneDashPaint(fill, opacity, doc.settings.background)
    expect([dashes.color.getHexString(), dashes.opacity]).toEqual([new THREE.Color(paint.color).getHexString(), paint.strength])
    expect(paint.color).not.toBe(fill)
    dispose()
  })

  it('writes a zone’s wall from both sides, as the stage draws it; its floor, its line and every other shape from one', () => {
    const { root, dispose } = buildModel(sampleDocument())
    const [floor, line, wall] = (named(root, 'Backend shape') as THREE.Mesh).material as THREE.MeshStandardMaterial[]
    expect([floor.side, line.side, wall.side]).toEqual([THREE.FrontSide, THREE.FrontSide, THREE.DoubleSide])
    const box = (named(root, 'Web app shape') as THREE.Mesh).material
    for (const material of Array.isArray(box) ? box : [box]) expect(material.side).toBe(THREE.FrontSide)
    dispose()
  })

  it('writes the usual wall, 16 high, whatever size of walls the person who exports has chosen for their own stage', () => {
    chooseZoneWalls('size', 'small')
    const { root, dispose } = buildModel(sampleDocument())
    resetZoneWalls()
    const { geometry } = named(root, 'Backend shape') as THREE.Mesh
    geometry.computeBoundingBox()
    expect(geometry.boundingBox!.max.y - geometry.boundingBox!.min.y).toBeCloseTo(ZONE_WALL.height * GLB_SCALE, 5)
    expect(ZONE_WALL.height).toBe(16)
    dispose()
  })

  it('leaves out hidden layers and the connectors that reach into them', () => {
    const doc = sampleDocument()
    doc.layers[1].visible = false
    const { root, dispose } = buildModel(doc)
    expect(root.getObjectByName('Layer Clients')).toBeUndefined()
    expect(root.getObjectByName('Web app')).toBeUndefined()
    expect(named(root, 'Connectors').children.map((child) => child.name)).toEqual(['API gateway to Orders'])
    dispose()
  })

  it('each sheet is as large as the shapes of its own layer need; asked for sheets of one size, every sheet is as large as the whole stack', () => {
    const doc = sampleDocument()
    const widthOf = (root: THREE.Object3D, name: string) => new THREE.Box3().setFromObject(named(root, name)).getSize(new THREE.Vector3()).x
    const sheets = doc.layers.filter((layer) => layer.visible).map((layer) => `${layer.name} sheet`)
    expect(sheets.length).toBeGreaterThan(1)
    const own = buildModel(doc, { sheets: true })
    expect(new Set(sheets.map((name) => widthOf(own.root, name).toFixed(6))).size).toBeGreaterThan(1)
    const one = buildModel(doc, { sheets: true, sheetsOfOneSize: true })
    expect(new Set(sheets.map((name) => widthOf(one.root, name).toFixed(6))).size).toBe(1)
    own.dispose()
    one.dispose()
  })

  it('names the sheets, and has the sheets without their names once the names of the layers are switched off', () => {
    const sheetsAndNames = () => {
      const painted: string[] = []
      const { root, dispose } = buildModel(sampleDocument(), { sheets: true }, ({ text }) => (painted.push(text), null))
      dispose()
      return [root.getObjectByName('Services sheet') !== undefined, painted.includes('Services'), painted.includes('Orders')]
    }
    expect(sheetsAndNames()).toEqual([true, true, true])
    keepLayerNames(false)
    try {
      expect(sheetsAndNames()).toEqual([true, false, true])
    } finally {
      keepLayerNames(true)
    }
  })

  it('follows the sheets and base options, and the stage’s own setting by default', () => {
    const doc = sampleDocument()
    const plain = buildModel(doc, { sheets: false, base: false })
    expect(plain.root.getObjectByName('Base')).toBeUndefined()
    expect(plain.root.getObjectByName('Services sheet')).toBeUndefined()
    plain.dispose()

    doc.settings.showLayerPlanes = false
    const asShown = buildModel(doc)
    expect(asShown.root.getObjectByName('Services sheet')).toBeUndefined()
    expect(asShown.root.getObjectByName('Base')).toBeDefined()
    asShown.dispose()
  })

  it('has no text without a painter, and none when labels are switched off', () => {
    const painted: string[] = []
    const paint = (spec: { text: string }) => {
      painted.push(spec.text)
      return null
    }
    buildModel(sampleDocument(), {}, paint).dispose()
    expect(painted).toEqual(expect.arrayContaining(['Web app', 'API gateway', 'Orders', 'Draft', 'Backend', 'calls', 'Services', 'Clients']))
    painted.length = 0
    buildModel(sampleDocument(), { labels: false }, paint).dispose()
    expect(painted).toEqual([])
  })

  it('builds sound geometry for every kind of shape and every connector style', () => {
    const doc = createDocument('Everything')
    const layer = doc.layers[0].id
    BASIC_KINDS.forEach((kind, i) => {
      const node = createNode({ id: `n_${kind}`, layerId: layer, kind, x: (i % 5) * 220, z: Math.floor(i / 5) * 200 })
      doc.nodes[node.id] = node
    })
    const styles = [
      { dash: 'solid', arrowEnd: 'arrow' },
      { dash: 'dashed', arrowStart: 'arrow', arrowEnd: 'arrow' },
      { dash: 'dotted', arrowEnd: 'dot' },
      { dash: 'solid', arrowEnd: 'none', width: 6 },
    ] as const
    styles.forEach((style, i) => {
      const edge = createEdge({ id: `e_${i}`, source: `n_${BASIC_KINDS[i]}`, target: `n_${BASIC_KINDS[i + 5]}`, style })
      doc.edges[edge.id] = edge
    })
    const { root, dispose } = buildModel(doc)
    const all = meshes(root)
    expect(all.length).toBeGreaterThanOrEqual(BASIC_KINDS.length - 1 + styles.length)
    for (const mesh of all) expectSoundGeometry(mesh.geometry)
    dispose()
  })

  it('builds a loop as a line like any other, of sound numbers, and without the sign of its logic', () => {
    const doc = createDocument('Loops')
    const layer = doc.layers[0].id
    doc.nodes.tests = createNode({ id: 'tests', layerId: layer, label: 'Tests' })
    doc.nodes.checks = createNode({ id: 'checks', layerId: layer, kind: 'zone', x: 600, label: 'Checks' })
    doc.edges.while = { ...createEdge({ id: 'while', source: 'tests', target: 'tests' }), logic: 'while' }
    doc.edges.recursive = { ...createEdge({ id: 'recursive', source: 'tests', target: 'tests', sourceSide: 'w', style: { dash: 'dotted', arrowEnd: 'none' } }), logic: 'recursive' }
    doc.edges.quiet = createEdge({ id: 'quiet', source: 'checks', target: 'checks' })
    const { root, dispose } = buildModel(doc)
    const loops = named(root, 'Connectors')
    expect(loops.children.map((loop) => loop.name)).toEqual(['Tests to Tests', 'Tests to Tests', 'Checks to Checks'])
    // Its line and nothing else: no sign stands on a loop in the 3D file.
    expect(loops.children.map((loop) => loop.children.map((part) => part.name.replace(`${loop.name} `, '')))).toEqual([['line'], ['line'], ['line']])
    for (const mesh of meshes(loops)) expectSoundGeometry(mesh.geometry)
    root.traverse((object) => {
      expect([...object.position.toArray(), ...object.scale.toArray(), ...object.quaternion.toArray()].every(Number.isFinite)).toBe(true)
    })
    dispose()
  })

  it('gives shapes that look alike one geometry, whatever their colours', () => {
    const doc = createDocument('Fleet')
    const layer = doc.layers[0].id
    const add = (id: string, x: number, patch: object = {}) => {
      doc.nodes[id] = createNode({ id, layerId: layer, x, z: 0, label: id, ...patch })
    }
    add('one', 0, { style: { fill: '#45b6ff' } })
    add('two', 300, { style: { fill: '#ff8a3d' } })
    add('wide', 600, { size: { width: 240, depth: 80, height: 40 } })
    add('round', 900, { kind: 'ellipse' })
    const { root, dispose } = buildModel(doc)
    const body = (name: string) => named(root, `${name} shape`) as THREE.Mesh
    expect(body('two').geometry).toBe(body('one').geometry)
    expect(body('wide').geometry).not.toBe(body('one').geometry)
    expect(body('round').geometry).not.toBe(body('one').geometry)
    // The colours stay each shape's own.
    const fill = (name: string) => (body(name).material as THREE.Material[])[0].name
    expect(fill('one')).toBe('#45b6ff')
    expect(fill('two')).toBe('#ff8a3d')
    // Nothing on a body is textured, so it carries no texture coordinates.
    expect(body('one').geometry.getAttribute('uv')).toBeUndefined()
    expectSoundGeometry(body('one').geometry)
    dispose()
  })

  it('paints the label of a connector in the colours that the connector says for its text and for the plate under it', () => {
    const doc = sampleDocument()
    const asked = (): { color: string; plate?: string } | undefined => {
      const specs: Array<{ text: string; color: string; plate?: string }> = []
      buildModel(doc, {}, (spec) => (specs.push(spec), null)).dispose()
      return specs.find((spec) => spec.text === 'calls')
    }
    const usual = asked()
    expect(usual?.plate).toBe(doc.settings.background)
    Object.assign(doc.edges.e_1.style, { textBackground: '#ffe066' })
    expect(asked()).toMatchObject({ color: '#16181d', plate: '#ffe066' })
    Object.assign(doc.edges.e_1.style, { textColor: '#e5383b' })
    expect(asked()).toMatchObject({ color: '#e5383b', plate: '#ffe066' })
  })

  it('asks for the label of a connector that says that no plate is drawn with no colour of a plate and with the room of one', () => {
    const doc = sampleDocument()
    const asked = (): LabelSpec => {
      const specs: LabelSpec[] = []
      buildModel(doc, {}, (spec) => (specs.push(spec), null)).dispose()
      return specs.find((spec) => spec.text === 'calls')!
    }
    const usual = asked()
    expect(usual.plate).toBe(doc.settings.background)
    expect(usual.plateShape).toBeDefined()
    Object.assign(doc.edges.e_1.style, { textPlate: NO_TEXT_PLATE })
    expect(asked()).toEqual({ ...usual, plate: undefined })
    // Beside a colour of the plate the words stand in the colour of the line, not in the ink that reads on that plate.
    Object.assign(doc.edges.e_1.style, { textBackground: '#ffe066' })
    expect(asked()).toEqual({ ...usual, plate: undefined })
    Object.assign(doc.edges.e_1.style, { textColor: '#e5383b' })
    expect(asked()).toEqual({ ...usual, plate: undefined, color: '#e5383b' })
    // Any other word under the property is drawn with its plate.
    Object.assign(doc.edges.e_1.style, { textPlate: NO_TEXT_PLATE.toUpperCase() })
    expect(asked()).toEqual({ ...usual, plate: '#ffe066', color: '#e5383b' })
  })

  it('asks for the text of a connector at the size the connector says, else at the one its drawing says, else at the usual one, on the same plate, and for every name at its own size', () => {
    const usual = connectorTextSize(undefined, {})
    const asked = (own?: number, ofDrawing?: number) => {
      const doc = sampleDocument()
      if (own !== undefined) doc.edges.e_1.style.fontSize = own
      if (ofDrawing !== undefined) doc.settings.connectorFontSize = ofDrawing
      const specs: LabelSpec[] = []
      buildModel(doc, {}, (spec) => (specs.push(spec), null)).dispose()
      const ofConnector = specs.filter((spec) => spec.text === 'calls')
      expect(ofConnector.map((spec) => spec.fontSize)).toEqual([connectorTextSize(doc.edges.e_1, doc.settings)])
      return { size: ofConnector[0].fontSize, plate: ofConnector[0].plateShape, names: specs.filter((spec) => spec.text !== 'calls').map((spec) => [spec.text, spec.fontSize]) }
    }
    const saysNone = asked()
    const ofDrawing = asked(undefined, usual * 2)
    const own = asked(usual * 3, usual * 2)
    expect([saysNone.size, ofDrawing.size, own.size]).toEqual([usual, usual * 2, usual * 3])
    expect(saysNone.plate).toBeDefined()
    expect([ofDrawing.plate, own.plate]).toEqual([saysNone.plate, saysNone.plate])
    expect(saysNone.names.map(([text]) => text)).toEqual(expect.arrayContaining(['Web app', 'Orders', 'Draft', 'Backend', 'Services', 'Clients']))
    expect([ofDrawing.names, own.names]).toEqual([saysNone.names, saysNone.names])
  })

  it('lays the label of a connector as large as the size of its text makes it, and the line leaves a wider gap for the larger label', () => {
    const usual = connectorTextSize(undefined, {})
    // A picture four times as wide as it is high, as high as the size of its text.
    const paint: LabelPainter = (spec) => ({ image: {} as HTMLCanvasElement, width: spec.fontSize * 4, height: spec.fontSize, padX: 0, padY: 0, textHeight: spec.fontSize })
    const laid = (size?: number) => {
      const doc = createDocument('Two shapes')
      const layerId = doc.layers[0].id
      doc.nodes.a = createNode({ id: 'a', kind: 'box', label: 'Asker', x: 0, z: 0, layerId })
      doc.nodes.b = createNode({ id: 'b', kind: 'box', label: 'Answerer', x: 900, z: 0, layerId })
      doc.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b', label: 'asks', style: size === undefined ? {} : { fontSize: size } })
      const { root, dispose } = buildModel(doc, {}, paint)
      const label = named(root, 'Asker to Answerer label')
      const found = { ...widthAndDepth(label), gap: gapAlongX(named(root, 'Asker to Answerer line'), label.position.x) }
      dispose()
      return found
    }
    const asUsual = laid()
    const twice = laid(usual * 2)
    expect(asUsual.width).toBeCloseTo(usual * 4 * GLB_SCALE, 6)
    expect(asUsual.depth).toBeCloseTo(usual * GLB_SCALE, 6)
    expect(twice.width).toBeCloseTo(asUsual.width * 2, 6)
    expect(twice.depth).toBeCloseTo(asUsual.depth * 2, 6)
    // The line stops short of the label on both sides, by the same margin at both sizes.
    expect(asUsual.gap).toBeGreaterThan(asUsual.width)
    expect(twice.gap - asUsual.gap).toBeCloseTo(twice.width - asUsual.width, 6)
  })

  it('paints a label once for everything that reads and looks the same', () => {
    const doc = createDocument('Fleet')
    const layer = doc.layers[0].id
    for (const [id, label] of [['a', 'Worker'], ['b', 'Worker'], ['c', 'Queue']] as const) {
      doc.nodes[id] = createNode({ id, layerId: layer, x: id.charCodeAt(0) * 300, z: 0, label })
    }
    const painted: string[] = []
    const paint: LabelPainter = (spec) => {
      painted.push(spec.text)
      return { image: {} as HTMLCanvasElement, width: 60, height: 20, padX: 2, padY: 1, textHeight: 18 }
    }
    const { root, dispose } = buildModel(doc, { sheets: false }, paint)
    expect(painted.sort()).toEqual(['Queue', 'Worker'])
    const labels = meshes(root).filter((mesh) => mesh.name === 'Worker label')
    expect(labels).toHaveLength(2)
    expect(labels[1].material).toBe(labels[0].material)
    expect(labels[1].geometry).toBe(labels[0].geometry)
    // Two labels, two places.
    expect(labels[0].parent).not.toBe(labels[1].parent)
    dispose()
  })

  it('leaves out what "show only" has taken off the stage', () => {
    const doc = sampleDocument()
    const some = buildModel(doc, { shownNodeIds: ['n_app', 'n_api'] })
    expect(some.root.getObjectByName('Web app')).toBeDefined()
    expect(some.root.getObjectByName('API gateway')).toBeDefined()
    expect(some.root.getObjectByName('Orders')).toBeUndefined()
    expect(some.root.getObjectByName('Backend')).toBeUndefined()
    // A connector stays only when both its ends do.
    expect(named(some.root, 'Connectors').children.map((child) => child.name)).toEqual(['Web app to API gateway'])
    // The layers, their sheets and the base are the diagram's, and stay.
    expect(some.root.getObjectByName('Layer Services')).toBeDefined()
    expect(some.root.getObjectByName('Base')).toBeDefined()
    some.dispose()

    for (const everything of [null, [], undefined]) {
      const all = buildModel(doc, { shownNodeIds: everything })
      expect(all.root.getObjectByName('Orders')).toBeDefined()
      expect(named(all.root, 'Connectors').children).toHaveLength(2)
      all.dispose()
    }
  })

  it('builds shapes that have no name, and models without text, without complaint', () => {
    const complaints = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      const doc = sampleDocument()
      doc.nodes.n_api.label = ''
      buildModel(doc, { labels: false }).dispose()
      buildModel(doc).dispose()
      expect(complaints).not.toHaveBeenCalled()
    } finally {
      complaints.mockRestore()
    }
  })

  it('does not touch the geometry the stage is showing', () => {
    const doc = sampleDocument()
    const first = buildModel(doc)
    const width = () => {
      const size = new THREE.Box3().setFromObject(named(first.root, 'Web app shape')).getSize(new THREE.Vector3())
      return size.x
    }
    const before = width()
    first.dispose()
    const second = buildModel(doc)
    const again = new THREE.Box3().setFromObject(named(second.root, 'Web app shape')).getSize(new THREE.Vector3()).x
    second.dispose()
    // A second export of the same shape would come out 100 times smaller if the first had scaled the cached body.
    expect(again).toBeCloseTo(before, 6)
  })
})

/* ------------------------------------------------------------------ artwork */

/** A diagram with one shape made of the example artwork (a robot, 96 × 96, drawn in five elements). */
function robotDocument(patch: Parameters<typeof createNode>[0] | object = {}): ArchDocument {
  const doc = createDocument('Toys')
  const node = createNode({ id: 'n_robot', layerId: doc.layers[0].id, artSvg: ROBOT, label: 'Robot', x: 200, z: 100, ...patch })
  doc.nodes[node.id] = node
  return doc
}

/** The name of the material a ray meets first, going straight down (or up) through a point of the robot's picture. */
function materialAt(root: THREE.Object3D, x: number, z: number, from: 'above' | 'below' = 'above'): string | undefined {
  root.updateMatrixWorld(true)
  const mesh = named(root, 'Robot shape') as THREE.Mesh
  const shape = named(root, 'Robot')
  // Picture coordinates (0..96, y down) to the model: the footprint is centred on the shape.
  const origin = shape.localToWorld(new THREE.Vector3((x - 48) * GLB_SCALE, from === 'above' ? 5 : -5, (z - 48) * GLB_SCALE))
  const hit = new THREE.Raycaster(origin, new THREE.Vector3(0, from === 'above' ? -1 : 1, 0)).intersectObject(mesh)[0]
  if (!hit) return undefined
  const materials = mesh.material as THREE.Material[]
  return materials[hit.face?.materialIndex ?? 0].name
}

describe('buildModel with artwork shapes', () => {
  it('builds the relief the stage draws: one mesh, a primitive for each colour, in plain materials', () => {
    const { root, dispose } = buildModel(robotDocument())
    const mesh = named(root, 'Robot shape') as THREE.Mesh
    expectSoundGeometry(mesh.geometry)
    const materials = mesh.material as THREE.MeshStandardMaterial[]
    expect(materials.map((material) => material.name).sort()).toEqual(['#12331f', '#2fc55e', '#f5f7fb', '#ffd23f'])
    expect(mesh.geometry.groups).toHaveLength(4)
    expect(materials.every((material) => !material.vertexColors && !material.map)).toBe(true)
    dispose()
  })

  it('stands as tall as the relief and stays within the footprint', () => {
    const doc = robotDocument()
    const node = doc.nodes.n_robot
    const relief = buildRelief(artworkFromText(ROBOT)!, node.size, node.style.fill)
    const { root, dispose } = buildModel(doc)
    root.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(named(root, 'Robot shape'))
    expect(box.min.y).toBeCloseTo(0, 5)
    // The tallest slab, plus the hair by which its outline lies above it.
    expect(box.max.y).toBeGreaterThan(relief.height * GLB_SCALE)
    expect(box.max.y).toBeLessThan((relief.height + 1) * GLB_SCALE)
    // The picture is 96 wide and its outlines are 2.5 thick: nothing reaches further than half a line outside it.
    expect(box.min.x).toBeGreaterThanOrEqual((200 - 48 - 1.25) * GLB_SCALE - 1e-6)
    expect(box.max.x).toBeLessThanOrEqual((200 + 48 + 1.25) * GLB_SCALE + 1e-6)
    expect(box.max.x - box.min.x).toBeGreaterThan(70 * GLB_SCALE)
    dispose()
  })

  it('looks like the picture from straight above', () => {
    const { root, dispose } = buildModel(robotDocument())
    // the body, the antenna's stem and ball, the face plate, an eye (a hole in the plate), the mouth (a stroke)
    expect(materialAt(root, 20, 76)).toBe('#2fc55e')
    expect(materialAt(root, 48, 25)).toBe('#12331f')
    expect(materialAt(root, 48, 12)).toBe('#ffd23f')
    expect(materialAt(root, 30, 49)).toBe('#f5f7fb')
    expect(materialAt(root, 37, 56)).toBe('#2fc55e')
    expect(materialAt(root, 48, 74)).toBe('#12331f')
    // the outline of the body runs along its edge, and outside the picture there is nothing
    expect(materialAt(root, 12, 60)).toBe('#12331f')
    expect(materialAt(root, 4, 90)).toBeUndefined()
    dispose()
  })

  it('is closed underneath, in the colour of the shape', () => {
    const { root, dispose } = buildModel(robotDocument())
    expect(materialAt(root, 48, 60, 'below')).toBe('#2fc55e')
    expect(materialAt(root, 48, 12, 'below')).toBe('#2fc55e')
    dispose()
  })

  it('takes the shape’s fill for the body of the picture and keeps the other colours', () => {
    const { root, dispose } = buildModel(robotDocument({ style: { fill: '#c0392b' } }))
    expect(materialAt(root, 20, 76)).toBe('#c0392b')
    expect(materialAt(root, 48, 12)).toBe('#ffd23f')
    dispose()
  })

  it('follows the size, the turn and the opacity of the shape', () => {
    // A picture is fitted into its shape, never stretched: in a 192 x 48 shape the 96 x 96 robot is 48 x 48.
    const doc = robotDocument({ size: { width: 192, depth: 48, height: 10 }, rotation: 90, style: { opacity: 0.5 } })
    const { root, dispose } = buildModel(doc)
    root.updateMatrixWorld(true)
    const size = new THREE.Box3().setFromObject(named(root, 'Robot shape')).getSize(new THREE.Vector3())
    expect(size.z).toBeLessThan(50 * GLB_SCALE)
    expect(size.x).toBeLessThan(50 * GLB_SCALE)
    expect(size.z).toBeGreaterThan(30 * GLB_SCALE)
    expect(size.x).toBeGreaterThan(30 * GLB_SCALE)
    const materials = (named(root, 'Robot shape') as THREE.Mesh).material as THREE.MeshStandardMaterial[]
    expect(materials.every((material) => material.transparent && Math.abs(material.opacity - 0.5) < 1e-6)).toBe(true)
    dispose()
  })

  it('makes a see-through element see-through, and lays stroke-only pictures flat', () => {
    const glass =
      '<svg viewBox="0 0 40 40"><rect x="2" y="2" width="36" height="36" fill="#336699" data-role="body"/>' +
      '<circle cx="20" cy="20" r="10" fill="#ffffff" opacity="0.4"/></svg>'
    const lines = '<svg viewBox="0 0 40 40"><polyline points="4,4 36,4 36,36" stroke="#ff0000" stroke-width="4" fill="none"/></svg>'
    const doc = createDocument('Odd ones')
    for (const [id, artSvg] of [['n_glass', glass], ['n_lines', lines]] as const) {
      const node = createNode({ id, layerId: doc.layers[0].id, artSvg, label: id })
      doc.nodes[node.id] = node
    }
    const { root, dispose } = buildModel(doc)
    const pane = (named(root, 'n_glass shape') as THREE.Mesh).material as THREE.MeshStandardMaterial[]
    expect(pane.find((material) => material.name === '#ffffff 40%')?.transparent).toBe(true)
    expect(pane.find((material) => material.name === '#336699')?.transparent).toBe(false)
    const drawn = named(root, 'n_lines shape') as THREE.Mesh
    expectSoundGeometry(drawn.geometry)
    const flat = new THREE.Box3().setFromObject(drawn)
    expect(flat.max.y - flat.min.y).toBeLessThan(1e-6)
    // a 4-wide line with round ends reaches 2 beyond its path
    expect(flat.min.x).toBeCloseTo((4 - 2 - 20) * GLB_SCALE, 5)
    dispose()
  })

  it('captions the shape below its footprint, or on its face when the picture asks for that', () => {
    const tile = '<svg viewBox="0 0 120 60" data-label="face" data-height="12"><rect width="120" height="60" fill="#224466" data-role="body"/><rect x="4" y="4" width="20" height="52" fill="#ffcc00"/></svg>'
    const seen: Array<{ text: string; color: string; maxWidth: number }> = []
    const paint = (spec: { text: string; color: string; maxWidth: number }) => {
      seen.push({ text: spec.text, color: spec.color, maxWidth: spec.maxWidth })
      const image = { width: 200, height: 80 } as HTMLCanvasElement
      return { image, width: 50, height: 20, padX: 1, padY: 1, textHeight: 18 }
    }
    const doc = robotDocument()
    const node = createNode({ id: 'n_tile', layerId: doc.layers[0].id, artSvg: tile, label: 'Tile', x: -300 })
    doc.nodes[node.id] = node
    const { root, dispose } = buildModel(doc, {}, paint)
    // the robot's caption lies on the sheet, south of the footprint, in ink for the background
    const caption = named(root, 'Robot label')
    expect(caption.position.z).toBeGreaterThan(48 * GLB_SCALE)
    expect(caption.position.y).toBeLessThan(1 * GLB_SCALE)
    expect(seen.find((spec) => spec.text === 'Robot')?.color).toBe('#f5f7fb')
    // the tile's name lies on the tile, clear of the tallest slab under it (the raised strip), in ink for the tile's own colour
    const onFace = named(root, 'Tile label')
    expect(onFace.position.x).toBeCloseTo(0, 6)
    expect(onFace.position.z).toBeCloseTo(0, 6)
    expect(onFace.position.y).toBeGreaterThan(14.5 * GLB_SCALE)
    expect(onFace.position.y).toBeLessThan(16 * GLB_SCALE)
    // and wraps within the body, like a name on the face of a box
    expect(seen.find((spec) => spec.text === 'Tile')?.maxWidth).toBe(120 - 16)
    expect(seen.find((spec) => spec.text === 'Tile')?.color).toBe('#f5f7fb')
    dispose()
  })

  it('builds the relief once for shapes with the same picture, size, colour and opacity', () => {
    const doc = robotDocument()
    const twin = (id: string, patch: object = {}) => {
      doc.nodes[id] = createNode({ id, layerId: doc.layers[0].id, artSvg: ROBOT, label: id, x: 500, z: 100, ...patch })
    }
    twin('same')
    twin('faint', { style: { opacity: 0.5 } })
    twin('red', { style: { fill: '#ff0000' } })
    const { root, dispose } = buildModel(doc)
    const body = (name: string) => named(root, `${name} shape`) as THREE.Mesh
    expect(body('same').geometry).toBe(body('Robot').geometry)
    expect(body('same').material).toEqual(body('Robot').material)
    // Another colour is another picture; another opacity is other materials on a relief of its own.
    expect(body('red').geometry).not.toBe(body('Robot').geometry)
    expect(body('faint').geometry).not.toBe(body('Robot').geometry)
    expect((body('faint').material as THREE.Material[]).every((material) => material.transparent)).toBe(true)
    expect((body('Robot').material as THREE.Material[]).every((material) => !material.transparent)).toBe(true)
    dispose()
  })

  it('gives a shape whose artwork cannot be found the plain body of its footprint', () => {
    const doc = robotDocument()
    const node = doc.nodes.n_robot
    delete node.artSvg
    node.art = 'no-such-theme/no-such-concept'
    const { root, dispose } = buildModel(doc)
    const mesh = named(root, 'Robot shape') as THREE.Mesh
    expectSoundGeometry(mesh.geometry)
    const size = new THREE.Box3().setFromObject(mesh).getSize(new THREE.Vector3())
    expect(size.x).toBeCloseTo(96 * GLB_SCALE, 4)
    dispose()
  })
})

/* ------------------------------------------------------------------ the file */

describe('buildGlb', () => {
  withFileReader()

  it('writes a binary glTF 2.0 file with named nodes, shared materials and no scaled nodes', async () => {
    const blob = await buildGlb(sampleDocument())
    expect(blob.type).toBe('model/gltf-binary')
    const bytes = new Uint8Array(await blob.arrayBuffer())
    const { json, binaryLength, declaredLength } = readGlb(bytes)
    expect(declaredLength).toBe(bytes.byteLength)
    expect(binaryLength).toBe(json.buffers[0].byteLength)
    expect(json.asset.version).toBe('2.0')

    const names = json.nodes.map((node) => node.name)
    expect(names).toEqual(
      expect.arrayContaining(['Order flow', 'Base', 'Layer Services', 'Layer Clients', 'Web app', 'Web app shape', 'Connectors', 'Web app to API gateway line']),
    )
    for (const node of json.nodes) {
      expect(node.matrix).toBeUndefined()
      expect(node.scale).toBeUndefined()
    }
    // base + 2 sheets + 4 bodies (free text has none) + 2 connectors
    expect(json.nodes.filter((node) => node.mesh !== undefined)).toHaveLength(9)
    expect(json.meshes.every((mesh) => mesh.primitives.every((p) => p.mode === undefined || p.mode === 4))).toBe(true)

    const zone = json.materials.find((material) => material.alphaMode === 'BLEND' && material.name?.endsWith('16%'))
    expect(zone?.pbrMetallicRoughness?.baseColorFactor?.[3]).toBeCloseTo(0.16, 3)
    // The file says of the zone's wall, and of nothing else, that it is seen from both sides.
    expect(json.materials.filter((material) => material.doubleSided).map((material) => material.name?.slice(-3))).toEqual(['38%'])
    const upper = json.nodes.find((node) => node.name === 'Layer Clients')
    expect(upper?.translation?.[1]).toBeCloseTo(2.4, 5)
  })

  it('writes a shape made of artwork as one mesh with a primitive for each colour', async () => {
    const blob = await buildGlb(robotDocument())
    const { json } = readGlb(new Uint8Array(await blob.arrayBuffer()))
    const shape = json.nodes.find((node) => node.name === 'Robot shape')
    expect(shape?.mesh).toBeDefined()
    const primitives = json.meshes[shape?.mesh as number].primitives
    expect(primitives).toHaveLength(4)
    const colours = primitives.map((primitive) => json.materials[primitive.material as number].name).sort()
    expect(colours).toEqual(['#12331f', '#2fc55e', '#f5f7fb', '#ffd23f'])
  })

  it('writes the geometry of shapes that look alike once, however many there are', async () => {
    const fleet = (count: number): ArchDocument => {
      const doc = createDocument('Fleet')
      for (let i = 0; i < count; i++) {
        const node = createNode({ id: `n_${i}`, layerId: doc.layers[0].id, x: i * 220, z: 0, label: '', style: { fill: i % 2 ? '#45b6ff' : '#ff8a3d' } })
        doc.nodes[node.id] = node
      }
      return doc
    }
    const write = async (count: number) => {
      const bytes = new Uint8Array(await (await buildGlb(fleet(count), { base: false, sheets: false })).arrayBuffer())
      return { bytes, ...readGlb(bytes) }
    }
    const two = await write(2)
    const shapes = two.json.nodes.filter((node) => node.name?.endsWith(' shape'))
    expect(shapes).toHaveLength(2)
    const [first, second] = shapes.map((shape) => two.json.meshes[shape.mesh as number])
    // Two colours make two meshes, drawn from the same vertices and the same triangles.
    expect(second.primitives.map((p) => p.attributes.POSITION)).toEqual(first.primitives.map((p) => p.attributes.POSITION))
    expect(second.primitives.map((p) => p.attributes.NORMAL)).toEqual(first.primitives.map((p) => p.attributes.NORMAL))
    expect(second.primitives.map((p) => p.indices)).toEqual(first.primitives.map((p) => p.indices))
    expect(second.primitives.map((p) => p.material)).not.toEqual(first.primitives.map((p) => p.material))
    expect(first.primitives[0].attributes.TEXCOORD_0).toBeUndefined()

    // Forty shapes of two colours: the geometry is in the file once, and each further shape costs only its node.
    const forty = await write(40)
    expect(forty.json.nodes.filter((node) => node.name?.endsWith(' shape'))).toHaveLength(40)
    expect(forty.binaryLength).toBe(two.binaryLength)
    expect(forty.json.meshes).toHaveLength(2)
  })

  it('writes an empty diagram without complaint', async () => {
    const blob = await buildGlb(createDocument('Nothing yet'))
    const { json } = readGlb(new Uint8Array(await blob.arrayBuffer()))
    expect(json.nodes.some((node) => node.name === 'Nothing yet')).toBe(true)
  })
})

describe('a sticky note in the model', () => {
  const typed = '# Plan\n\nBuy **fresh** milk at [the shop](https://shop.example/milk)\n\n- call *Ada*'
  const words = 'Plan\nBuy fresh milk at the shop\n- call Ada'

  /** What is painted for one sticky note with these words, and the names of the objects made for it. */
  function modelOf(labelAs?: 'markdown'): { painted: string[]; names: string[] } {
    const doc = createDocument('A note')
    doc.nodes.note = createNode({ id: 'note', layerId: doc.layers[0].id, kind: 'note', label: typed })
    if (labelAs) doc.nodes.note.labelAs = labelAs
    doc.nodes.desk = createNode({ id: 'desk', layerId: doc.layers[0].id, label: 'Desk', x: 600 })
    doc.edges.line = createEdge({ id: 'line', source: 'note', target: 'desk' })
    const painted: string[] = []
    const paint: LabelPainter = (spec: LabelSpec) => {
      painted.push(spec.text)
      return { image: {} as HTMLCanvasElement, width: spec.fontSize * 4, height: spec.fontSize, padX: 0, padY: 0, textHeight: spec.fontSize }
    }
    const { root, dispose } = buildModel(doc, {}, paint)
    const names: string[] = []
    root.traverse((object) => void names.push(object.name))
    dispose()
    return { painted, names }
  }

  it('that is a small document is painted and named by its words, without its marks and without the address of a link', () => {
    const { painted, names } = modelOf('markdown')
    expect(painted).toContain(words)
    expect(names).toEqual(expect.arrayContaining(['Plan Buy fresh milk at the shop - call Ada', 'Plan Buy fresh milk at the shop - call Ada label']))
    expect([...painted, ...names].filter((said) => /\*\*|# Plan|shop\.example/.test(said))).toEqual([])
  })

  it('that is a plain note is painted to the letter, stars and all', () => {
    expect(modelOf().painted).toContain(typed)
  })

  it('gives its words to the name of a connector that leaves it where it is a small document, and its text as typed where it is plain', () => {
    expect(modelOf('markdown').names).toContain('Plan Buy fresh milk at the shop - call Ada to Desk')
    expect(modelOf().names.filter((name) => name.endsWith(' to Desk') && name.includes('**fresh**'))).toHaveLength(1)
  })
})

describe('the name of a shape whose style says how it is shown, in the model', () => {
  const paint: LabelPainter = () => ({ image: {} as HTMLCanvasElement, width: 60, height: 20, padX: 2, padY: 1, textHeight: 18 })

  /** The names of the meshes of two boxes, Ferry and Quay: the drawing shows names one way, and Ferry says the other of its own. */
  function namesOf(own: 'flat' | 'billboard'): string[] {
    const doc = createDocument('Harbour')
    doc.settings.labelMode = own === 'flat' ? 'billboard' : 'flat'
    const layerId = doc.layers[0].id
    doc.nodes.ferry = createNode({ id: 'ferry', layerId, x: 0, z: 0, label: 'Ferry', style: { labelMode: own } })
    doc.nodes.quay = createNode({ id: 'quay', layerId, x: 300, z: 0, label: 'Quay' })
    const { root, dispose } = buildModel(doc, { sheets: false }, paint)
    const names = meshes(root).map((mesh) => mesh.name)
    dispose()
    return names
  }
  /** A tag is written twice, to be read from the front and from the back; a name that lies is written once. */
  const tags = (names: readonly string[]): string[] => names.filter((name) => name.endsWith(' label (back)'))

  it('writes no tag for the one name that says flat among names that float', () => {
    const names = namesOf('flat')
    expect(tags(names)).toEqual(['Quay label (back)'])
    expect(names.filter((name) => name === 'Ferry label')).toHaveLength(1)
  })

  it('writes a tag for the one name that says billboard among names that lie', () => {
    const names = namesOf('billboard')
    expect(tags(names)).toEqual(['Ferry label (back)'])
    expect(names.filter((name) => name === 'Quay label')).toHaveLength(1)
  })
})
