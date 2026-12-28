// @vitest-environment jsdom
import { createRoot, extend } from '@react-three/fiber'
import type { ReconcilerRoot, RootStore } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import type { Camera, Mesh, MeshBasicMaterial, WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { runBands } from '../../geometry/runBands'
import { keptOf, withKept } from '../../look/kept'
import { applyLook, lookGround } from '../../look/palette'
import type { LookAsked } from '../../look/palette'
import { createNode } from '../../model/defaults'
import { newSubDiagram } from '../../model/diagrams'
import { CANVAS_RUN_WORDS, canvasRun, withCanvasRun, withoutCanvasRun } from '../../model/fillRun'
import type { FillDirection } from '../../model/fillRun'
import type { Color, DocSettings } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { BACKDROP, BACKDROP_TRIANGLES } from './backdropBands'
import { Backdrop, BACKDROP_RENDER_ORDER } from './Backdrop'
import { GROUND_PICTURE_RENDER_ORDER } from './sheets/GroundPicture'
import { groundPictureShows, hideGroundPicture } from './sheets/groundPictureShown'
import { GRID_RENDER_ORDER } from './sheets/GridPlane'
import { SHEET_RENDER_ORDER } from './sheets/LayerSheet'

/**
 * The backdrop of a canvas that runs, mounted beside the colour of the scene as the stage lays it, on a stage
 * with no graphics card behind it. The renderer of such a stage draws nothing: a row calls the hook of the mesh
 * by hand, with the scene and a camera, as a renderer does before it draws the mesh.
 */

vi.mock('../../model/fillRun', async (original) => {
  const real = await original<typeof import('../../model/fillRun')>()
  return { ...real, canvasRun: vi.fn(real.canvasRun) }
})
vi.mock('../../geometry/runBands', async (original) => {
  const real = await original<typeof import('../../geometry/runBands')>()
  return { ...real, runBands: vi.fn(real.runBands) }
})

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

extend(THREE as unknown as Parameters<typeof extend>[0])

/** The two ends of the canvas of these rows and the one colour that stands for them: no ground of a look. */
const MOSS: Color = '#3f6b2a'
const PEACH: Color = '#ffd9b8'
const BETWEEN: Color = '#9fa271'

let root: ReconcilerRoot<HTMLCanvasElement>
let store: RootStore
/** The frames that the stage was asked for since the last count. */
let asked = 0

/** The colour of the scene laid as the stage lays it, and the backdrop beside it. */
function ColourAndBackdrop() {
  const background = useDoc((s) => s.doc.settings.background)
  return (
    <>
      <color attach="background" args={[background]} />
      <Backdrop />
    </>
  )
}

const settings = (): DocSettings => useDoc.getState().doc.settings

/** Lays other settings on the open drawing. */
function say(next: DocSettings): void {
  act(() => useDoc.setState((s) => ({ doc: { ...s.doc, settings: next } })))
}

/** Lays a run from moss into peach on the canvas of the open drawing. */
function run(direction: FillDirection = 'down'): void {
  say(withCanvasRun(settings(), { from: MOSS, to: PEACH, direction }))
}

/** Lays a look on the open drawing, or takes it off, as everything lays it. */
function look(asked: LookAsked): void {
  const doc = useDoc.getState().doc
  const turn = applyLook(doc, asked, keptOf(doc.settings))
  act(() => useDoc.setState({ doc: { ...turn.doc, settings: withKept(turn.doc.settings, turn.kept) } }))
}

const scene = (): THREE.Scene => store.getState().scene

/** The backdrop on the stage, if one is mounted. */
const backdrop = (): Mesh | undefined => scene().getObjectByName(BACKDROP) as Mesh | undefined

/** How many objects the scene holds. */
function objects(): number {
  let count = 0
  scene().traverse(() => void count++)
  return count
}

/** The frame hooks of the stage. */
const frameHooks = (): number => store.getState().internal.subscribers.length

/** Runs the frame hooks once. */
function frame(): void {
  act(() => {
    store.getState().advance(performance.now())
  })
}

/** What a renderer does before it draws the backdrop: it asks the hook of the mesh, if the mesh is visible. Answers whether a triangle is drawn. */
function render(camera: Camera = store.getState().camera): boolean {
  const mesh = backdrop()
  if (!mesh || !mesh.visible) return false
  mesh.onBeforeRender(store.getState().gl, scene(), camera, mesh.geometry, mesh.material as MeshBasicMaterial, null as never)
  return mesh.geometry.drawRange.count > 0
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  useDoc.getState().newDocument('a canvas')
  vi.mocked(canvasRun).mockClear()
  vi.mocked(runBands).mockClear()
  root = createRoot(document.createElement('canvas'))
  const renderer = {
    render: () => {},
    setSize: () => {},
    setPixelRatio: () => {},
    getPixelRatio: () => 1,
    dispose: () => {},
    domElement: document.createElement('canvas'),
    shadowMap: { enabled: false, type: 1, needsUpdate: false },
    xr: { enabled: false, isPresenting: false, addEventListener: () => {}, removeEventListener: () => {}, setAnimationLoop: () => {} },
  } as unknown as WebGLRenderer
  void root.configure({ gl: renderer, frameloop: 'never', dpr: 1, size: { width: 800, height: 600, top: 0, left: 0 }, orthographic: true })
  act(() => {
    store = root.render(<ColourAndBackdrop />)
  })
  // A frame that is asked is counted, and as on a stage that draws, nothing asks a second one while it waits.
  store.setState({ invalidate: () => void ((asked += 1), (store.getState().internal.frames = 1)) })
  restAgain()
})

