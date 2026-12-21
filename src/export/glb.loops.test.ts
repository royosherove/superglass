import type * as THREE from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import { archHops, pointsOver } from '../geometry/homeLoopArch'
import type { LoopTrip } from '../geometry/homeLoopArch'
import { layoutHomeLoops, ringPoint } from '../geometry/homeLoopLayout'
import { drawingOf, passing } from '../geometry/testing/homeLoops'
import type { Placed } from '../geometry/testing/homeLoops'
import { homeLoopsOf, putHomeLoop } from '../model/homeLoop'
import { withManyHomeLoops } from '../model/testing/homeLoops'
import type { ArchDocument, Color, HomeLoop, ID, Vec3 } from '../model/types'
import { standAsArch, USUAL_ARCH } from '../scene/homeLoops/arched'
import { HOME_LOOP_LOOK, HOME_LOOP_SHADOW, hopStep, SHADOW_DASHES } from '../scene/homeLoops/drawn'
import type { DrawnHomeLoop } from '../scene/homeLoops/drawn'
import { drawLoop, loopsToDraw } from '../scene/homeLoops/sheaves'
import type { LoopToDraw } from '../scene/homeLoops/sheaves'
import { homeLoopName, homeLoopsToDraw } from './flat/homeLoops'
import { buildGlb, buildModel, GLB_SCALE } from './glb'
import type { GlbOptions } from './glb'
import { readGlb, readMesh, withFileReader } from './testing/glbFile'
import { expectSoundGeometry } from './testing/soundGeometry'

/** The loops of a drawing in its saved 3D model file: what the 3D view draws of each at rest. */

withFileReader()

/** A pottery: what leaves the kiln goes to the glaze and comes back. */
const KILN: Placed = { id: 'Kiln', x: 0, z: 0 }
const GLAZE: Placed = { id: 'Glaze', x: 420, z: 0 }
const LOOP = 'Kiln>Glaze'
const NAME = 'Loop from Kiln to Glaze'
const LINE = `${NAME} line`
const DASHED = `${NAME} dashed line`
/** Half the width of the line of a loop: the radius of its tubes. */
const RADIUS = HOME_LOOP_LOOK.width / 2
/** A gap of the dashed line, in the units of a drawing. */
const GAP = SHADOW_DASHES.gap * HOME_LOOP_SHADOW.width
/** How near a corner of a tube lies to a point of its line where a run ends: on it, as a file holds a number. */
const ON_IT = 1e-2
/** How near the dashed line lies to a point of its way: within a gap. */
const WITHIN_A_GAP = GAP + 1

const pottery = (more: Placed[] = []): ArchDocument => drawingOf([KILN, GLAZE, ...more], [['Kiln', 'Glaze']])

/** The drawing with this laid beside the keys of one of its loops. The drawing itself is changed and handed back. */
function holding(doc: ArchDocument, held: Partial<HomeLoop>, id = LOOP): ArchDocument {
  putHomeLoop(doc, { ...(homeLoopsOf(doc).find((loop) => loop.id === id) as HomeLoop), ...held })
  return doc
}

/** The shapes of a drawing that stand on a layer in sight, less those that are told. */
const inSight = (doc: ArchDocument, less: readonly ID[] = []): Set<ID> =>
  new Set(Object.values(doc.nodes).flatMap((node) => (doc.layers.find((layer) => layer.id === node.layerId)?.visible && !less.includes(node.id) ? [node.id] : [])))

/** The loops that the 3D view draws of a drawing, as the stage asks for them. */
const onStage = (doc: ArchDocument, less: readonly ID[] = []): LoopToDraw[] => loopsToDraw(doc, layoutHomeLoops(doc, { shown: inSight(doc, less) }), 1, true)

/** What the 3D view draws of one loop at rest. */
const drawnOnStage = (doc: ArchDocument, trip: LoopTrip = USUAL_ARCH, id = LOOP): DrawnHomeLoop => drawLoop(onStage(doc).find((loop) => loop.id === id) as LoopToDraw, trip)

