// @vitest-environment jsdom
import { createRoot, extend } from '@react-three/fiber'
import type { ReconcilerRoot, RootState, RootStore } from '@react-three/fiber'
import { act, Profiler } from 'react'
import type { ReactNode, Ref } from 'react'
import * as THREE from 'three'
import { Raycaster, Vector3 } from 'three'
import type { Material, Mesh, Object3D, WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * A shape steps back while something else is lit (docs/design/ai-factory-core.md 5.1, 5.2): the real shape
 * components in a react-three-fiber scene with no graphics card behind it, the real stores, and a stand-in for
 * the stage contract that says how far forward each shape stands. What is checked is what each piece of a
 * shape is painted with. How that looks is checked against the running app.
 */

/** What `stationLook(id).emphasis` answers, by shape; 1 for a shape that is not named. */
const emphasis = vi.hoisted(() => new Map<string, number>())
/** What `stationLook(id).lit` answers, by shape; the field is absent for a shape that is not named. */
const lits = vi.hoisted(() => new Map<string, number>())
const looks = vi.hoisted(() => ({ asked: 0 }))
/** What `nodePulse(id)` answers, by shape; 0 for a shape that is not named. */
const pulses = vi.hoisted(() => new Map<string, number>())
/** What `nodeWorking(id)` answers, by shape; nothing for a shape that is not named. */
const workings = vi.hoisted(() => new Map<string, { own: boolean; strength: number; beats: boolean }>())

vi.mock('../../factory/stage', () => ({
  stationLook: (id: string) => {
    looks.asked++
    return { pulse: 0, emphasis: emphasis.get(id) ?? 1, now: null, badge: null, tint: null, mark: null, ...(lits.has(id) ? { lit: lits.get(id) } : null) }
  },
}))

/** What the sheets over a shape let through of it, by shape; all of it for a shape that is not named. */
const through = vi.hoisted(() => new Map<string, number>())

vi.mock('../stage/sheets/floorView', async (original) => ({
  ...(await original<typeof import('../stage/sheets/floorView')>()),
  nodeThroughSheets: (_doc: unknown, node: { id: string }) => through.get(node.id) ?? 1,
}))

// The pulse is the flow module's to answer, in either interface: a shape only goes on asking for it.
vi.mock('../../sim/pulse', () => ({
  nodePulse: (id: string) => pulses.get(id) ?? 0,
  nodeWorking: (id: string) => workings.get(id),
  workingBeat: () => 1,
  flowIsAnimating: () => false,
}))

// The scene's text and lines need a graphics card and a font file. Stand-ins with the same handles: a text
// whose strength is its `fillOpacity`, a line that is a blended mesh drawn over everything.
vi.mock('@react-three/drei', () => ({
  Text: ({ ref, children, raycast }: { ref?: Ref<Mesh>; children?: ReactNode; raycast?: Mesh['raycast'] }) => (
    <mesh ref={ref} name="text" userData={{ text: children }} {...(raycast ? { raycast } : null)}>
      <meshBasicMaterial transparent />
    </mesh>
  ),
  Billboard: ({ children, position }: { children?: ReactNode; position?: [number, number, number] }) => <group position={position}>{children}</group>,
  Line: ({ renderOrder }: { renderOrder?: number }) => (
    <mesh name="line" renderOrder={renderOrder} raycast={() => null}>
      <meshBasicMaterial transparent depthTest={false} depthWrite={false} />
    </mesh>
  ),
}))

import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument, LabelMode } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { beginLayerMotion, layerMotionFrame, resetLayerMotion, TRAVEL_MS } from '../layerMotion/motion'
import { smallName } from '../names'
import { START_COLOR } from '../reach/startMark'
import { shapesMoved } from '../shapesMoved'
import { DIMMED_OPACITY, ORDER, PULSE_BUMP, PULSE_GLOW, PULSE_RISE_MOST } from './constants'
import { NOTHING_TYPED, useNameTyped } from './nameTyped'
import { LeavingNodeMesh, NodeMesh } from './NodeMesh'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

// What the app's canvas does when it mounts: every three.js class can be written as an element.
extend(THREE as unknown as Parameters<typeof extend>[0])

/** Two basic shapes with a border (one opens into a diagram of its own), a shape made of artwork, a zone. */
function diagram(): ArchDocument {
  const doc = createDocument('Test')
  const layerId = doc.layers[0].id
  const add = (input: Parameters<typeof createNode>[0]) => {
    const node = createNode(input)
    doc.nodes[node.id] = node
    return node
  }
  add({ id: 'box', kind: 'box', layerId, x: 0, label: 'Queue', style: { strokeWidth: 2 } })
  add({ id: 'inner', kind: 'roundedBox', layerId, x: 300, label: 'Pipeline', style: { strokeWidth: 2 } }).explodesTo = 'd_inner'
  add({ id: 'robot', art: 'tiles/planning', layerId, x: 600, label: 'Planning' })
  add({ id: 'zone', kind: 'zone', layerId, x: 300, z: 400, label: 'Sandbox' })
  add({ id: 'faint', kind: 'box', layerId, x: 900, label: 'Half there', style: { opacity: 0.6 } })
  return doc
}