/** The frame that was asked has been drawn: the count starts anew. */
function restAgain(): void {
  store.getState().internal.frames = 0
  asked = 0
}

afterEach(() => {
  act(() => root.unmount())
  globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
})

/** The background of the scene as three numbers, or null. */
const behind = (): number[] | null => (scene().background as THREE.Color | null)?.toArray() ?? null

const numbers = (colour: Color): number[] => new THREE.Color(colour).toArray()

describe('a canvas of one colour mounts no backdrop', () => {
  /** A text of 201 letters, and a name that every object has. */
  const LONG = 'a'.repeat(201)
  const OF_EVERY_OBJECT = ['__pro', 'to__'].join('')
  const ODD: [string, unknown][] = [
    ['a number', 7],
    ['a list', [MOSS]],
    ['an object', { color: MOSS }],
    ['true', true],
    ['the name of a stock colour', 'gold'],
    ['201 letters', LONG],
    ['a name that every object has', OF_EVERY_OBJECT],
  ]

  /** The scene holds what it holds without the three words, and its colour is the background. */
  function expectTheSceneOfToday(): void {
    const holds = objects()
    const hooks = frameHooks()
    expect(backdrop()).toBeUndefined()
    expect(behind()).toEqual(numbers(settings().background))
    say(withoutCanvasRun(settings()))
    expect([objects(), frameHooks()]).toEqual([holds, hooks])
  }

  it.each<[string, (plain: DocSettings) => DocSettings]>([
    ['nothing set', (plain) => plain],
    ['one end alone', (plain) => ({ ...plain, [CANVAS_RUN_WORDS.from]: MOSS })],
    ['an end that is no colour', (plain) => ({ ...withCanvasRun(plain, { from: MOSS, to: PEACH }), [CANVAS_RUN_WORDS.to]: 'peach' })],
    ['two ends alike', (plain) => withCanvasRun(plain, { from: MOSS, to: '#3F6B2A' })],
    ['a background chosen since', (plain) => ({ ...withCanvasRun(plain, { from: MOSS, to: PEACH }), background: '#22313f' })],
  ])('%s', (_what, said) => {
    say(said(settings()))
    expectTheSceneOfToday()
    expect(() => frame()).not.toThrow()
  })

  it.each(ODD)('an end that is %s, and all three words so: nothing mounted and nothing thrown', (_what, form) => {
    const plain = settings()
    const ran = withCanvasRun(plain, { from: MOSS, to: PEACH, direction: 'left' })
    const { from, to, direction } = CANVAS_RUN_WORDS
    for (const odd of [{ [from]: form }, { [to]: form }, { [from]: form, [to]: form, [direction]: form }]) {
      expect(() => say({ ...ran, ...odd } as DocSettings)).not.toThrow()
      expectTheSceneOfToday()
      expect(() => frame()).not.toThrow()
    }
  })

  it.each(ODD)('a direction that is %s between two colours: the backdrop runs downward', (_what, form) => {
    run('down')
    const downward = Array.from(backdrop()!.geometry.getAttribute('color').array)
    say({ ...settings(), [CANVAS_RUN_WORDS.direction]: form } as DocSettings)
    expect(Array.from(backdrop()!.geometry.getAttribute('color').array)).toEqual(downward)
    expect(render()).toBe(true)
  })

  it('under a look the ground of the look stands and nothing is mounted; as drawn again the backdrop is back', () => {
    run()
    const holds = objects()
    expect(BETWEEN).not.toBe(lookGround('dark'))
    look('dark')
    expect(settings().background).toBe(lookGround('dark'))
    expect(backdrop()).toBeUndefined()
    expect(objects()).toBe(holds - 1)
    expect(behind()).toEqual(numbers(lookGround('dark')))
    look('none')
    expect(settings().background).toBe(BETWEEN)
    expect(objects()).toBe(holds)
    expect(render()).toBe(true)
  })

  it('inside a shape whose diagram has a colour of its own nothing is mounted, also where it is the middle of the run; outside again the backdrop is back', async () => {
    for (const own of ['#14202e', BETWEEN]) {
      const doc = useDoc.getState().doc
      const layerId = doc.layers[0].id
      const nodes = { ...doc.nodes, kiln: { ...createNode({ id: 'kiln', layerId }), explodesTo: 'g_kiln' } }
      act(() => useDoc.setState({ doc: { ...doc, nodes, diagrams: { g_kiln: { ...newSubDiagram('Inside the kiln', 'g_kiln'), background: own } } } }))
      run()
      expect(backdrop()).toBeDefined()
      act(() => useDoc.getState().enterDiagram('kiln'))
      expect(backdrop()).toBeUndefined()
      act(() => useDoc.getState().exitDiagram())
      expect(backdrop()).toBeDefined()
    }
  })

  it('a drawing with no such word holds not one object and not one frame hook more for the backdrop', () => {
    const [holds, hooks] = [objects(), frameHooks()]
    run()
    expect([objects(), frameHooks()]).toEqual([holds + 1, hooks])
  })
})