const loopsOf = (doc: ArchDocument, options: GlbOptions = {}): THREE.Object3D | undefined => buildModel(doc, { labels: false, ...options }).root.getObjectByName('Loops')

const meshOf = (doc: ArchDocument, name: string, options: GlbOptions = {}): THREE.Mesh | undefined => loopsOf(doc, options)?.getObjectByName(name) as THREE.Mesh | undefined

/** The corners of a mesh, in the units of the drawing. */
function corners(mesh: THREE.Mesh | undefined): Vec3[] {
  if (!mesh) throw new Error('The model holds no such mesh.')
  const position = mesh.geometry.getAttribute('position')
  return Array.from({ length: position.count }, (_, at) => ({ x: position.getX(at) / GLB_SCALE, y: position.getY(at) / GLB_SCALE, z: position.getZ(at) / GLB_SCALE }))
}

/** How far the nearest corner of a mesh is from a point, in the units of the drawing. */
const nearest = (mesh: THREE.Mesh | undefined, to: Vec3): number => Math.min(...corners(mesh).map((corner) => Math.hypot(corner.x - to.x, corner.y - to.y, corner.z - to.z)))

/** The colour of a mesh: its one material is named by it. */
const colourOf = (mesh: THREE.Mesh | undefined): string | undefined => (mesh?.material as THREE.Material | undefined)?.name

const highest = (mesh: THREE.Mesh | undefined): number => Math.max(...corners(mesh).map((corner) => corner.y))

const topOf = (drawn: DrawnHomeLoop): number => Math.max(...drawn.segments.map((point) => point.y))

async function fileOf(doc: ArchDocument, options: GlbOptions = {}): Promise<Uint8Array> {
  return new Uint8Array(await (await buildGlb(doc, { labels: false, ...options })).arrayBuffer())
}

describe('one loop on one layer', () => {
  it('is one group of its name with a line and a dashed line, and the line is as high as the arch of the stage', () => {
    const doc = pottery()
    const loops = loopsOf(doc)
    expect(loops?.children.map((child) => child.name)).toEqual([NAME])
    expect(loops?.children[0].children.map((child) => child.name)).toEqual([LINE, DASHED])
    const drawn = drawnOnStage(doc)
    expect(topOf(drawn)).toBeGreaterThan(drawn.height + 20)
    expect(Math.abs(highest(meshOf(doc, LINE)) - topOf(drawn))).toBeLessThanOrEqual(RADIUS + ON_IT)
    // The dashed line lies on the floor of the layer, where the stage lays it.
    expect(Math.abs(highest(meshOf(doc, DASHED)) - drawn.height)).toBeLessThanOrEqual(RADIUS + ON_IT)
  })

  it('the file read back holds the group, the two meshes and the top of the arch', async () => {
    const doc = pottery()
    const bytes = await fileOf(doc)
    const { json } = readGlb(bytes)
    const group = json.nodes.find((node) => node.name === 'Loops')
    expect(group?.children?.map((child) => json.nodes[child].name)).toEqual([NAME])
    expect(json.nodes.filter((node) => node.name?.startsWith('Loop from')).map((node) => node.name)).toEqual(expect.arrayContaining([NAME, LINE, DASHED]))
    expect(Math.abs(readMesh(bytes, LINE).max[1] / GLB_SCALE - topOf(drawnOnStage(doc)))).toBeLessThanOrEqual(RADIUS + ON_IT)
  })

  it('the line is in the colour of the loop as the stage shows it, and the dashed line in the quieter colour of its shadow', () => {
    const doc = pottery()
    const drawn = drawnOnStage(doc)
    expect(colourOf(meshOf(doc, LINE))).toBe(drawn.color)
    expect(colourOf(meshOf(doc, DASHED))).toBe(drawn.shadow?.color)
    expect(drawn.shadow?.color).not.toBe(drawn.color)
  })
})