interface Part {
  /** What the piece is: the fill of a body, its border, a name, a mark… */
  kind: string
  opacity: number
  transparent: boolean
  depthWrite: boolean
  castShadow: boolean
}

let root: ReconcilerRoot<HTMLCanvasElement>
let store: RootStore
let time = 0

function state(): RootState {
  return store.getState()
}

/** Draws one frame: the frame callbacks run, as they do before every picture of the stage. */
function frame(): void {
  act(() => {
    time += 1 / 60
    state().advance(time)
  })
}

function shape(id: string): Object3D {
  const group = state().scene.getObjectByName(`node:${id}`)
  if (!group) throw new Error(`No shape ${id} in the scene`)
  return group
}

/** The one material a piece is painted with, if it is painted at all. */
function materialOf(object: Object3D): Material | undefined {
  const material = (object as Mesh).material as Material | Material[] | undefined
  return Array.isArray(material) ? material[0] : material
}

/** Everything a shape is drawn from that would reach the screen, with what it is painted with. */
function parts(id: string): Part[] {
  const group = shape(id)
  // The pieces of a basic shape's body are the first things in its group: the fill, then the border, then the details.
  const body = group.children.filter((child) => {
    const type = materialOf(child)?.type
    return child.visible && (type === 'MeshStandardMaterial' || type === 'MeshBasicMaterial')
  })
  const out: Part[] = []
  group.traverse((object) => {
    const mesh = object as Mesh & { fillOpacity?: number }
    const material = materialOf(object)
    if (!material) return
    for (let o: Object3D | null = object; o; o = o.parent) if (!o.visible) return
    let inBadge = false
    for (let o: Object3D | null = object; o && o !== group; o = o.parent) if (o.name === 'node-badge') inBadge = true
    let kind: string
    if (inBadge) kind = 'badge'
    else if (mesh.name === 'text') kind = 'name'
    else if (mesh.name === 'line') kind = 'outline'
    else if (mesh.renderOrder === ORDER.glow) kind = 'glow'
    else if (material.type === 'MeshLambertMaterial') kind = 'art'
    else if (material.type === 'MeshBasicMaterial' && mesh.parent === group) kind = 'border, highlighted'
    else if (material.type === 'MeshStandardMaterial' && mesh.parent === group) kind = `body ${body.indexOf(mesh)}`
    else kind = material.type
    out.push({
      kind,
      opacity: kind === 'name' ? (mesh.fillOpacity ?? Number.NaN) : material.opacity,
      transparent: material.transparent,
      depthWrite: material.depthWrite,
      castShadow: mesh.castShadow,
    })
  })
  return out
}

function opacities(id: string): Record<string, number[]> {
  const out: Record<string, number[]> = {}
  for (const part of parts(id)) (out[part.kind] ??= []).push(part.opacity)
  return out
}

/** Whether a ray straight down onto the middle of a shape lands on it, as the pointer's would. */
function pointedAt(id: string): boolean {
  const group = shape(id)
  state().scene.updateMatrixWorld(true)
  const centre = group.getWorldPosition(new Vector3())
  const ray = new Raycaster(new Vector3(centre.x, 500, centre.z), new Vector3(0, -1, 0))
  return ray.intersectObject(group, true).length > 0
}

/** Puts shapes on the stage. They are painted when they are mounted; `draw` also draws a first frame. */
function mount(ids: readonly string[], draw = true): void {
  act(() => {
    store = root.render(
      <>
        {ids.map((id) => (
          <NodeMesh key={id} id={id} />
        ))}
      </>,
    )
  })
  if (draw) frame()
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  emphasis.clear()
  lits.clear()
  pulses.clear()
  workings.clear()
  through.clear()
  looks.asked = 0
  time = 0
  useUI.setState({ appMode: 'factory', viewMode: '3d', hoveredNodeId: null, selection: { nodeIds: [], edgeIds: [] }, focusLayerIds: [], exporting: false, editing: null })
  useDoc.getState().setDocument(diagram())
  const canvas = document.createElement('canvas')
  // No graphics card: the scene graph, the frame callbacks and the materials are all there is to look at.
  const renderer = {
    render: () => {},
    setSize: () => {},
    setPixelRatio: () => {},
    getPixelRatio: () => 1,
    dispose: () => {},
    domElement: canvas,
    shadowMap: { enabled: true, type: 1, needsUpdate: false },
    xr: { enabled: false, isPresenting: false, addEventListener: () => {}, removeEventListener: () => {}, setAnimationLoop: () => {} },
  } as unknown as WebGLRenderer
  root = createRoot(canvas)
  void root.configure({ gl: renderer, frameloop: 'never', dpr: 1, size: { width: 800, height: 600, top: 0, left: 0 } })
})