describe('a canvas that runs mounts one backdrop behind everything', () => {
  beforeEach(() => run())

  it('leaves the colour of the scene the middle of the run', () => {
    expect(settings().background).toBe(BETWEEN)
    expect(behind()).toEqual(numbers(BETWEEN))
  })

  it(`is one mesh of ${BACKDROP_TRIANGLES} triangles, found by its name`, () => {
    const found: THREE.Object3D[] = []
    scene().traverse((object) => void (object.name === BACKDROP && found.push(object)))
    expect(found).toHaveLength(1)
    expect(backdrop()!.geometry.getIndex()!.count).toBe(BACKDROP_TRIANGLES * 3)
  })

  it('is drawn before the canvas picture, the sheets and the grid, among the solid things', () => {
    const mesh = backdrop()!
    expect(mesh.renderOrder).toBe(BACKDROP_RENDER_ORDER)
    expect(BACKDROP_RENDER_ORDER).toBeLessThan(GROUND_PICTURE_RENDER_ORDER)
    expect(GROUND_PICTURE_RENDER_ORDER).toBeLessThan(SHEET_RENDER_ORDER)
    expect(SHEET_RENDER_ORDER).toBeLessThan(GRID_RENDER_ORDER)
    // What is marked see-through is drawn after every solid thing, whatever its order.
    expect((mesh.material as MeshBasicMaterial).transparent).toBe(false)
  })

  it('tests and writes no depth, is not lit, not tone mapped and never cut away by the frustum', () => {
    const mesh = backdrop()!
    const material = mesh.material as MeshBasicMaterial
    expect([material.depthTest, material.depthWrite, material.toneMapped, material.fog]).toEqual([false, false, false, false])
    expect(material.type).toBe('MeshBasicMaterial')
    expect(mesh.frustumCulled).toBe(false)
  })

  it('casts and takes no shadow', () => {
    expect([backdrop()!.castShadow, backdrop()!.receiveShadow]).toEqual([false, false])
  })

  it('is found by no ray through the middle of the window', () => {
    render()
    const ray = new THREE.Raycaster()
    ray.setFromCamera(new THREE.Vector2(0, 0), store.getState().camera)
    expect(ray.intersectObjects(scene().children, true)).toEqual([])
    // The same mesh under the ray of every mesh is found: it is the backdrop's own answer that finds nothing.
    backdrop()!.raycast = THREE.Mesh.prototype.raycast
    expect(ray.intersectObjects(scene().children, true).length).toBeGreaterThan(0)
  })

  it('is hidden by nothing that hides the canvas picture', () => {
    const show = hideGroundPicture()
    expect(groundPictureShows()).toBe(false)
    frame()
    expect(backdrop()!.visible).toBe(true)
    expect(render()).toBe(true)
    show()
    expect(groundPictureShows()).toBe(true)
  })
})