describe('a side that a point bends', () => {
  it('the side that lies: the dashed line reaches where the bent side lies, and that of the plain loop does not', () => {
    const bent = holding(pottery(), { backBends: [{ at: 0.4, by: 2.2 }] })
    const laid = onStage(bent)[0].laid
    const { x, z } = ringPoint(laid, laid.bend?.points?.[0].a as number)
    const there = { x, y: drawnOnStage(bent).height, z }
    expect(nearest(meshOf(bent, DASHED), there)).toBeLessThan(WITHIN_A_GAP)
    expect(nearest(meshOf(pottery(), DASHED), there)).toBeGreaterThan(3 * WITHIN_A_GAP)
  })

  it('the side that stands: the feet of the arch stand where the stage has them', () => {
    const bent = holding(pottery(), { outBends: [{ at: 0.4, by: 2.2 }] })
    const arch = drawnOnStage(bent).segments
    const feet = [arch[0], arch[arch.length - 1]]
    const line = meshOf(bent, LINE)
    for (const foot of feet) expect(nearest(line, foot)).toBeLessThan(ON_IT)
    // The point moved a foot of the arch on the stage, and the file follows it: the plain arch does not stand there.
    const plain = meshOf(pottery(), LINE)
    expect(Math.max(...feet.map((foot) => nearest(plain, foot)))).toBeGreaterThan(ON_IT)
  })
})

describe('a trip that passes a shape that is shown', () => {
  it('is as many hops as the stage asks for, each from foot to foot, and comes down on the top of that shape', () => {
    const doc = passing(pottery([{ id: 'Wheel', x: 210, z: -170 }]), LOOP, 'Kiln', ['Wheel'])
    const [{ laid, home, end, arch, passed }] = onStage(doc)
    if (!arch || !passed) throw new Error('The loop has no heights.')
    const hops = archHops(laid, home, end, arch, passed, USUAL_ARCH)
    expect(hops).toHaveLength(2)
    const line = meshOf(doc, LINE)
    const ways = hops.map((hop) => pointsOver(laid, hop.outside, hop.heights, hopStep(laid, hop.outside)))
    // A run of the line ends at each foot of each hop: only there a corner of a tube lies on its line.
    for (const way of ways) for (const foot of [way[0], way[way.length - 1]]) expect(nearest(line, foot)).toBeLessThan(ON_IT)
    const landing = ways[0][ways[0].length - 1]
    expect(landing.y).toBeCloseTo(passed.out[0].top, 6)
    // Nothing is drawn across the top of the shape: over its middle the line is not there.
    const wheel = doc.nodes.Wheel.position
    expect(nearest(line, { x: wheel.x, y: landing.y, z: wheel.z })).toBeGreaterThan(4 * RADIUS)
  })
})

describe('a trip that the loop hides', () => {
  afterEach(() => standAsArch(USUAL_ARCH))

  it.each([
    ['wayOut', 'out'],
    ['wayOut', 'back'],
    ['wayBack', 'out'],
    ['wayBack', 'back'],
  ] as const)('where the %s stands and the trip %s is hidden, the hidden trip is not in the file and the other is', (trip, hidden) => {
    standAsArch(trip)
    const doc = holding(pottery(), { hidden })
    const floor = drawnOnStage(doc, trip).height
    const line = meshOf(doc, LINE)
    const dashed = meshOf(doc, DASHED)
    if ((trip === 'wayOut') === (hidden === 'out')) {
      // The arch is gone: the other trip lies as the dashed line, and what is left of the line is its arrowhead on the floor.
      expect(dashed).toBeDefined()
      expect(line ? highest(line) : floor).toBeLessThan(floor + 6)
    } else {
      // The trip that lies is gone: the arch stands alone.
      expect(dashed).toBeUndefined()
      expect(highest(line)).toBeGreaterThan(floor + 20)
    }
    // Shown whole, the loop has both.
    const whole = pottery()
    expect(meshOf(whole, LINE)).toBeDefined()
    expect(meshOf(whole, DASHED)).toBeDefined()
  })

  it('the trip that stands is the one that the stage is told: the feet of the other arch are not in the file', () => {
    const doc = pottery()
    const [out, back] = (['wayOut', 'wayBack'] as const).map((trip) => drawnOnStage(doc, trip).segments)
    standAsArch('wayBack')
    const line = meshOf(doc, LINE)
    expect(nearest(line, back[0])).toBeLessThan(ON_IT)
    expect(nearest(line, out[0])).toBeGreaterThan(ON_IT)
  })
})