afterEach(() => {
  act(() => root.unmount())
  globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
})

describe('a shape while nothing is lit', () => {
  it('is painted as it always was: solid, in the depth buffer, casting its shadow', () => {
    mount(['box', 'inner', 'robot', 'zone', 'faint'])
    for (const part of parts('box')) {
      if (part.kind === 'name') expect(part.opacity).toBe(1)
      else expect(part).toMatchObject({ opacity: 1, transparent: false, depthWrite: true })
    }
    expect(parts('box').filter((part) => part.kind.startsWith('body')).every((part) => part.castShadow)).toBe(true)
    expect(opacities('robot').art.every((opacity) => opacity === 1)).toBe(true)
    expect(opacities('inner').badge).toEqual([1, 1])
    // A shape that is see-through by itself is exactly as see-through as it says.
    expect(opacities('faint')['body 0']).toEqual([0.6])
  })

  it('asks the stage how far forward it stands on every frame, and paints nothing again while the answer holds', () => {
    mount(['box'])
    const fill = parts('box')[0]
    const asked = looks.asked
    frame()
    frame()
    expect(looks.asked).toBe(asked + 2)
    expect(parts('box')[0]).toEqual(fill)
  })
})

describe('a shape that has stepped back because something else is lit', () => {
  it('draws its body, its border, its name and the badge of its diagram at a quarter', () => {
    mount(['box', 'inner', 'zone'])
    const zone = parts('zone')
    emphasis.set('inner', 0.25).set('zone', 0.25)
    frame()
    const inner = opacities('inner')
    expect(inner['body 0']).toEqual([0.25])
    expect(inner['body 1']).toEqual([0.25])
    expect(inner.name).toEqual([0.25])
    expect(inner.badge).toEqual([0.25, 0.25])
    // A zone is see-through to begin with: every piece of it is a quarter of what it was.
    expect(zone.length).toBeGreaterThan(1)
    expect(parts('zone').map((part) => part.opacity)).toEqual(zone.map((part) => part.opacity * 0.25))
    // What is lit is drawn as usual, to the last property of its materials.
    for (const part of parts('box')) if (part.kind !== 'name') expect(part).toMatchObject({ opacity: 1, transparent: false, depthWrite: true })
    expect(opacities('box').name).toEqual([1])
  })

  it('draws artwork at a quarter with materials of its own, and gives the shared ones back afterwards', () => {
    mount(['robot'])
    const painted = () => shape('robot').children.filter((child) => child.visible && materialOf(child)).map(materialOf)
    const shared = painted()
    expect(shared.length).toBeGreaterThan(0)
    emphasis.set('robot', 0.25)
    frame()
    expect(opacities('robot').art.every((opacity) => opacity === 0.25)).toBe(true)
    expect(opacities('robot').name).toEqual([0.25])
    // The materials every artwork shape shares are left alone: the other shapes are drawn with them.
    expect(painted().some((material, index) => material === shared[index])).toBe(false)
    expect(shared.every((material) => material?.opacity === 1)).toBe(true)
    emphasis.delete('robot')
    frame()
    expect(painted().every((material, index) => material === shared[index])).toBe(true)
    expect(opacities('robot').art.every((opacity) => opacity === 1)).toBe(true)
  })

  it('multiplies with what the shape is already see-through by: its own opacity, an out-of-focus layer', () => {
    mount(['faint', 'box'])
    emphasis.set('faint', 0.25).set('box', 0.25)
    frame()
    expect(opacities('faint')['body 0']).toEqual([0.6 * 0.25])
    act(() => useUI.setState({ focusLayerIds: ['some other layer'] }))
    frame()
    expect(opacities('box')['body 0'][0]).toBeCloseTo(DIMMED_OPACITY * 0.25, 12)
    expect(opacities('box').name[0]).toBeCloseTo(DIMMED_OPACITY * 0.25, 12)
  })

  it('follows the emphasis frame by frame while it eases, with no render of the shape in between', () => {
    mount(['box'])
    const fill = () => opacities('box')['body 0'][0]
    for (const value of [0.944, 0.718, 0.444, 0.265, 0.25]) {
      emphasis.set('box', value)
      // The frame callback alone: nothing is told to React.
      time += 1 / 60
      state().advance(time)
      expect(fill()).toBe(value)
    }
    emphasis.set('box', 1)
    time += 1 / 60
    state().advance(time)
    expect(parts('box')[0]).toMatchObject({ opacity: 1, transparent: false, depthWrite: true })
  })

  it('casts no shadow while it is faint, and casts it again when it is back', () => {
    mount(['box', 'robot'])
    const casting = (id: string) => parts(id).filter((part) => part.castShadow).length
    const usual = { box: casting('box'), robot: casting('robot') }
    expect(usual.box).toBeGreaterThan(0)
    expect(usual.robot).toBeGreaterThan(0)
    emphasis.set('box', 0.25).set('robot', 0.25)
    frame()
    expect(casting('box')).toBe(0)
    expect(casting('robot')).toBe(0)
    emphasis.clear()
    frame()
    expect(casting('box')).toBe(usual.box)
    expect(casting('robot')).toBe(usual.robot)
  })

  it('still takes the pointer, and is still there for a ray', () => {
    mount(['box', 'robot'])
    emphasis.set('box', 0.25).set('robot', 0.25)
    frame()
    expect(shape('box').visible).toBe(true)
    expect(pointedAt('box')).toBe(true)
    expect(pointedAt('robot')).toBe(true)
    // The pointer handlers are the ones it always has.
    const handlers = (shape('box') as Object3D & { __r3f?: { handlers: Record<string, unknown>; eventCount: number } }).__r3f
    expect(handlers?.eventCount).toBeGreaterThan(0)
    expect(Object.keys(handlers?.handlers ?? {})).toEqual(expect.arrayContaining(['onPointerDown', 'onPointerOver', 'onPointerOut', 'onClick']))
  })

  it('keeps its hover mark at full strength: the outline and the recoloured border', () => {
    mount(['box'])
    emphasis.set('box', 0.25)
    frame()
    act(() => useUI.setState({ hoveredNodeId: 'box' }))
    frame()
    const hovered = opacities('box')
    expect(hovered['body 0']).toEqual([0.25])
    expect(hovered['border, highlighted']).toEqual([1])
    expect(hovered.outline.every((opacity) => opacity === 1)).toBe(true)
    expect(hovered.name).toEqual([0.25])
    // The pointer leaves: the border is the shape's own again, and as faint as the shape.
    act(() => useUI.setState({ hoveredNodeId: null }))
    frame()
    const left = opacities('box')
    expect(left['border, highlighted']).toBeUndefined()
    expect(left['body 1']).toEqual([0.25])
    expect(left.outline).toBeUndefined()
  })

  it('keeps its selection marks at full strength: the outline, the glow and the recoloured border', () => {
    mount(['box', 'robot'])
    emphasis.set('box', 0.25).set('robot', 0.25)
    frame()
    act(() => useUI.setState({ selection: { nodeIds: ['box', 'robot'], edgeIds: [] } }))
    frame()
    const box = opacities('box')
    expect(box['body 0']).toEqual([0.25])
    expect(box['border, highlighted']).toEqual([1])
    expect(box.glow).toEqual([1])
    expect(box.outline.every((opacity) => opacity === 1)).toBe(true)
    const robot = opacities('robot')
    expect(robot.art.every((opacity) => opacity === 0.25)).toBe(true)
    expect(robot.glow).toEqual([1])
    expect(robot.outline.every((opacity) => opacity === 1)).toBe(true)
    // Selected and lit again: nothing of it is faint.
    emphasis.clear()
    frame()
    expect(Object.values(opacities('box')).flat().every((opacity) => opacity === 1)).toBe(true)
  })

  it('wears the marks of a selected shape in the colour of the start where a view starts at it: the outline, the glow and the recoloured border', () => {
    /** The colours that a shape is painted with: all of them, or those of its glow alone. */
    const colours = (id: string, glowAlone = false): string[] => {
      const found: string[] = []
      shape(id).traverse((object) => {
        const colour = (materialOf(object) as (Material & { color?: THREE.Color }) | undefined)?.color
        if (colour && (!glowAlone || object.renderOrder === ORDER.glow)) found.push(`#${colour.getHexString()}`)
      })
      return found
    }
    mount(['box', 'robot'])
    try {
      act(() => useUI.getState().setStandOut({ nodeIds: ['box'], edgeIds: [], start: 'box' }))
      frame()
      expect(Object.keys(opacities('box'))).toEqual(expect.arrayContaining(['border, highlighted', 'glow', 'outline']))
      expect(colours('box', true)).toEqual([START_COLOR])
      expect(colours('box').filter((colour) => colour === START_COLOR), 'the glow and the border').toHaveLength(2)
      // What stands back wears none.
      expect(opacities('robot').outline).toBeUndefined()
      expect(colours('robot')).not.toContain(START_COLOR)
      // A selection of a person's own comes first.
      act(() => useUI.setState({ selection: { nodeIds: ['box'], edgeIds: [] } }))
      frame()
      expect(colours('box')).not.toContain(START_COLOR)
      act(() => useUI.setState({ selection: { nodeIds: [], edgeIds: [] } }))
      frame()
      expect(colours('box', true)).toEqual([START_COLOR])
    } finally {
      act(() => useUI.getState().setStandOut(null))
    }
    // The end of the view takes the marks off.
    frame()
    expect(opacities('box').outline).toBeUndefined()
    expect(colours('box')).not.toContain(START_COLOR)
  })

  it('pulses as the flow says, exactly as a shape that stands forward does', () => {
    mount(['box', 'inner'])
    emphasis.set('box', 0.25)
    pulses.set('box', 1).set('inner', 1)
    frame()
    const glow = (id: string) => (shape(id).children[0] as Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>).material.emissiveIntensity
    for (const id of ['box', 'inner']) {
      expect(shape(id).scale.x).toBe(1 + PULSE_BUMP)
      expect(glow(id)).toBe(PULSE_GLOW)
    }
    expect(opacities('box')['body 0']).toEqual([0.25])
    pulses.clear()
    frame()
    expect(shape('box').scale.x).toBe(1)
    expect(glow('box')).toBe(0)
  })

  it('a tall shape swells by less: a pulse lifts its top by no more than a layer stands clear of it', () => {
    mount(['box'])
    act(() => useDoc.getState().updateNodes(['box'], { size: { ...useDoc.getState().doc.nodes.box.size, height: 1000 } }))
    pulses.set('box', 1)
    frame()
    expect(shape('box').scale.x).toBe(1 + PULSE_RISE_MOST / 1000)
    expect(shape('box').scale.x).toBeLessThan(1 + PULSE_BUMP)
  })

  it('is drawn in a capture as the stage shows it', () => {
    mount(['box', 'inner'])
    emphasis.set('inner', 0.25)
    frame()
    act(() => useUI.setState({ selection: { nodeIds: ['inner'], edgeIds: [] } }))
    frame()
    const stage = opacities('inner')
    // A capture hides the editor's marks; the shape stays as far back as it stood.
    act(() => useUI.setState({ exporting: true }))
    frame()
    const captured = opacities('inner')
    expect(captured.outline).toBeUndefined()
    expect(captured.glow).toBeUndefined()
    expect(captured['border, highlighted']).toBeUndefined()
    expect(captured['body 0']).toEqual(stage['body 0'])
    expect(captured['body 1']).toEqual([0.25])
    expect(captured.name).toEqual(stage.name)
    expect(captured.badge).toEqual(stage.badge)
    expect(opacities('box')['body 0']).toEqual([1])
  })

  it('wears the outline of a selected shape in the film that asked to show the tools of the canvas where the film laid it, and never by the selection of the person', () => {
    mount(['box', 'inner'])
    frame()
    act(() => useUI.setState({ selection: { nodeIds: ['inner'], edgeIds: [] } }))
    frame()
    expect(opacities('inner').outline).toBeDefined()
    const outlined = (): boolean[] => (frame(), ['box', 'inner'].map((id) => opacities(id).outline !== undefined))
    const laid = { nodeIds: ['box'], edgeIds: [] }
    try {
      act(() => useUI.setState({ exporting: true, filmShowsTools: true, filmSelection: laid }))
      expect(outlined()).toEqual([true, false])
      // Nothing laid: no shape, though the person holds one.
      act(() => useUI.setState({ filmSelection: null }))
      expect(outlined()).toEqual([false, false])
      // A capture that did not ask draws none, whatever lies laid.
      act(() => useUI.setState({ filmShowsTools: false, filmSelection: laid }))
      expect(outlined()).toEqual([false, false])
    } finally {
      act(() => useUI.setState({ exporting: false, filmShowsTools: false, filmSelection: null }))
    }
    expect(outlined()).toEqual([false, true])
  })

  it('is as far back from its first picture when it comes onto the stage while something is lit', () => {
    emphasis.set('box', 0.25)
    // Mounted, and no frame drawn yet.
    mount(['box'], false)
    expect(opacities('box')['body 0']).toEqual([0.25])
    expect(opacities('box').name).toEqual([0.25])
  })
})