describe('the backdrop is drawn only while the colour of the scene is the middle of its run', () => {
  beforeEach(() => run())

  it('over the colour that the stage laid: drawn', () => {
    frame()
    expect(render()).toBe(true)
  })

  it('with the colour of the scene taken away: not drawn in that frame, and drawn again in the next', () => {
    const laid = scene().background
    scene().background = null
    frame()
    expect(render()).toBe(false)
    expect(backdrop()!.visible).toBe(true)
    scene().background = laid
    frame()
    expect(render()).toBe(true)
  })

  it('over another colour: not drawn; over the middle laid anew as another object: drawn', () => {
    scene().background = new THREE.Color('#9fa272')
    expect(render()).toBe(false)
    scene().background = new THREE.Color(BETWEEN.toUpperCase())
    expect(render()).toBe(true)
  })

  it('goes by the colour that the render sees where it changes between the frame hooks and the render', () => {
    const laid = scene().background
    frame()
    scene().background = new THREE.Color('#ffffff')
    expect(render()).toBe(false)
    frame()
    scene().background = laid
    expect(render()).toBe(true)
  })

  it('over a background that is no colour: not drawn', () => {
    scene().background = new THREE.Texture()
    expect(render()).toBe(false)
  })
})

describe('the backdrop fills the picture whatever the camera of a render is', () => {
  beforeEach(() => run())

  /** A projection squeezed, zoomed and shifted in the units of the picture, as a picture of the stage of another shape does it. */
  function squeezed(camera: Camera, by: { x: number; y: number; right: number; up: number }): void {
    camera.projectionMatrix.premultiply(new THREE.Matrix4().set(by.x, 0, 0, by.right, 0, by.y, 0, by.up, 0, 0, 1, 0, 0, 0, 0, 1))
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
  }

  /** A camera moved and turned. */
  function stood<C extends Camera>(camera: C): C {
    camera.position.set(-431, 977, 262)
    camera.lookAt(58, -12, 140)
    camera.rotateZ(0.37)
    camera.updateMatrixWorld(true)
    return camera
  }

  const lens = (): THREE.PerspectiveCamera => {
    const camera = new THREE.PerspectiveCamera(38, 800 / 600, 0.5, 40_000)
    camera.updateProjectionMatrix()
    return camera
  }
  const flat = (): THREE.OrthographicCamera => {
    const camera = new THREE.OrthographicCamera(-640, 640, 480, -480, 1, 90_000)
    camera.zoom = 2.3
    camera.updateProjectionMatrix()
    return camera
  }
  const SQUEEZE = { x: 1.737, y: 0.61, right: -0.283, up: 0.419 }
  const pressed = <C extends Camera>(camera: C): C => (squeezed(camera, SQUEEZE), camera)

  /** Where the outer corners of the backdrop come out in the picture of this camera: x, y and depth, each over the fourth number. */
  function corners(camera: Camera): number[][] {
    expect(render(camera)).toBe(true)
    const mesh = backdrop()!
    const drawn = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(mesh.matrixWorld)
    const at = mesh.geometry.getAttribute('position')
    const out: number[][] = []
    for (let k = 0; k < at.count; k++) {
      if (Math.abs(at.getX(k)) !== 1 || Math.abs(at.getY(k)) !== 1) continue
      const corner = new THREE.Vector4(at.getX(k), at.getY(k), at.getZ(k), 1).applyMatrix4(drawn)
      expect(corner.w).toBeGreaterThan(0)
      out.push([at.getX(k), at.getY(k), corner.x / corner.w, corner.y / corner.w, corner.z / corner.w])
    }
    return out
  }

  it.each<[string, () => Camera]>([
    ['the lens of the 3D view', lens],
    ['the lens, moved and turned', () => stood(lens())],
    ['the flat camera', flat],
    ['the flat camera, moved and turned', () => stood(flat())],
    ['the lens, moved, turned and squeezed', () => pressed(stood(lens()))],
    ['the flat camera, moved, turned and squeezed', () => pressed(stood(flat()))],
  ])('%s: its four outer corners come out on the four corners of the picture to a millionth', (_what, make) => {
    const found = corners(make())
    expect(found).toHaveLength(4)
    for (const [x, y, outX, outY, depth] of found) {
      expect(Math.abs(outX - x)).toBeLessThan(1e-6)
      expect(Math.abs(outY - y)).toBeLessThan(1e-6)
      expect(Math.abs(depth)).toBeLessThan(1)
    }
  })
})