describe('a loop between two layers', () => {
  it('has an upright piece of its dashed line that reaches the base of its end', () => {
    const doc = drawingOf([KILN, { ...GLAZE, layer: 'Shelf' }], [['Kiln', 'Glaze']])
    const [{ arch, level }] = onStage(doc)
    if (!arch) throw new Error('The loop has no heights.')
    expect(arch.endBase).toBeGreaterThan(level + 50)
    const top = highest(meshOf(doc, DASHED))
    expect(top).toBeLessThanOrEqual(arch.endBase + ON_IT)
    expect(top).toBeGreaterThan(arch.endBase - WITHIN_A_GAP)
  })
})

describe('a loop of which a shape is not in the file', () => {
  const SHED: Placed = { id: 'Shed', x: 400, z: 150 }
  const YARD: Placed = { ...SHED, layer: 'Yard' }
  const both = (shed: Placed): ArchDocument => drawingOf([KILN, GLAZE, shed], [['Kiln', 'Glaze'], ['Kiln', 'Shed']])
  const alone = (shed: Placed): ArchDocument => drawingOf([KILN, GLAZE, shed], [['Kiln', 'Glaze']])
  const outOfSight = (doc: ArchDocument): ArchDocument => {
    for (const layer of doc.layers) if (layer.id === 'Yard') layer.visible = false
    return doc
  }
  const numbers = (mesh: THREE.Mesh | undefined): number[] => corners(mesh).flatMap(({ x, y, z }) => [x, y, z])

  it('an end that is not among the shapes to show: the loop is left out and takes no room among the others', () => {
    const shown = { shownNodeIds: ['Kiln', 'Glaze'] }
    expect(loopsOf(both(SHED), shown)?.children.map((child) => child.name)).toEqual([NAME])
    expect(numbers(meshOf(both(SHED), LINE, shown))).toEqual(numbers(meshOf(alone(SHED), LINE, shown)))
    expect(numbers(meshOf(both(SHED), DASHED, shown))).toEqual(numbers(meshOf(alone(SHED), DASHED, shown)))
    // Shown, the second loop takes room: the first is not laid as it is alone.
    expect(loopsOf(both(SHED))?.children.map((child) => child.name)).toEqual([NAME, 'Loop from Kiln to Shed'])
    expect(numbers(meshOf(both(SHED), DASHED))).not.toEqual(numbers(meshOf(alone(SHED), DASHED)))
  })

  it('an end on a layer out of sight: the same', () => {
    const doc = outOfSight(both(YARD))
    expect(loopsOf(doc)?.children.map((child) => child.name)).toEqual([NAME])
    expect(numbers(meshOf(doc, LINE))).toEqual(numbers(meshOf(outOfSight(alone(YARD)), LINE)))
    expect(numbers(meshOf(doc, DASHED))).toEqual(numbers(meshOf(outOfSight(alone(YARD)), DASHED)))
  })

  it('the file holds the loops that the stage and the flat files draw, in their order', () => {
    const doc = withManyHomeLoops(pottery(), 12)
    const less = ['s1']
    const shown = inSight(doc, less)
    const nameOf = (id: ID): string => doc.nodes[id].label
    const flat = homeLoopsToDraw(doc, shown).map(({ loop }) => homeLoopName(nameOf(loop.home), nameOf(loop.end)))
    expect(onStage(doc, less).map((loop) => homeLoopName(nameOf(loop.home.id), nameOf(loop.end.id)))).toEqual(flat)
    expect(flat.length).toBeGreaterThan(4)
    expect(flat.length).toBeLessThan(13)
    expect(loopsOf(doc, { shownNodeIds: [...shown] })?.children.map((child) => child.name)).toEqual(flat)
  })
})