describe('a shape under a layer sheet that is partly solid', () => {
  it('draws its body, its border, its name and every piece of a zone by as much as the sheets over it let through; nothing of it under a floor; and as it always was once the sheets are glass again', () => {
    mount(['box', 'zone'])
    const box = parts('box')
    const zone = parts('zone')
    through.set('box', 0.25).set('zone', 0.25)
    frame()
    for (const part of parts('box')) expect(part.opacity, part.kind).toBe(0.25)
    // A solid shape is then see-through, and drawn after the sheets as a zone is: both pale by the same number.
    expect(parts('box').filter((part) => part.kind.startsWith('body')).every((part) => part.transparent && !part.depthWrite)).toBe(true)
    expect(zone.length).toBeGreaterThan(1)
    expect(parts('zone').map((part) => part.opacity)).toEqual(zone.map((part) => part.opacity * 0.25))
    through.set('box', 0).set('zone', 0)
    frame()
    expect(parts('box')).toEqual([])
    expect(parts('zone')).toEqual([])
    through.clear()
    frame()
    expect(parts('box')).toEqual(box)
    expect(parts('zone')).toEqual(zone)
  })

  it('multiplies with what else makes the shape faint: one that has stepped back to a quarter under a sheet that lets half through is at an eighth', () => {
    mount(['box'])
    emphasis.set('box', 0.25)
    through.set('box', 0.5)
    frame()
    expect(opacities('box')['body 0']).toEqual([0.125])
    expect(opacities('box').name).toEqual([0.125])
  })
})