describe('what the backdrop costs', () => {
  it('asks the run of the canvas and the painter once for a run, and never for a frame or for a moved shape', () => {
    // The stage asked once of the settings that it was mounted with: that asking is not of this run.
    vi.mocked(canvasRun).mockClear()
    run()
    expect([vi.mocked(canvasRun).mock.calls.length, vi.mocked(runBands).mock.calls.length]).toEqual([1, 1])
    const layerId = useDoc.getState().doc.layers[0].id
    act(() => useDoc.getState().apply((doc) => void (doc.nodes.crate = { ...createNode({ kind: 'box', layerId }), id: 'crate' })))
    for (let turn = 0; turn < 100; turn++) {
      act(() => useDoc.getState().apply((doc) => void (doc.nodes.crate.position.x += 3)))
      frame()
      render()
    }
    expect([vi.mocked(canvasRun).mock.calls.length, vi.mocked(runBands).mock.calls.length]).toEqual([1, 1])
  })

  it('asks the painter again only where the two colours or the direction change', () => {
    run()
    const first = backdrop()!.geometry
    act(() => useDoc.getState().updateSettings({ showGrid: !settings().showGrid }))
    expect(backdrop()!.geometry).toBe(first)
    expect(vi.mocked(runBands).mock.calls).toHaveLength(1)
    run('right')
    expect(backdrop()!.geometry).not.toBe(first)
    expect(vi.mocked(runBands).mock.calls).toHaveLength(2)
  })

  it('asks no frame at rest, and one frame where a run is set, turned or taken off', () => {
    run()
    expect(asked).toBe(1)
    restAgain()
    for (let turn = 0; turn < 100; turn++) {
      frame()
      render()
    }
    expect(asked).toBe(0)
    run('up')
    expect(asked).toBe(1)
    restAgain()
    say(withoutCanvasRun(settings()))
    expect(asked).toBe(1)
  })

  it('lets its triangles and its paint go when the run turns and when it leaves', () => {
    run()
    const gone: string[] = []
    const watch = (what: string): void => {
      const mesh = backdrop()!
      mesh.geometry.addEventListener('dispose', () => void gone.push(`${what} triangles`))
      ;(mesh.material as MeshBasicMaterial).addEventListener('dispose', () => void gone.push(`${what} paint`))
    }
    watch('first')
    run('left')
    expect(gone).toEqual(['first triangles', 'first paint'])
    watch('second')
    say(withoutCanvasRun(settings()))
    expect(backdrop()).toBeUndefined()
    expect(gone).toEqual(['first triangles', 'first paint', 'second triangles', 'second paint'])
  })
})