describe('a drawing that a stranger wrote', () => {
  const BREAK = String.fromCharCode(10)
  const LONG = `${'Slipware '.repeat(20)}${BREAK}${'stoneware '.repeat(12)}`.slice(0, 300)

  function strange(): ArchDocument {
    const doc = drawingOf(
      [KILN, GLAZE, { id: 'Bench', x: 0, z: 420 }, { id: 'Store', x: -420, z: 0 }, { id: 'Lost', x: 420, z: 420 }],
      [['Kiln', 'Glaze'], ['Kiln', 'Bench'], ['Kiln', 'Store'], ['Bench', 'Lost']],
    )
    holding(doc, { color: 'no colour at all' as Color })
    doc.nodes.Bench.label = '__proto__'
    doc.nodes.Store.label = LONG
    doc.nodes.Lost.position.x = Number.POSITIVE_INFINITY
    return doc
  }

  it('a colour that is no colour, a place that is not finite, a shape named as a key of every object and a name of 300 letters: every mesh of a loop is sound', () => {
    expect(LONG).toHaveLength(300)
    const loops = loopsOf(strange())
    expect(loops?.children.map((child) => child.name)).toEqual([NAME, 'Loop from Kiln to __proto__', `Loop from Kiln to ${LONG.replace(BREAK, ' ').slice(0, 60)}`])
    let meshes = 0
    loops?.traverse((part) => {
      const mesh = part as THREE.Mesh
      if (!mesh.isMesh) return
      meshes++
      expectSoundGeometry(mesh.geometry)
      expect((mesh.material as THREE.Material).name).toMatch(/^#[0-9a-f]{6}$/)
    })
    expect(meshes).toBe(6)
  })

  it('the file is written and names each loop once', async () => {
    const { json } = readGlb(await fileOf(strange()))
    const group = json.nodes.find((node) => node.name === 'Loops')
    expect(group?.children).toHaveLength(3)
    expect(json.nodes.filter((node) => node.name?.includes(BREAK))).toEqual([])
  })
})

describe('a drawing with no loop', () => {
  it('has no group of loops', async () => {
    const doc = drawingOf([KILN, GLAZE], [])
    expect(loopsOf(doc)).toBeUndefined()
    expect(readGlb(await fileOf(doc)).json.nodes.some((node) => node.name === 'Loops')).toBe(false)
  })

  it('a loop that is not drawn changes no byte of the file', async () => {
    const yard: Placed = { id: 'Shed', x: 400, z: 150, layer: 'Yard' }
    const hide = (doc: ArchDocument): ArchDocument => {
      for (const layer of doc.layers) if (layer.id === 'Yard') layer.visible = false
      return doc
    }
    const withIt = await fileOf(hide(drawingOf([KILN, yard], [['Kiln', 'Shed']])))
    const without = await fileOf(hide(drawingOf([KILN, yard], [])))
    expect(withIt.length).toBe(without.length)
    expect(Buffer.from(withIt).equals(Buffer.from(without))).toBe(true)
  })
})

describe('what the loops of a drawing cost a file', () => {
  it('two meshes a loop at the most, and two materials for the loops of one colour', () => {
    const doc = withManyHomeLoops(pottery(), 40)
    const loops = loopsOf(doc)
    expect(loops?.children.length).toBe(onStage(doc).length)
    expect(loops?.children.length).toBeGreaterThan(20)
    const materials = new Set<THREE.Material>()
    for (const loop of loops?.children ?? []) {
      expect(loop.children.length).toBeLessThanOrEqual(2)
      for (const part of loop.children) materials.add((part as THREE.Mesh).material as THREE.Material)
    }
    expect(materials.size).toBe(2)
  })
})