describe('a shape that is lit while someone presents (2.8)', () => {
  /** The colour of the shape's fill, as its material holds it. */
  const fill = (id: string): string => {
    const body = shape(id).children.find((child) => child.visible && materialOf(child)?.type === 'MeshStandardMaterial')
    return (materialOf(body as Object3D) as Material & { color: THREE.Color }).color.getHexString()
  }
  /** The pieces of the shape itself: everything but the ring that marks it. */
  const own = (id: string): Part[] => parts(id).filter((part) => part.kind !== 'ShaderMaterial')

  it('keeps the colour of its fill, what it is painted with and its size: the mark is a ring beside it, not a brighter shape', () => {
    mount(['box'])
    const rest = { fill: fill('box'), pieces: own('box'), scale: shape('box').scale.x }
    expect(parts('box')).toEqual(rest.pieces)
    lits.set('box', 1)
    frame()
    expect(fill('box')).toBe(rest.fill)
    expect(own('box')).toEqual(rest.pieces)
    expect(shape('box').scale.x).toBe(rest.scale)
    // One piece more, and only while the shape is lit.
    expect(parts('box')).toHaveLength(rest.pieces.length + 1)
    lits.delete('box')
    frame()
    expect(parts('box')).toEqual(rest.pieces)
  })
})

describe('a shape that is working on something', () => {
  /** The rings among the pieces of a shape: each is painted by a material of its own kind. */
  const rings = (id: string): Part[] => parts(id).filter((part) => part.kind === 'ShaderMaterial')

  it('wears a ring, and under it the ring’s own ground, for as long as it is said to work: what it is painted with and its size are what they were', () => {
    mount(['box'])
    const rest = { pieces: parts('box'), scale: shape('box').scale.x }
    expect(rings('box')).toEqual([])
    workings.set('box', { own: false, strength: 1, beats: true })
    frame()
    // Two pieces of the one paint: the band, and the shape's own ground, which is drawn under the names (ring.ts).
    expect(rings('box')).toHaveLength(2)
    expect(parts('box').filter((part) => part.kind !== 'ShaderMaterial')).toEqual(rest.pieces)
    expect(shape('box').scale.x).toBe(rest.scale)
    workings.delete('box')
    frame()
    expect(parts('box')).toEqual(rest.pieces)
  })
})

describe('a shape on its way to another layer (scene/layerMotion)', () => {
  /** The wall's clock, which the travel goes by: the test's own here. */
  let clock: number
  /**
   * The shape came up one layer: the act found it 240 units under where the document has it now. The time of
   * its course begins with the stage's first frame of it, which the sheets' frame callback tells the keeper of:
   * no sheets are mounted here, so the test tells it.
   */
  const sendUp = (id: string) => {
    beginLayerMotion({ travels: [{ id, from: -240, to: 0, layers: 1 }] }, clock)
    layerMotionFrame(clock)
  }
  /** Draws a frame for the moment the clock stands at: the keeper is told of every frame, and a shape is drawn for the moment of its frame. */
  const frameNow = () => {
    layerMotionFrame(clock)
    frame()
  }

  beforeEach(() => {
    clock = 5000
  })

  afterEach(() => resetLayerMotion())

  it('is drawn where it stood, then part of the way, then where the document has it: at its size all the way', () => {
    mount(['box'])
    const rest = { y: shape('box').position.y, scale: shape('box').scale.x }
    sendUp('box')
    frame()
    expect(shape('box').position.y).toBe(rest.y - 240)
    clock += TRAVEL_MS / 2
    frameNow()
    expect(shape('box').position.y).toBeCloseTo(rest.y - 120, 6)
    expect(shape('box').scale.x).toBe(rest.scale)
    clock += TRAVEL_MS / 2
    frameNow()
    expect(shape('box').position.y).toBe(rest.y)
    expect(shape('box').scale.x).toBe(rest.scale)
  })

  it('is drawn on its way after a render of the shape as well, with no frame between', () => {
    mount(['box'])
    const rest = shape('box').position.y
    sendUp('box')
    // The shape is rendered again with another height of its own: the prop is laid anew, the step writes after it.
    act(() => useDoc.getState().updateNodes(['box'], { lift: 30 }))
    expect(shape('box').position.y).toBe(rest + 30 - 240)
  })

  it('moves no other shape', () => {
    mount(['box', 'inner'])
    const rest = shape('inner').position.y
    sendUp('box')
    frame()
    expect(shape('inner').position.y).toBe(rest)
  })

  it('has no rise when it is leaving: it goes from where it stood', () => {
    const doc = useDoc.getState().doc
    act(() => {
      store = root.render(<LeavingNodeMesh node={doc.nodes.box} doc={doc} leaving={{ progress: 0.2 }} />)
    })
    frame()
    const leaving = state().scene.getObjectByName('node-leaving:box')
    const rest = leaving?.position.y
    sendUp('box')
    frame()
    expect(leaving?.position.y).toBe(rest)
  })
})

describe('a shape whose name is being typed in its field', () => {
  const inSight = (object: Object3D | undefined): boolean => {
    for (let o = object ?? null; o; o = o.parent) if (!o.visible) return false
    return object !== undefined
  }
  const name = (): Object3D | undefined => shape('box').getObjectByName('text')

  it('keeps its name on the stage, out of sight, laid out with the words typed so far, and hands nothing over to the readable names; when the field closes that same name is in sight, with nothing made anew', () => {
    mount(['box'])
    const made = name()
    expect(inSight(made)).toBe(true)
    expect(smallName('box')).toBeDefined()

    act(() => {
      useUI.setState({ editing: { type: 'node', id: 'box' } })
      useNameTyped.setState({ id: 'box', words: 'Orders' })
    })
    expect(name()).toBe(made)
    expect(made?.userData.text).toBe('Orders')
    expect(inSight(made)).toBe(false)
    expect(smallName('box')).toBeUndefined()

    act(() => {
      useUI.setState({ editing: null })
      useNameTyped.setState(NOTHING_TYPED)
    })
    expect(name()).toBe(made)
    expect(made?.userData.text).toBe('Queue')
    expect(inSight(made)).toBe(true)
    expect(smallName('box')).toBeDefined()
  })

  it('answers no ray while its field is open: a press where the hidden name stands meets what lies behind it, as when the name was off the stage; the name answers again once the field has closed', () => {
    mount(['box'])
    // Something of the name that a ray can meet: the stand-in for the text has no outline of its own.
    const probe = new THREE.Mesh(new THREE.BoxGeometry(10, 10, 10))
    name()?.add(probe)
    const met = (): boolean => {
      state().scene.updateMatrixWorld(true)
      const at = probe.getWorldPosition(new Vector3())
      const ray = new Raycaster(new Vector3(at.x, at.y + 500, at.z), new Vector3(0, -1, 0))
      return ray.intersectObject(shape('box'), true).some((hit) => hit.object === probe)
    }
    expect(met()).toBe(true)

    act(() => useUI.setState({ editing: { type: 'node', id: 'box' } }))
    expect(met()).toBe(false)

    act(() => useUI.setState({ editing: null }))
    expect(met()).toBe(true)
  })
})

describe('shapes that a held drag moves', () => {
  const ids = Array.from({ length: 200 }, (_, i) => `g${i}`)
  /** The shapes of which React rendered anything, with how often: a Profiler round each counts. */
  const rendered = new Map<string, number>()

  function grid(): ArchDocument {
    const doc = createDocument('Test')
    ids.forEach((id, i) => (doc.nodes[id] = createNode({ id, kind: 'box', layerId: doc.layers[0].id, x: (i % 20) * 260, z: Math.floor(i / 20) * 200, label: `Shape ${i}` })))
    return doc
  }

  /** The shapes whose object does not stand at the very numbers the document holds for it. */
  const awayFromTheDocument = (): string[] =>
    ids.filter((id) => {
      const { x, z } = useDoc.getState().doc.nodes[id].position
      return shape(id).position.x !== x || shape(id).position.z !== z
    })

  /** A held drag of these shapes: three steps, each followed by a frame; then its end. Says what React rendered and which shapes stood elsewhere, step by step. */
  function drag(moving: readonly string[]): { rendered: number[]; away: string[] } {
    const start = useDoc.getState().doc.nodes
    const seen = { rendered: [] as number[], away: [] as string[] }
    act(() => useDoc.getState().begin())
    for (const by of [12.5, 30, 47.5]) {
      rendered.clear()
      act(() =>
        shapesMoved.step((draft) => {
          for (const id of moving) draft.nodes[id].position = { x: start[id].position.x + by, z: start[id].position.z - by / 2 }
        }),
      )
      frame()
      seen.rendered.push(rendered.size)
      seen.away.push(...awayFromTheDocument())
    }
    rendered.clear()
    act(() => {
      shapesMoved.end()
      useDoc.getState().commit()
    })
    frame()
    seen.rendered.push(rendered.size)
    seen.away.push(...awayFromTheDocument())
    return seen
  }

  it('renders no shape that only moved, at a step or at the end, and each stands where the document has it; a shape selected afterwards is rendered alone, at its place', () => {
    useDoc.getState().setDocument(grid())
    act(() => {
      store = root.render(
        <>
          {ids.map((id) => (
            <Profiler key={id} id={id} onRender={(of) => rendered.set(of, (rendered.get(of) ?? 0) + 1)}>
              <NodeMesh id={id} />
            </Profiler>
          ))}
        </>,
      )
    })
    frame()

    // All of them, then every second one: the shapes at rest are not rendered either.
    expect(drag(ids)).toEqual({ rendered: [0, 0, 0, 0], away: [] })
    expect(drag(ids.filter((_, i) => i % 2 === 0))).toEqual({ rendered: [0, 0, 0, 0], away: [] })
    expect(shape('g4').position.x).toBe(4 * 260 + 47.5 + 47.5)

    rendered.clear()
    act(() => useUI.getState().select({ nodeIds: ['g4'], edgeIds: [] }))
    frame()
    expect([...rendered.keys()]).toEqual(['g4'])
    expect(awayFromTheDocument()).toEqual([])
  })

  it('renders a shape of which something else changed in the middle of the drag, and a shape moved with no drag held, as always', () => {
    useDoc.getState().setDocument(grid())
    mount(['g0', 'g1'])
    const body = () => shape('g0').getObjectByName('text')?.userData.text
    act(() => useDoc.getState().begin())
    act(() => shapesMoved.step((draft) => void (draft.nodes.g0.position.x += 40)))
    act(() => useDoc.getState().apply((draft) => void (draft.nodes.g0.label = 'Renamed')))
    frame()
    expect(body()).toBe('Renamed')
    expect(shape('g0').position.x).toBe(40)
    act(() => {
      shapesMoved.end()
      useDoc.getState().commit()
    })
    act(() => useDoc.getState().apply((draft) => void (draft.nodes.g1.position.x += 15)))
    expect(shape('g1').position.x).toBe(260 + 15)
  })
})

describe('a shape whose style says how its own name is shown', () => {
  /** Whether a name lies on its shape: a group between the name and the shape is turned onto the ground. */
  const lies = (group: Object3D | undefined): boolean => {
    const name = group?.getObjectByName('text')
    if (!name) throw new Error('the shape has no name')
    for (let o = name.parent; o && o !== group; o = o.parent) if (o.rotation.x !== 0) return true
    return false
  }
  /** The drawing of these rows with its names shown one way, but for the shapes that say the other of their own. */
  const drawn = (own: LabelMode, ids: readonly string[]): ArchDocument => {
    const doc = diagram()
    doc.settings.labelMode = own === 'flat' ? 'billboard' : 'flat'
    for (const id of ids) doc.nodes[id].style.labelMode = own
    return doc
  }

  it('lays the name that says flat on its shape among names that float', () => {
    useDoc.getState().setDocument(drawn('flat', ['box']))
    mount(['box', 'inner'])
    expect([lies(shape('box')), lies(shape('inner'))]).toEqual([true, false])
  })

  it('floats the name that says billboard among names that lie', () => {
    useDoc.getState().setDocument(drawn('billboard', ['box']))
    mount(['box', 'inner'])
    expect([lies(shape('box')), lies(shape('inner'))]).toEqual([false, true])
  })

  it('draws a shape that leaves by its own word too', () => {
    const doc = drawn('billboard', ['box'])
    act(() => {
      store = root.render(
        <>
          <LeavingNodeMesh node={doc.nodes.box} doc={doc} leaving={{ progress: 0.2 }} />
          <LeavingNodeMesh node={doc.nodes.inner} doc={doc} leaving={{ progress: 0.2 }} />
        </>,
      )
    })
    frame()
    expect([lies(state().scene.getObjectByName('node-leaving:box')), lies(state().scene.getObjectByName('node-leaving:inner'))]).toEqual([false, true])
  })
})
